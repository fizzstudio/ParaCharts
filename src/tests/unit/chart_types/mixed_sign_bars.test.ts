// STACKED BARS WITH POSITIVE AND NEGATIVE VALUES: each sign is stacked on its
// own side of the baseline (barSpan()), and the axis has room for both
// (BarChartInfo._amountRange()).
//
// The axis went by each stack's total, so bars ran off the plot, and each bar
// started where the last one ended, so a negative one covered a positive one.
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { type BarChartInfo } from '../../../../lib/chart_types/bar_chart';
import { Bar } from '../../../../lib/view/layers/data/chart_type/bar_plot_view';
import { Vec2 } from '../../../../lib/common/vector';
import { barSpan } from '../../../../lib/view/bar_stack';

type Type = 'bar' | 'column' | 'lollipop';
const SIZE = 400;

async function load(type: Type, stacking: string, values: Record<string, number[]>) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, { [`type.${type}.stacking`]: stacking });
  const facet = (label: string, variableType: string, measure: string, orientation: string) =>
    ({ label, variableType, measure, displayType: { type: 'axis', orientation } });
  await state.setManifest({
    jim: {
      version: '1.0.0',
      datasets: [{
        representation: { type: 'chart', subtype: type },
        title: 'Test',
        facets: {
          x: { ...facet('X', 'independent', 'interval', 'horizontal'), datatype: 'string' },
          y: { ...facet('Y', 'dependent', 'ratio', 'vertical'), datatype: 'number' },
        },
        series: Object.entries(values).map(([key, ys]) => ({
          key, records: ys.map((y, i) => ({ x: `Group ${i + 1}`, y: String(y) })),
        })),
        data: { source: 'inline' },
      }],
    },
  } as any);
  return state.chartInfo as BarChartInfo;
}

/** Each bar's two ends on the value axis, in pixels from its low end, as Bar lays them out */
function bars(chart: BarChartInfo, isHorizontal: boolean) {
  return Object.values(chart.clusteredData).map(cluster => {
    const stack = Object.values(cluster.stacks)[0];
    return Object.fromEntries(Object.keys(stack.bars).map(key => {
      const bar = Object.create(Bar.prototype, {
        chart: { value: { chartInfo: chart, isHorizontal, width: SIZE, height: SIZE } },
        series: { value: { key } },
      });
      bar._loc = new Vec2();
      bar._stack = stack;
      bar._setValueGeometry(1);
      return [key, isHorizontal
        ? [bar._x, bar._x + bar._width]
        : [SIZE - bar._y - bar._height, SIZE - bar._y]];
    }));
  });
}

const a = [100, 110];
const b = [-80, -70];

describe.each(['bar', 'column'] as const)('stacked %ss with both signs', type => {
  for (const stacking of ['standard', 'percent']) {
    for (const [order, values] of Object.entries({ 'positive first': { a, b }, 'negative first': { b, a } })) {
      it(`${stacking}, ${order}: every bar is in the plot, at its own value, and none overlap`, async () => {
        const chart = await load(type, stacking, values);
        const { start, end } = chart.yRangeInfo!.interval;
        expect(start).toBeLessThanOrEqual(-80);
        expect(end).toBeGreaterThanOrEqual(110);
        const at = (value: number) => (value - start) / (end - start) * SIZE;
        bars(chart, type === 'bar').forEach((group, i) => {
          expect(group.a[0]).toBeCloseTo(at(0), 6);
          expect(group.a[1]).toBeCloseTo(at(a[i]), 6);
          expect(group.b[0]).toBeCloseTo(at(b[i]), 6);
          expect(group.b[1]).toBeCloseTo(at(0), 6);
        });
      });
    }
  }

  it('ends each side at its own sum, with gaps between its bars', async () => {
    const chart = await load(type, 'standard', { a: [10, 1], b: [-20, -2], c: [30, 3], d: [-40, -4], e: [50, 5] });
    const { start, end } = chart.yRangeInfo!.interval;
    const at = (value: number) => (value - start) / (end - start) * SIZE;
    const spans = Object.values(bars(chart, type === 'bar')[0]).sort((p, q) => p[0] - q[0]);
    expect(spans[0][0]).toBeCloseTo(at(-60), 6);
    expect(spans.at(-1)![1]).toBeCloseTo(at(90), 6);
    for (let i = 1; i < spans.length; i++) {
      expect(spans[i][0]).toBeGreaterThanOrEqual(spans[i - 1][1] - 1e-6);
    }
  });

  it('has the baseline on the axis when every value is negative', async () => {
    const chart = await load(type, 'standard', { a: [-30, -40], b: [-50, -60] });
    expect(chart.yRangeInfo!.interval.end).toBe(0);
    for (const [low, high] of bars(chart, type === 'bar').flatMap(group => Object.values(group))) {
      expect(low).toBeGreaterThanOrEqual(-1e-6);
      expect(high).toBeLessThanOrEqual(SIZE + 1e-6);
    }
  });

  it("finds a datapoint's end of its stack on the axis, not the stack's total", async () => {
    const chart = await load(type, 'standard', { a, b });
    expect(chart.valueOnAxis(chart.model!.seriesKeys[0], 0, 'y')).toBe(100);
    expect(chart.valueOnAxis(chart.model!.seriesKeys[1], 0, 'y')).toBe(-80);
  });
});

it('has room for stacked lollipops too', async () => {
  const { start, end } = (await load('lollipop', 'standard', { a, b })).yRangeInfo!.interval;
  expect([start <= -80, end >= 110]).toEqual([true, true]);
});

describe('barSpan', () => {
  it('leaves positive bars as they were: they end at the total, a gap apart', () => {
    const [low, high] = [0, 1].map(i => barSpan([10, 30], i, 10, 2));
    expect(low).toEqual({ start: 0, length: 99 });
    expect(high).toEqual({ start: 101, length: 299 });
  });

  it('shows at least a pixel, but nothing before the reveal', () => {
    expect(barSpan([0, 5], 0, 10, 2).length).toBe(1);
    expect(barSpan([10, 30], 1, 10, 2, 0).length).toBe(0);
  });
});
