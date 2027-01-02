// CHARTS WITH ONE DATAPOINT: they have no trend to analyze, and no space
// between datapoints to divide the plot by. Only with one series: ChartSignal
// can't load several series with one datapoint each.
import { describe, it, expect, vi } from 'vitest';
import { type PlaneModel } from '@fizz/chartsignal-internal';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { type PlaneChartInfo } from '../../../../lib/chart_types/plane_chart';
import { populateNavMap } from '../../../../lib/navigation/nav_map_builder';
import { HERTZ, Sonifier } from '../../../../lib/audio/sonifier';
import { AreaPlotView, AreaSection } from '../../../../lib/view/layers/data/chart_type';
import { LinePlotView, LineSection } from '../../../../lib/view/layers/data/chart_type/line_plot_view';
import { StepLinePlotView, StepLineSection } from '../../../../lib/view/layers/data/chart_type/step_line_plot_view';

const XS = {
  year: { value: '2025', facet: { datatype: 'date', units: 'year', measure: 'interval' } },
  name: { value: 'Apples', facet: { datatype: 'string', measure: 'nominal' } },
  number: { value: '3', facet: { datatype: 'number', measure: 'interval' } },
};

async function load(subtype: string, x: keyof typeof XS = 'year', y = '7', settings = {}) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, settings);
  const axis = (orientation: string) => ({ displayType: { type: 'axis', orientation } });
  await state.setManifest({
    jim: {
      version: '1.0.0',
      datasets: [{
        representation: { type: 'chart', subtype },
        title: 'Test',
        facets: {
          x: { label: 'X', variableType: 'independent', ...XS[x].facet, ...axis('horizontal') },
          y: { label: 'Y', variableType: 'dependent', measure: 'ratio', datatype: 'number', ...axis('vertical') },
        },
        series: [{ key: 'a', records: [{ x: XS[x].value, y }] }],
        data: { source: 'inline' },
      }],
    },
  } as any);
  return { state, chart: state.chartInfo as PlaneChartInfo };
}

const LINES = ['line', 'stepline', 'area'];
const TYPES = [...LINES, 'column', 'bar', 'lollipop', 'waterfall'];

describe.each(TYPES)('%s', type => {
  it.each(Object.keys(XS) as (keyof typeof XS)[])('loads, with axes, text, and a description (%s)', async x => {
    const { state, chart } = await load(type, x);
    expect(state.seriesAnalyses).toEqual({ a: null });
    const labels = ['x', 'y'].map(key => chart.computeAxisLabelTiers(key, false)[0].labels);
    expect(labels[0].at(-1)).toBe(XS[x].value);
    expect([labels[1][0], labels[1].at(-1)]).toEqual(['0', '7']);
    expect(chart.datapointText(state.model!.series[0].datapoints[0])).toContain('7');
    expect((await chart.summarizer.getChartSummaryHighlighted()).text).toContain('7');
  });

  it('has navigation, with no trends in it', async () => {
    const { chart } = await load(type);
    populateNavMap(chart.navMap!, chart as any);
    expect(chart.navMap!.layer('sequences', 0)?.nodes ?? []).toEqual([]);
  });

  it('has a sound, at the middle pitch', async () => {
    const { state } = await load(type);
    const playDataPoint = vi.fn();
    const sonifier = Object.assign(Object.create(Sonifier.prototype), {
      _model: state.model, _checkAudioEngine: () => {}, _getHertzRange: () => HERTZ,
      _audioEngine: { playDataPoint },
    });
    const { SoniPoint } = await import('../../../../lib/audio/soni_point');
    const point = SoniPoint.fromModelDatapoint(state.model!.series[0].datapoints[0] as any, state.model!);
    for (const options of [{}, { cont: true }, { durationVariable: true }]) {
      // Not awaited: that's for as long as the note lasts
      void sonifier.playSoniPoints([point], options);
      const [hertz, pan, duration] = playDataPoint.mock.lastCall!;
      expect([hertz, pan, duration].every(Number.isFinite)).toBe(true);
      expect(hertz).toBeGreaterThan(Math.min(...HERTZ));
      expect(hertz).toBeLessThan(Math.max(...HERTZ));
    }
  });
});

describe('where a line chart\'s only datapoint is drawn', () => {
  const VIEWS: Record<string, [any, any]> = {
    line: [LinePlotView, LineSection], stepline: [StepLinePlotView, StepLineSection], area: [AreaPlotView, AreaSection],
  };

  async function draw(type: string, x: keyof typeof XS, y = '7', settings = {}) {
    const { state, chart } = await load(type, x, y, settings);
    const [PlotView, Section] = VIEWS[type];
    const plot = Object.create(PlotView.prototype, {
      paraview: { value: { paraState: state } }, _chartInfo: { value: chart },
      model: { value: state.model }, width: { value: 200 }, height: { value: 100 },
    });
    return Object.create(Section.prototype, {
      paraview: { value: plot.paraview }, chart: { value: plot }, index: { value: 0 }, seriesKey: { value: 'a' },
      datapoint: { value: state.model!.series[0].datapoints[0] }, _x: { value: 100 }, _y: { value: 0 },
    });
  }

  it.each(LINES)('is in the middle of the plot, over its label (%s)', async type => {
    const section = await draw(type, 'year');
    expect([section.computeX(), section.computeY()]).toEqual([100, 0]);
    expect(section.chart.chartInfo.isIntertick).toBe(true);
    expect(section._legs).toEqual({ left: undefined, right: undefined });
  });

  it.each(LINES)('is at its number, if the category axis has numbers (%s)', async type => {
    const section = await draw(type, 'number');
    // The axis goes from 0 to 3
    expect(section.computeX()).toBe(200);
    expect(section.chart.chartInfo.isIntertick).toBe(false);
  });

  it.each(LINES)('has a symbol even if symbols are off (%s)', async type => {
    expect((await draw(type, 'year', '7', { 'chart.isDrawSymbols': false }))._isSymbolShown).toBe(true);
  });
});

it('a waterfall chart counts its only bar as a value, not as the total of nothing', async () => {
  for (const y of ['7', '-7']) {
    const { chart } = await load('waterfall', 'year', y);
    expect(chart.valueOnAxis('a', 0, 'y')).toBe(Number(y));
  }
});

it('turning on trend annotations does nothing but turn them off again', async () => {
  const { state } = await load('line', 'year', '7', { 'controlPanel.isMDRAnnotationsVisible': true });
  await state.showMDRAnnotations();
  expect(state.config.controlPanel.isMDRAnnotationsVisible).toBe(false);
  await expect(state.removeMDRAnnotations()).resolves.toBeUndefined();
});

// If this fails, ChartSignal gives no trends for one datapoint by itself: see
// lib/state/lone_datapoints.ts
it('TEMPORARY: ChartSignal still can\'t analyze one datapoint', async () => {
  const model = (await load('line')).state.model as PlaneModel;
  await expect(Object.getPrototypeOf(model).getSeriesAnalysis.call(model, 'a')).rejects.toThrow();
});
