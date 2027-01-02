// 100% BARS: stacking 'percent' (BarChartInfo), with the stories' manifests:
// their shares, their axes, what they say, and their citations.
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { type BarChartInfo } from '../../../../lib/chart_types/bar_chart';
import titanic from '../../../stories/percent/titanic.json';
import electricity from '../../../stories/percent/electricity.json';

type Series = { key: string, records: { x: string, y: string }[] }[];

async function load(type: 'bar' | 'column', stacking = 'percent', edit?: (series: Series) => void) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, {
    [`type.${type}.stacking`]: stacking, [`type.${type}.isDrawTotalLabels`]: true,
  });
  const manifest = structuredClone(titanic) as any;
  manifest.jim.datasets[0].representation.subtype = type;
  delete manifest.extensions;
  edit?.(manifest.jim.datasets[0].series);
  await state.setManifest(manifest);
  const chart = state.chartInfo as BarChartInfo;
  const points = state.model!.series.map(series => series.datapoints);
  return { state, chart, points };
}

describe.each(['bar', 'column'] as const)('100%% bars (%s)', type => {
  it("shows the inquiry's own percentages", async () => {
    const { chart } = await load(type);
    const saved = Object.values(chart.clusteredData).map(cluster =>
      cluster.stacks.stack.shareOf(chart.model!.series[0].key)!.toFixed(2));
    expect(saved).toEqual(['62.46', '41.40', '25.21', '23.95']);
  });

  it('fills every bar, on an axis from 0% to 100%', async () => {
    const { chart } = await load(type);
    for (const cluster of Object.values(chart.clusteredData)) {
      const { stack } = cluster.stacks;
      const length = Object.keys(stack.bars).reduce((sum, key) => sum + chart.lengthOf(stack, key), 0);
      expect(length).toBeCloseTo(100, 10);
    }
    const labels = chart.computeAxisLabelTiers('y', false)[0].labels;
    expect([labels[0], labels.at(-1)]).toEqual(['0%', '100%']);
  });

  it('says the share, then the amount', async () => {
    const { chart, points } = await load(type);
    expect(chart.datapointText(points[0][0])).toBe('First class: 62%, 203 of 325.');
    expect(chart.valueLabel(points[1][3])).toBe('76%');
    expect(chart.totalLabels).toEqual(['325', '285', '706', '885']);
  });

  it('analyzes the amounts, not the axis', async () => {
    const percent = await load(type);
    const amounts = await load(type, 'standard');
    expect(percent.chart.analysisInterval).toEqual(amounts.chart.yRangeInfo!.interval);
  });

  it('goes back to amounts, axis and all, if any value is negative', async () => {
    const { chart, points } = await load(type, 'percent', series => { series[1].records[0].y = '-5'; });
    expect(chart.isPercent).toBe(false);
    expect(chart.computeAxisLabelTiers('y', false)[0].labels.join()).not.toContain('%');
    expect(chart.datapointText(points[0][0])).not.toContain('%');
  });

  it('has no shares for a bar that adds up to 0', async () => {
    const { chart, points } = await load(type, 'percent', series =>
      series.forEach(({ records }) => { records[0].y = '0'; }));
    expect(chart.datapointText(points[0][0])).not.toContain('%');
    expect(chart.valueLabel(points[0][0])).toBe('0');
    expect(chart.datapointText(points[0][1])).toContain('41%');
  });

  it('says small amounts, not "0 of 0"', async () => {
    const { chart, points } = await load(type, 'percent', series =>
      series.forEach(({ records }, i) => { records[0].y = ['0.001', '0.002'][i]; }));
    expect(chart.datapointText(points[0][0])).toBe('First class: 33%, 0.001 of 0.003.');
    expect(chart.datapointText(points[1][0])).toBe('First class: 67%, 0.002 of 0.003.');
    expect(chart.totalLabels[0]).toBe('0.003');
  });

  it('changes nothing for ordinary stacking', async () => {
    const { chart, points } = await load(type, 'standard');
    expect(chart.datapointText(points[0][0])).toMatch(/^First class, 203\./);
    expect(chart.yRangeInfo!.interval.end).toBeGreaterThanOrEqual(885);
    expect(chart.totalLabels).toEqual([]);
  });
});

