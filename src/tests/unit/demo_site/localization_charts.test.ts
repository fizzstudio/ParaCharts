// THE LOCALIZATION PAGE'S CHARTS: that together, they use every phrase a chart
// can. If this fails after a ChartSignal update, a new phrase needs a dataset
// (demo-site/src/localization/charts.ts).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { type Manifest, modelFromInlineManifest } from '@fizz/chartsignal-internal';
import { CHARTS, chartFrom, DATASETS } from '../../../../demo-site/src/localization/charts';
import { descriptionsOf, phraseTable, traceUseful } from '../../../../demo-site/src/localization/descriptions';
import { LivePhrases, phrasesIn } from '../../../../demo-site/src/localization/phrases';

const FOLDER = 'demo-site/public/tools/localization/data';

/** Phrases that no chart shows, and why */
const NOT_SHOWN = [
  // ChartSignal never uses these
  'LINE.INTERSECT', 'LINE_SERIES.INTERSECTION', 'LINE_SERIES.JUST_AFTER_INTERSECTION',
  'LINE_SERIES.JUST_BEFORE_INTERSECTION', 'BASE_SERIES.JUST_AFTER_INTERSECTION',
  'BASE.SHORT_SUMMARY', 'BASE.DATAPOINT_SUMMARY',
  // Nor these: it says the same things in English that's in its code
  'SCATTER_CLUSTER.TIED_FOR', 'SCATTER_CLUSTER.IN_REGION', 'SCATTER_CLUSTER.CENTROID_AT',
  'SCATTER_CLUSTER.LEAST_DENSE', 'SCATTER_CLUSTER.MOST_DENSE',
  // For sentences that ParaCharts doesn't ask for, or that our charts can't lead to
  '1', 'LINE_SERIES.RECORD_COUNT', 'BASE.SHORT_CLAUSE', 'BASE.MULTI_NON_TIME_SERIES', 'AT_LOCATION',
  // For a pie or donut chart with several series
  'PASTRY_SERIES.THIS_SERIES', 'BASE.EXTREME_LABEL', 'BASE.EXTREME_SENTENCE',
  // For kinds of charts that aren't in the menu
  'CHART_TYPES.graph', 'CHART_SERIES_TYPES.graph', 'CHART_TYPES.candlestick', 'CHART_SERIES_TYPES.candlestick',
  'CHART_SERIES_TYPES.heatmap',
];

function manifestOf({ type, data }: typeof CHARTS[number]): Manifest {
  const manifest = JSON.parse(readFileSync(`${FOLDER}/${data}.json`, 'utf8'));
  manifest.jim.datasets[0].representation.subtype = type;
  return manifest;
}

describe('the localization page\'s charts', () => {
  it('use every phrase that charts can show, and say so if one doesn\'t', async () => {
    let phrases: LivePhrases | undefined;
    let all: string[] = [];
    const used = new Set<string>();
    const byChart: string[] = [];
    for (const chart of CHARTS) {
      const model = modelFromInlineManifest(manifestOf(chart));
      if (!phrases) {
        const table = phraseTable(model, 'en');
        all = [...phrasesIn(table).keys()];
        phrases = new LivePhrases(table);
      }
      const descriptions = await traceUseful(await descriptionsOf(model), phrases);
      expect(descriptions.size, `${chart.type} ${chart.data}`).toBeGreaterThan(1);
      const inChart = new Set<string>();
      for (const { ranges, isPlaced } of descriptions.values()) {
        expect(isPlaced).toBe(true);
        for (const { id } of ranges) inChart.add(id);
      }
      for (const id of inChart) used.add(id);
      byChart.push(`"${chart.data}/${chart.type}": ${JSON.stringify([...inChart].sort())}`);
    }
    // The page counts what's left with this file. If it's out of date, add -u
    // to the command that runs this test, to write it again.
    await expect(`{\n${byChart.join(',\n')}\n}\n`)
      .toMatchFileSnapshot('../../../../demo-site/src/localization/chart_phrases.json');
    expect(all.length).toBeGreaterThan(200);
    expect(all.filter((id) => !used.has(id)).sort()).toEqual([...NOT_SHOWN].sort());
  }, 30_000);

  it('have data files, with no descriptions of their own, which would be used instead', () => {
    expect(readdirSync(FOLDER).map((file) => file.replace('.json', '')).sort()).toEqual(Object.keys(DATASETS).sort());
    for (const chart of CHARTS) {
      expect(manifestOf(chart).jim.datasets[0]).not.toHaveProperty('description');
    }
  });

  it('are found by address, with one of the same type if there\'s no such pair', () => {
    expect(chartFrom('?type=donut&data=universe')).toEqual({ type: 'donut', data: 'universe' });
    expect(chartFrom('?type=venn&data=universe')).toEqual({ type: 'venn', data: 'animals' });
    expect(chartFrom('?type=<b>')).toEqual({ type: 'line', data: 'median-age' });
  });
});
