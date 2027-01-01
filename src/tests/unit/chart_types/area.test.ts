// AREA CHARTS: their own chart type, with the area between the line and zero
// filled in (AreaChartInfo, AreaPlotView, lib/view/area.ts).
import { describe, it, expect } from 'vitest';
import { render, svg } from 'lit';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { CHART_FAMILY_MAP } from '@fizz/chartsignal-internal';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { type AreaChartInfo } from '../../../../lib/chart_types/area_chart';
import { manifestForChartSignal } from '../../../../lib/chart_types/chart_type';
import { chartTypeDefaults } from '../../../../lib/state/settings_defaults';
import { navSchemas } from '../../../../lib/navigation';
import { areaCorners } from '../../../../lib/view/area';
import { AreaPlotView, AreaSection } from '../../../../lib/view/layers/data/chart_type';

function manifest(subtype: string, values: number[][]) {
  const facet = (label: string, variableType: string, measure: string, orientation: string) =>
    ({ label, variableType, measure, datatype: 'number', displayType: { type: 'axis', orientation } });
  return {
    jim: {
      version: '1.0.0',
      datasets: [{
        representation: { type: 'chart', subtype },
        title: 'Test',
        facets: { x: facet('X', 'independent', 'interval', 'horizontal'), y: facet('Y', 'dependent', 'ratio', 'vertical') },
        series: values.map((ys, s) => ({
          key: 'abc'[s], records: ys.map((y, i) => ({ x: String(i), y: String(y) })),
        })),
        data: { source: 'inline' },
      }],
    },
  } as any;
}

async function load(subtype: string, values: number[][], settings = {}) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, settings);
  await state.setManifest(manifest(subtype, values));
  return { state, chart: state.chartInfo as AreaChartInfo, interval: (state.chartInfo as AreaChartInfo).yRangeInfo!.interval };
}

describe('the area chart type', () => {
  it('is an area chart everywhere but in ChartSignal\'s model', async () => {
    const { state, chart } = await load('area', [[1, 5, 3]]);
    expect([state.type, chart.type, chart.configType]).toEqual(['area', 'area', 'area']);
    expect(state.manifest!.jim.datasets[0].representation.subtype).toBe('area');
    expect(state.jimerator!.manifest.jim.datasets[0].representation.subtype).toBe('area');
    expect(state.model!.type).toBe('line');
  });

  it('leaves every other manifest as it is', () => {
    const line = manifest('line', [[1, 2]]);
    expect(manifestForChartSignal(line)).toBe(line);
  });

  it('has a line chart\'s navigation and gridlines', () => {
    expect(navSchemas.area).toEqual(navSchemas.line);
    expect(chartTypeDefaults.area).toEqual(chartTypeDefaults.line);
  });

  // If this fails, ChartSignal has area charts: see lib/chart_types/chart_type.ts
  it('TEMPORARY: is still missing from ChartSignal', () => {
    expect(CHART_FAMILY_MAP).not.toHaveProperty('area');
  });
});

describe('the value axis', () => {
  it('includes zero, which a line chart\'s need not', async () => {
    expect((await load('line', [[215, 668, 400]])).interval.start).toBeGreaterThan(0);
    expect((await load('area', [[215, 668, 400]])).interval.start).toBe(0);
    expect((await load('area', [[-668, -215, -400]])).interval.end).toBe(0);
  });

  it('has room for values on both sides of zero', async () => {
    const { start, end } = (await load('area', [[-3, 5, 2]])).interval;
    expect(start).toBeLessThanOrEqual(-3);
    expect(end).toBeGreaterThanOrEqual(5);
  });

  it('includes zero even if the chart sets a minimum or maximum without it', async () => {
    expect((await load('area', [[20, 60, 40]], { 'type.area.minYValue': 10 })).interval.start).toBe(0);
    expect((await load('area', [[-20, -60, -40]], { 'type.area.maxYValue': -10 })).interval.end).toBe(0);
    expect((await load('area', [[20, 60, 40]], { 'type.area.minYValue': -50 })).interval.start).toBe(-50);
  });
});

describe('the fill', () => {
  it('goes along the line, and back along zero', () => {
    const corners = areaCorners([{ x: 0, y: 30 }, { x: 10, y: 80 }, { x: 20, y: 40 }], 50);
    expect(corners.map(({ x, y }) => [x, y])).toEqual([[0, 30], [10, 80], [20, 40], [20, 50], [0, 50]]);
  });

  it('needs at least two datapoints', () => {
    expect(areaCorners([], 50)).toEqual([]);
    expect(areaCorners([{ x: 0, y: 30 }], 50)).toEqual([]);
  });

  /** What the plot view draws behind the lines, for a plot 200 by 100 */
  async function fills(values: number[][], { dimmed = false, clip = false } = {}) {
    const { state, chart } = await load('area', values);
    const { start, end } = chart.yRangeInfo!.interval;
    const view = Object.create(AreaPlotView.prototype, {
      paraview: { value: { paraState: state } },
      model: { value: state.model },
      _chartInfo: { value: chart },
      _height: { value: 100 },
      height: { value: 100 },
      _chartLandingView: {
        value: {
          children: values.map((ys, s) => ({
            classInfo: { series: true, [`series-${s}`]: true, lowlighted: dimmed, hidden: false },
            children: ys.map((y, i) => ({
              x: i * 200 / (ys.length - 1), y: 100 * (end - y) / (end - start), shouldClip: clip,
            })),
          })),
        },
      },
    });
    const svgElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    render(svg`${view._fills()}`, svgElement as unknown as HTMLElement);
    return { view, groups: [...svgElement.querySelectorAll('g')], paths: [...svgElement.querySelectorAll('path')] };
  }

  it('is in the series\' color, and isn\'t taken for its datapoints', async () => {
    const { groups, paths } = await fills([[2, 10, 4]]);
    expect(groups.map(group => group.getAttribute('class')!.trim())).toEqual(['series-0']);
    expect(paths.map(path => path.getAttribute('class')!.trim())).toEqual(['area-fill']);
  });

  it('is dimmed with its series, and revealed with its line', async () => {
    const { groups, paths } = await fills([[2, 10, 4]], { dimmed: true, clip: true });
    expect(groups[0].classList.contains('lowlighted')).toBe(true);
    expect(paths[0].getAttribute('clip-path')).toBe('url(#clip-path)');
    expect((await fills([[2, 10, 4]])).paths[0].hasAttribute('clip-path')).toBe(false);
  });

  it('ends at zero: the bottom of the plot, or inside it if there are negative values', async () => {
    expect((await fills([[2, 10, 4]])).view.baselineY).toBe(100);
    expect((await fills([[-2, -10, -4]])).view.baselineY).toBe(0);
    const { view } = await fills([[-5, 5, 5]]);
    expect(view.baselineY).toBeCloseTo(50, 6);
  });

  it('is left out for several series, until they can be stacked', async () => {
    expect((await fills([[1, 2, 3], [3, 2, 1]])).paths).toEqual([]);
  });
});

it('grows up from zero, in the animation that starts at the baseline', () => {
  const section = Object.create(AreaSection.prototype, { chart: { value: { baselineY: 40, height: 100 } } });
  expect(section._baselineY).toBe(40);
});
