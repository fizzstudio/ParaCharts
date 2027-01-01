// VALUE AXIS LABELS in charts (axis.valueLabels): the labels, the data's
// positions, and the labels at rest must all use the same range, and the
// analysis must not change. The rules are in view/value_labels.test.ts.
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { makeDatapointId, ParaState } from '../../../../lib/state/parastate';
import { type PlaneChartInfo } from '../../../../lib/chart_types/plane_chart';
import { Axis } from '../../../../lib/view/axis/axis';
import { HorizTickStrip, VertTickStrip } from '../../../../lib/view/axis/tick_strip';
import titanic from '../../../stories/percent/titanic.json';
import geyser from '../../../demo-data/scatter-manifest-geyser.json';
import histogram from '../../../demo-data/histogram-single-facet-manifest.json';

async function load(manifest: any, config: Record<string, string | number | boolean>, type?: string) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, config);
  const copy = structuredClone(manifest);
  if (type) {
    copy.jim.datasets[0].representation.subtype = type;
    delete copy.extensions;
  }
  await state.setManifest(copy);
  return { state, chart: state.chartInfo as PlaneChartInfo };
}

const ENDS_AND_MIDDLE = { 'axis.valueLabels': 'endsAndMiddle' };
const labelsOf = (chart: PlaneChartInfo, facet: string) => chart.computeAxisLabelTiers(facet, false)[0].labels;
const shownLabels = (chart: PlaneChartInfo, facet: string) =>
  chart.restingLabels(facet)!.indices.map(i => labelsOf(chart, facet)[i]);

// The largest bar is 885, so the axis goes from 0 to 900 in hundreds
describe.each(['bar', 'column'])('a value axis with no middle label (%s)', type => {
  const amounts = { [`type.${type}.stacking`]: 'standard' };

  it('shows every label by default', async () => {
    const { chart } = await load(titanic, amounts, type);
    expect(chart.restingLabels('y')).toBeNull();
    expect(chart.yRangeInfo!.interval).toEqual({ start: 0, end: 900 });
  });

  it('gets one step longer, for its labels and its data alike', async () => {
    const { chart } = await load(titanic, { ...amounts, ...ENDS_AND_MIDDLE }, type);
    expect(shownLabels(chart, 'y')).toEqual(['0', '500', '1,000']);
    expect(chart.yRangeInfo!.interval).toEqual({ start: 0, end: 1000 });
  });

  it('keeps its length, and only its ends, with that option off', async () => {
    const { chart } = await load(titanic,
      { ...amounts, ...ENDS_AND_MIDDLE, 'axis.isExtendedForLabels': false }, type);
    expect(shownLabels(chart, 'y')).toEqual(['0', '900']);
    expect(chart.yRangeInfo!.interval).toEqual({ start: 0, end: 900 });
  });

  it('follows a change of setting, with no new chart info', async () => {
    const { state, chart } = await load(titanic, amounts, type);
    state.updateConfig(draft => { draft.axis.valueLabels = 'endsAndMiddle'; });
    expect(chart.yRangeInfo!.interval.end).toBe(1000);
    state.updateConfig(draft => { draft.axis.valueLabels = 'ends'; });
    expect(chart.yRangeInfo!.interval.end).toBe(900);
    expect(shownLabels(chart, 'y')).toEqual(['0', '900']);
  });

  it("doesn't change the analysis", async () => {
    const before = await load(titanic, amounts, type);
    const after = await load(titanic, { ...amounts, ...ENDS_AND_MIDDLE }, type);
    expect(after.chart.analysisInterval).toEqual(before.chart.analysisInterval);
  });

  it('leaves the category axis alone', async () => {
    const { chart } = await load(titanic, { ...amounts, ...ENDS_AND_MIDDLE }, type);
    expect(chart.restingLabels('x')).toBeNull();
  });

  it('keeps 0% to 100%, with 50% in the middle', async () => {
    const { chart } = await load(titanic, { [`type.${type}.stacking`]: 'percent', ...ENDS_AND_MIDDLE }, type);
    expect(shownLabels(chart, 'y')).toEqual(['0%', '50%', '100%']);
  });

  it.each([
    ['endsAndThirds', ['0', '300', '600', '900'], 900],
    ['endsAndQuarters', ['0', '250', '500', '750', '1,000'], 1000],
    ['sparseOptimal', ['0', '300', '600', '900'], 900],
  ])('shows %s', async (valueLabels, labels, end) => {
    const { chart } = await load(titanic, { ...amounts, 'axis.valueLabels': valueLabels }, type);
    expect(shownLabels(chart, 'y')).toEqual(labels);
    expect(chart.yRangeInfo!.interval).toEqual({ start: 0, end });
  });

  it.each([
    ['endsAndThirds', ['0%', '100%']],
    ['endsAndQuarters', ['0%', '25%', '50%', '75%', '100%']],
    ['sparseOptimal', ['0%', '50%', '100%']],
  ])('never passes 100%%, with %s', async (valueLabels, labels) => {
    const { chart } = await load(titanic,
      { [`type.${type}.stacking`]: 'percent', 'axis.valueLabels': valueLabels }, type);
    expect(shownLabels(chart, 'y')).toEqual(labels);
    expect(chart.yRangeInfo!.interval).toEqual({ start: 0, end: 100 });
  });
});

