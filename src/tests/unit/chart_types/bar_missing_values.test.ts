// MISSING VALUES IN BAR CHARTS: each value goes in the group for its own x,
// whichever values its series lacks (BarChartInfo._clusterData()).
//
// Values were placed by their position in their series, in groups made from
// the first series only, so a series that starts later than the first one was
// drawn too early.
import { describe, it, expect } from 'vitest';
import '../../../../lib/parachart/parachart';
import { modelFromInlineData, type Manifest } from '@fizz/chartsignal-internal';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { BarChartInfo } from '../../../../lib/chart_types/bar_chart';

type Values = Record<string, number>;

type Records = Record<string, [string, number][]>;

function manifest(series: Records, type: string, datatype: string): Manifest {
  const facet = (label: string, variableType: string, measure: string, orientation: string) =>
    ({ label, variableType, measure, displayType: { type: 'axis', orientation } });
  return {
    jim: {
      version: '1.0.0',
      datasets: [{
        representation: { type: 'chart', subtype: type },
        title: 'Test',
        facets: {
          x: { ...facet('X', 'independent', 'interval', 'horizontal'), datatype, units: 'year' },
          y: { ...facet('Y', 'dependent', 'ratio', 'vertical'), datatype: 'number' },
        },
        series: Object.entries(series).map(([key, records]) => ({
          key, records: records.map(([x, y]) => ({ x, y: String(y) })),
        })),
        data: { source: 'inline' },
      }],
    },
  } as unknown as Manifest;
}

/**
 * A bar chart's business logic, with a real model, and no view. The model is
 * the plain one, since ChartSignal can't make the usual one (a PlaneModel) for
 * series with different x values.
 */
function barChart(series: Records, options: {
  type?: 'bar' | 'column', stacking?: string, datatype?: string,
} = {}) {
  const { type = 'column', stacking = 'standard', datatype = 'date' } = options;
  const model = modelFromInlineData(manifest(series, type, datatype));
  const chart = Object.create(BarChartInfo.prototype);
  chart._paraState = { type, model, getFormatType: () => 'raw' };
  Object.defineProperty(chart, 'config', { value: { stacking } });
  chart._clusteredData = chart._clusterData();
  return chart;
}

/** Each group's values by series, in the order of the groups */
function groups(chart: any): [string, Values][] {
  return Object.values(chart.clusteredData as Record<string, any>)
    .toSorted((a, b) => a.index - b.index)
    .map(cluster => [cluster.key, Object.fromEntries(Object.values(cluster.stacks as Record<string, any>)
      .flatMap(stack => Object.values(stack.bars as Record<string, any>))
      .map(bar => [bar.series, bar.value.value]))]);
}

const full: [string, number][] = [['1960', 1], ['1970', 2], ['1980', 3]];
const gaps: Record<string, [string, number][]> = {
  start: [['1970', 20], ['1980', 30]],
  middle: [['1960', 10], ['1980', 30]],
  end: [['1960', 10], ['1970', 20]],
};

describe('bar charts with missing values', () => {
  for (const type of ['bar', 'column'] as const) {
    for (const stacking of ['standard', 'none', '1 1']) {
      for (const [where, records] of Object.entries(gaps)) {
        for (const first of [true, false]) {
          it(`${type}, stacking ${stacking}: a gap at the ${where} of the ${first ? 'first' : 'second'} series`, () => {
            const chart = barChart(first ? { gap: records, full } : { full, gap: records },
              { type, stacking });
            const expected = full.map(([x, y]) => {
              const gapped = records.find(r => r[0] === x);
              return [x, gapped ? { full: y, gap: gapped[1] } : { full: y }];
            });
            expect(groups(chart)).toEqual(expected);
            expect(chart._facetTickLabelValues('x')).toEqual(['1960', '1970', '1980']);
          });
        }
      }
    }
  }

  it('orders the years when no series has them all', () => {
    const chart = barChart({ a: [['1960', 1], ['1970', 2]], b: [['1960', 3], ['1965', 4], ['1980', 5]] });
    expect(groups(chart)).toEqual([
      ['1960', { a: 1, b: 3 }], ['1965', { b: 4 }], ['1970', { a: 2 }], ['1980', { b: 5 }],
    ]);
  });

  it('keeps the order of the data for names, and for years that run backward', () => {
    const names = barChart({ a: [['Pear', 1], ['Fig', 2]], b: [['Pear', 3], ['Apple', 4], ['Fig', 5]] },
      { datatype: 'string' });
    expect(names._facetTickLabelValues('x')).toEqual(['Pear', 'Apple', 'Fig']);
    const backward = barChart({ a: full.toReversed(), b: gaps.end.toReversed() });
    expect(backward._facetTickLabelValues('x')).toEqual(['1980', '1970', '1960']);
    expect(groups(backward)).toEqual([
      ['1980', { a: 3 }], ['1970', { a: 2, b: 20 }], ['1960', { a: 1, b: 10 }],
    ]);
  });

  it('keeps every series in its own lane, side by side', () => {
    const chart = barChart({ a: gaps.start, b: full, c: full }, { type: 'bar', stacking: 'none' });
    const lanes = Object.values(chart.clusteredData as Record<string, any>).map(cluster =>
      ['a', 'b', 'c'].map(key => cluster.stacks[key].index));
    expect(lanes).toEqual([[0, 1, 2], [0, 1, 2], [0, 1, 2]]);
  });

  it('measures the axis from the totals of the values that belong together', () => {
    const chart = barChart({ full, gap: gaps.start });
    expect(chart._facetTickLabelValues('y')).toEqual(['1', '22', '33']);
  });

  // Through the real constructor, whose class fields are set after it has
  // grouped the bars
  it('knows the order of the series in a chart that has loaded', async () => {
    const state = new ParaState(new GlobalState({}), {});
    await state.setManifest(manifest({ a: full, b: full }, 'column', 'date'));
    const chart = state.chartInfo as BarChartInfo;
    expect(chart.seriesInStackOrder).toEqual(['b', 'a']);
    expect(groups(chart)).toEqual(full.map(([x, y]) => [x, { a: y, b: y }]));
  });

  it('says so when a series has two values for one group', () => {
    expect(() => barChart({ a: [['1960', 1], ['1960', 2]] })).toThrow(/more than one value/);
  });
});
