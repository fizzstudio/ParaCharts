// THE GDP CHART (src/stories/stacked/gdp.json): stacks with positive and
// negative values, and a citation for every value.
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { type BarChartInfo } from '../../../../lib/chart_types/bar_chart';
import gdp from '../../../stories/stacked/gdp.json';

describe('the GDP chart', () => {
  const { sources, provenance, datasets } = gdp.jim;

  it("adds up to each year's growth, with room for every bar", async () => {
    const globalState = new GlobalState({});
    globalState.init();
    const state = new ParaState(globalState, {});
    await state.setManifest(structuredClone(gdp) as any);
    const chart = state.chartInfo as BarChartInfo;
    const stacks = Object.values(chart.clusteredData).map(cluster => cluster.stacks.stack);
    // BEA's growth rates, to one decimal place
    const growth = [1.8, 2.5, 3.0, 2.6, -2.1, 6.3, 2.4, 2.9, 3.0, 2.3];
    stacks.forEach((stack, i) => expect(Math.abs(stack.total - growth[i])).toBeLessThan(0.051));
    expect(stacks[4].ends).toEqual({ start: -2.69, end: 0.6 });
    const { start, end } = chart.yRangeInfo!.interval;
    expect([start <= -2.69, end >= 7.48]).toEqual([true, true]);
    const { text } = await chart.summarizer.getChartSummaryHighlighted();
    expect(text).toContain('compares the GDP growth contributions over time from 2016 to 2025.');
  });

  it('quotes the row for each value', () => {
    const cited = provenance.map(statement => {
      const [, key, x] = /series\[\?\(@\.key=='(.+?)'\)\]\.records\[\?\(@\.x=='(.+?)'\)\]$/.exec(statement.json)!;
      const value = datasets[0].series.find(series => series.key === key)!.records.find(record => record.x === x)!.y;
      const [{ source, selector }] = statement.sources;
      expect(selector.match).toBe(`${x}-01-01 ${value}`);
      expect(sources.map(({ id }) => id)).toContain(source);
      return `${key} ${x}`;
    });
    expect(new Set(cited).size).toBe(40);
  });
});