describe('which axes are value axes', () => {
  it('both, in a scatter plot, each with a middle label', async () => {
    const { chart } = await load(geyser, ENDS_AND_MIDDLE);
    for (const facet of ['x', 'y']) {
      expect(shownLabels(chart, facet)).toHaveLength(3);
      const range = (facet === 'x' ? chart.xRangeInfo : chart.yRangeInfo)!.interval;
      const ends = [range.start, range.end].map(value => new Intl.NumberFormat().format(value));
      expect([labelsOf(chart, facet)[0], labelsOf(chart, facet).at(-1)]).toEqual(ends);
    }
  });

  it('only the count, in a histogram', async () => {
    const { chart } = await load(histogram, ENDS_AND_MIDDLE);
    expect(chart.restingLabels('x')).toBeNull();
    expect(chart.restingLabels('y')).not.toBeNull();
  });
});

describe('where a datapoint is on its value axis', () => {
  // First class: 203 saved and 122 lost, of 325
  const firstClass = ({ chart, state }: Awaited<ReturnType<typeof load>>) =>
    state.model!.seriesKeys.map(key => chart.valueOnAxis(key, 0, 'y'));

  it('is the end of the whole bar, when bars are stacked', async () => {
    expect(firstClass(await load(titanic, { 'type.column.stacking': 'standard' }, 'column'))).toEqual([325, 325]);
    expect(firstClass(await load(titanic, { 'type.column.stacking': 'percent' }, 'column'))).toEqual([100, 100]);
  });

  it('is its own value, when they are side by side', async () => {
    expect(firstClass(await load(titanic, { 'type.column.stacking': 'none' }, 'column'))).toEqual([203, 122]);
    expect(firstClass(await load(titanic, {}, 'lollipop'))).toEqual([203, 122]);
    expect(firstClass(await load(titanic, {}, 'line'))).toEqual([203, 122]);
  });

  it('is the running total, in a waterfall chart', async () => {
    const { chart, state } = await load(titanic, {}, 'waterfall');
    const [first] = state.model!.seriesKeys;
    const values = state.model!.series[0].datapoints.map(dp => dp.facetValueAsNumber('y')!);
    expect(chart.valueOnAxis(first, 1, 'y')).toBe(values[0] + values[1]);
  });

  it('is its count, in a histogram, and both of its values, in a scatter plot', async () => {
    const counts = await load(histogram, {});
    const [bar] = counts.state.model!.series[0].datapoints;
    expect(counts.chart.valueOnAxis(bar.seriesKey, 0, 'y')).toBe(bar.facetValueAsNumber('y'));
    const scatter = await load(geyser, {});
    const [dot] = scatter.state.model!.series[0].datapoints;
    for (const facet of ['x', 'y']) {
      expect(scatter.chart.valueOnAxis(dot.seriesKey, 0, facet)).toBe(dot.facetValueAsNumber(facet));
    }
  });

  it('is nowhere for a series that the chart does not have', async () => {
    const { chart } = await load(titanic, {}, 'column');
    expect(chart.valueOnAxis('nobody', 0, 'y')).toBeNull();
  });
});