describe("the Titanic manifest's topics", () => {
  // Without them, ChartSignal makes names from the title and the series:
  // "the Titanic,s" and "Saveds"
  it('give ChartSignal words that it can use', async () => {
    const { chart } = await load('column');
    const { text } = await chart.summarizer.getChartSummaryHighlighted();
    expect(text).toContain('compares the numbers of people.');
    const series = await Promise.all(chart.model!.seriesKeys.map(key => chart.summarizer.getSeriesSummary(key)));
    expect(series[0].text).toContain('the number of survivors');
    expect(series[1].text).toContain('the number of deaths');
  });
});

describe("the Titanic manifest's citations", () => {
  const { sources, provenance, datasets } = titanic.jim;

  it('has one statement for each value, which agrees with it', () => {
    const cited: string[] = [];
    for (const statement of provenance) {
      const [, key, x] = /series\[\?\(@\.key=='(.+?)'\)\]\.records\[\?\(@\.x=='(.+?)'\)\]$/.exec(statement.json)!;
      const records = datasets[0].series.find(series => series.key === key)!.records.filter(r => r.x === x);
      expect(records).toHaveLength(1);
      cited.push(`${key} ${x}`);
      const [, saved, onBoard] = /^Total (\d+) out of (\d+), or [\d.]+ percent\.$/
        .exec(statement.sources[0].selector.match)!;
      expect(records[0].y).toBe(statement.method === 'published' ? saved : String(+onBoard - +saved));
      if (statement.method === 'derived') {
        expect(statement.derivation!.formula).toBe(`${onBoard} - ${saved}`);
      }
      expect(sources.map(source => source.id)).toContain(statement.sources[0].source);
    }
    expect(new Set(cited).size).toBe(8);
  });
});

describe('the electricity chart', () => {
  const { sources, provenance, datasets } = electricity.jim;
  const amount = (key: string, x: string) =>
    datasets[0].series.find(series => series.key === key)!.records.find(record => record.x === x)!.y;

  it('shows shares, and describes them in words that work', async () => {
    const globalState = new GlobalState({});
    globalState.init();
    const state = new ParaState(globalState, {});
    await state.setManifest(structuredClone(electricity) as any);
    const chart = state.chartInfo as BarChartInfo;
    expect(chart.isPercent).toBe(true);
    const [coal, , , , solar] = state.model!.series;
    expect(chart.datapointText(coal.datapoints[0])).toBe('2015: 33%, 1.35 million of 4.08 million.');
    expect(chart.datapointText(solar.datapoints[10])).toBe('2025: 6.8%, 300,303 of 4.43 million.');
    const { text } = await chart.summarizer.getChartSummaryHighlighted();
    expect(text).toContain('compares the electricity outputs over time from 2015 to 2025.');
  });

  it("quotes each year's row, which has its values", () => {
    // Where each series is in the row, after the year
    const columns = {
      'Coal': 1, 'Natural gas': 4, 'Nuclear': 6, 'Hydroelectric': 7, 'Solar': 8,
      'Wind and other renewables': 9,
    };
    const years = datasets[0].series[0].records.map(record => record.x);
    for (const method of ['published', 'derived']) {
      const statements = provenance.filter(statement => statement.method === method);
      expect(statements).toHaveLength(years.length);
      statements.forEach((statement, i) => {
        expect(statement.json).toContain(`[?(@.x=='${years[i]}')]`);
        expect(statement.sources![0].source).toBe(sources[0].id);
        const row = statement.sources![0].selector.match.split(' ');
        const numbers = row.map(text => Number(text.replaceAll(',', '')));
        expect(row[0]).toBe(years[i]);
        if (method === 'published') {
          for (const [key, column] of Object.entries(columns)) {
            expect(amount(key, years[i])).toBe(String(numbers[column]));
          }
        } else {
          const parts = [2, 3, 5, 11];
          expect(statement.derivation!.formula).toBe(parts.map(part => row[part]).join(' + '));
          expect(amount('Everything else', years[i]))
            .toBe(String(parts.reduce((sum, part) => sum + numbers[part], 0)));
        }
      });
    }
  });
});
