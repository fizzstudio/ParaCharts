// AXES WHEN EVERY VALUE IS THE SAME: there's no range to divide into steps, so
// the axis goes from zero to the value, or from 0 to 1 if it's zero
// (computeAxisRange() in plane_chart.ts).
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { computeAxisRange, type PlaneChartInfo } from '../../../../lib/chart_types/plane_chart';

const facet = (variableType: string, measure: string, orientation: string) => ({
  label: variableType, variableType, measure, datatype: 'number', displayType: { type: 'axis', orientation },
});

async function load(subtype: string, value: number) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, {});
  await state.setManifest({
    jim: {
      version: '1.0.0',
      datasets: [{
        representation: { type: 'chart', subtype },
        title: 'Test',
        facets: { x: facet('independent', 'interval', 'horizontal'), y: facet('dependent', 'ratio', 'vertical') },
        series: [{ key: 'a', records: [0, 1, 2].map(x => ({ x: String(x), y: String(value) })) }],
        data: { source: 'inline' },
      }],
    },
  } as any);
  return state.chartInfo as PlaneChartInfo;
}

// Not scatter plots: they use the same axes, but ChartSignal can't look for
// clusters in them if every value is the same
describe.each(['area', 'line', 'stepline', 'column', 'bar', 'lollipop'])('%s', type => {
  it.each([[0, 0, 1], [5, 0, 5], [-5, -5, 0], [0.002, 0, 0.002]])('has an axis if every value is %s', async (value, start, end) => {
    const chart = await load(type, value);
    const { interval, step } = chart.yRangeInfo!;
    expect([interval.start, interval.end]).toEqual([start, end]);
    expect(step).toBeGreaterThan(0);
    const { labels } = chart.computeAxisLabelTiers('y', false)[0];
    expect([labels[0], labels.at(-1)].map(Number)).toEqual([start, end]);
  });
});

it('changes nothing if the values differ', () => {
  expect(computeAxisRange(215, 668)).toEqual({ interval: { start: 200, end: 700 }, step: 50 });
});