// The real Axis.nearLabels, on a stand-in for the axis
describe('the labels near a datapoint', () => {
  async function setUp(config: Record<string, string | number | boolean> = {}) {
    // Side by side, from 0 to 700 in hundreds: 528 is the highest
    const { state, chart } = await load(titanic, {
      'type.column.stacking': 'none', 'axis.valueLabels': 'ends', 'axis.isLabelShownNearDatapoint': true,
      'color.contrastLevel': 0.6, ...config
    }, 'column');
    const axis = Object.create(Axis.prototype, {
      _paraState: { value: state }, _chartInfo: { value: chart }, coord: { value: 'y' },
      _tickStrip: { value: { hasHiddenLabels: true } },
      _tickLabelTiers: { value: [{ children: [], restingIndices: chart.restingLabels('y')!.indices, isTooClose: () => false }] },
      _near: { value: { from: [], labels: new Map() }, writable: true },
    });
    const [saved, lost] = state.model!.series.map(series => series.datapoints[0]);
    const { step } = chart.valueAxisRange('y');
    const around = (value: number) => [Math.floor(value / step), Math.ceil(value / step)];
    const near = () => [...(axis as any).nearLabels.keys()].sort((a, b) => a - b);
    return { state, axis, saved, lost, around, near };
  }

  it('follow the visited one', async () => {
    const { state, saved, lost, around, near } = await setUp();
    state.visit([saved]);
    expect(near()).toEqual(around(203));
    state.visit([lost]);
    expect(near()).toEqual(around(122));
    state.clearVisited();
    expect(near()).toEqual([]);
  });

  it('follow the one that the pointer is on, until the keyboard is used', async () => {
    const { state, saved, lost, around, near } = await setUp();
    state.visit([saved]);
    state.setActiveInput('pointer');
    state.hoveredDatapoints = [makeDatapointId(lost.seriesKey, 0)];
    expect(near()).toEqual(around(122));
    state.setActiveInput('keyboard');
    expect(near()).toEqual(around(203));
  });

  it('fade, but not at the highest contrast', async () => {
    const opacities = async (contrastLevel: number) => {
      const { state, axis, saved } = await setUp({ 'color.contrastLevel': contrastLevel });
      state.visit([saved]);
      return [...(axis as any).nearLabels.values()] as number[];
    };
    // 203 is just above 200, so 300's label is nearly as faint as it gets
    const faintest = Math.min(...await opacities(0.6));
    expect(faintest).toBeLessThan(0.3);
    expect(faintest).toBeGreaterThan(0);
    expect(await opacities(1)).toEqual([1, 1]);
  });

  it("don't show with the option off, or with the crosshair on", async () => {
    for (const config of [{ 'axis.isLabelShownNearDatapoint': false }, { 'crosshair.isShown': true }]) {
      const { state, saved, near } = await setUp(config);
      state.visit([saved]);
      expect(near()).toEqual([]);
    }
  });
});

// Five ticks, whose labels at rest are the lowest, the next (zero), and the highest
describe('tick marks and gridlines', () => {
  const resting = { indices: [0, 1, 4], zeroIndex: 1 };

  function hiddenAt(strip: 'horiz' | 'vert', orthoAxisPosition: string, labelOrder: string, isTickHiddenWithLabel = true) {
    const paraview: any = {
      requestUpdate: () => {}, registerView: () => {}, unregisterView: () => {},
      paraState: {
        config: {
          axis: { isTickHiddenWithLabel },
          grid: {
            isDrawHorizAxisOppositeLine: true, isDrawVertAxisOppositeLine: true,
            zeroLineEmphasis: 'inside', horizStrokeWidth: '1', vertStrokeWidth: '1',
          },
        },
      },
    };
    const settings: any = {
      position: strip === 'horiz' ? 'south' : 'west', labelOrder,
      ticks: { isDrawTicks: true, length: 5, offsetGap: 0, padding: 0, isOnDatapoint: false },
    };
    const options: any = {
      orientation: strip, coord: 'y', length: 400, tickCount: 5, tickStep: 1, orthoAxisPosition,
      zeroIndex: 1, isChartIntertick: false, isFacetIndep: false, resting, nearLabels: () => new Map(),
    };
    const view: any = strip === 'horiz'
      ? new HorizTickStrip(paraview, settings, 1, options)
      : new VertTickStrip(paraview, settings, 1, options);
    view._createTicks();
    view.addRules(300);
    const along = strip === 'horiz' ? 'x' : 'y';
    const hidden = view.children.map((rule: any) => rule.isHiddenAtRest ? rule[along] : null);
    const positions = (rules: (number | null)[]) => rules.filter(at => at !== null).sort((a, b) => a! - b!);
    return { ticks: positions(hidden.slice(0, 5)), gridlines: positions(hidden.slice(5)) };
  }

  it('hide with their labels, on a vertical axis', () => {
    // The lowest is at the bottom, y 400, and zero at 300
    expect(hiddenAt('vert', 'south', 'southToNorth')).toEqual({ ticks: [100, 200], gridlines: [100, 200] });
    expect(hiddenAt('vert', 'north', 'southToNorth')).toEqual({ ticks: [100, 200], gridlines: [100, 200] });
  });

  it('hide with their labels, on a horizontal axis', () => {
    // The lowest is on the left, x 0, and zero at 100
    expect(hiddenAt('horiz', 'west', 'westToEast')).toEqual({ ticks: [200, 300], gridlines: [200, 300] });
    expect(hiddenAt('horiz', 'east', 'westToEast')).toEqual({ ticks: [200, 300], gridlines: [200, 300] });
    expect(hiddenAt('horiz', 'west', 'eastToWest')).toEqual({ ticks: [100, 200], gridlines: [100, 200] });
  });

  it('keep the tick marks, but not the gridlines, with that option off', () => {
    expect(hiddenAt('vert', 'south', 'southToNorth', false)).toEqual({ ticks: [], gridlines: [100, 200] });
  });
});
