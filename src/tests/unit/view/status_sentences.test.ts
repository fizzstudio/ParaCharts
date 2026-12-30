// WHAT CAPTIONS AND DESCRIPTIONS SAY about estimated and projected values
// (lib/chart_types/status_sentences.ts and status_trends.ts)
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extendedSummarizerFromModelAndLang, Line, modelFromInlineManifest } from '@fizz/chartsignal-internal';
import { statusPhrases, summarizerFor, withPhrases } from '../../../../lib/chart_types/status_sentences';
import { continuedTrend, trendsOf } from '../../../../lib/chart_types/status_trends';
import { Localization } from '../../../../lib/l10n/l10n';
import { parseActions } from '../../../../lib/paraactions/paraactions';

const words = new Localization(() => 'en');
const FIRST_YEAR = 2020;

/** A line chart with these statuses, a letter for each value, by the series' names */
function modelOf(seriesStatuses: Record<string, string>) {
  const manifest = JSON.parse(readFileSync(
    resolve(__dirname, '../../../stories/uncertainty/global-temperature.json'), 'utf8'));
  const dataset = manifest.jim.datasets[0];
  dataset.representation.subtype = 'line';
  dataset.series = Object.entries(seriesStatuses).map(([key, letters], series) => ({
    ...dataset.series[0],
    key,
    records: [...letters].map((letter, i) => ({
      x: `${FIRST_YEAR + i}`, y: `${1 + i * (series + 1)}`,
      status: { a: 'observed', e: 'estimated', p: 'projected' }[letter],
    })),
  }));
  return modelFromInlineManifest(manifest);
}
/** The same, with these values too, and a unit, if it's not degrees */
function modelWith(all: Record<string, [number[], string]>, units?: string) {
  const model = modelOf(Object.fromEntries(Object.entries(all).map(([key, [, letters]]) => [key, letters])));
  const manifest = structuredClone(model.manifest) as any;
  const [dataset] = manifest.jim.datasets;
  if (units) dataset.facets.y.units = units;
  Object.values(all).forEach(([ys], i) => dataset.series[i].records.forEach((record: any, j: number) => { record.y = `${ys[j]}`; }));
  return modelFromInlineManifest(manifest);
}
const said = (seriesStatuses: Record<string, string>) => statusPhrases(modelOf(seriesStatuses), words).map(({ text }) => text);

describe('the sentences', () => {
  it.each<[string, Record<string, string>, string[]]>([
    ['nothing, if every value is observed', { A: 'aaaa' }, []],
    ['one label each', { A: 'aaep' }, ['This chart estimates the value for 2022, and projects the value for 2023.']],
    ['two labels', { A: 'aapp' }, ['This chart projects the values for 2022 and 2023.']],
    ['a range', { A: 'aapppp' }, ['This chart projects the values from 2022 to 2025.']],
    ['three labels that aren\'t in a row', { A: 'eaeae' }, ['This chart estimates the values for 2020, 2022, and 2024.']],
    ['how many, if there are too many to list', { A: 'eaeaeae' }, ['This chart estimates 4 of the 7 values.']],
    ['once for every series, if they\'re the same', { A: 'aap', B: 'aap' }, ['This chart projects the values for 2022.']],
    ['which series, if they differ', { A: 'aae', B: 'aee' },
      ['This chart estimates values for A in 2022, and for B in 2021 and 2022.']],
    ['three series that differ', { A: 'aae', B: 'aee', C: 'eaa' },
      ['This chart estimates values for A in 2022, for B in 2021 and 2022, and for C in 2020.']],
    ['one value in one series', { A: 'aae', B: 'aaa' }, ['This chart estimates the value for A in 2022.']],
    ['a range in one series', { A: 'aeee', B: 'aaaa' }, ['This chart estimates the values for A from 2021 to 2023.']],
    ['how many, if too many series differ', { A: 'ap', B: 'pa', C: 'ap', D: 'pa', E: 'aa' }, ['This chart projects 4 of the 10 values.']],
  ])('say %s', (_name, statuses, sentences) => {
    expect(said(statuses)).toEqual(sentences);
  });

  it('list categories in parentheses, since "in" may not suit them', () => {
    const model = modelOf({ A: 'aae', B: 'aee' });
    const facet = model.getFacet(model.independentFacetKeys[0])!;
    vi.spyOn(model, 'getFacet').mockReturnValue({ ...facet, datatype: 'string' });
    expect(statusPhrases(model, words).map(({ text }) => text)).toEqual(['This chart estimates values for A (2022), and for B (2021 and 2022).']);
  });

  it('say which way the trend goes that projections continue, but not estimates', () => {
    const saidOf = (letters: string, trend: 'rising' | 'falling') =>
      statusPhrases(modelOf({ A: letters }), words, trend).map(({ text }) => text);
    expect(saidOf('aaep', 'rising')).toEqual(
      ['This chart estimates the value for 2022.', 'The projected value for 2023 continues the rising trend.']);
    expect(saidOf('aappp', 'falling')).toEqual(['The projected values from 2022 to 2024 continue the falling trend.']);
  });
});

/** A line's trends, as the points each starts and ends at, and its direction */
const trends = (ys: number[], split?: number) => {
  const { trends } = trendsOf(new Line(ys.map((y, x) => ({ x, y }))), split);
  return trends.map(({ start, end, slopeInfo }) => [start, end - 1, slopeInfo.classes[0]]);
};

describe('trends', () => {
  it('turn where the line does, just before a projection', () => {
    const temperatures = [1.15, 1.45, 1.55, 1.44, 1.5, 1.7];
    // Taken all together, the last four were "stable"
    expect(trends(temperatures).at(-1)).toEqual([2, 5, 0]);
    expect(trends(temperatures, 3)).toEqual([[0, 2, 1], [2, 3, -1], [3, 5, 1]]);
  });

  it('aren\'t broken where the line doesn\'t turn', () => {
    expect(trends([66, 70, 76, 81, 86, 94, 103], 2)).toEqual([[0, 6, 1]]);
  });

  it('are continued only by projections that go the same way, in a trend that started before them', () => {
    const continued = (ys: number[], start: number, split?: number) => {
      const line = new Line(ys.map((y, x) => ({ x, y })));
      return continuedTrend(line, trendsOf(line, split).trends, start);
    };
    expect(continued([1, 2, 3, 4, 5], 3)).toBe('rising');
    expect(continued([5, 4, 3, 2, 1], 3)).toBe('falling');
    // It's the first to rise
    expect(continued([5, 4, 3, 5], 3, 2)).toBeUndefined();
    // It dips at the end of a rise
    expect(continued([25.9, 33.9, 30, 33.6, 35.5, 34.9], 5)).toBeUndefined();
  });
});

const storyModel = (name: string) => modelFromInlineManifest(JSON.parse(readFileSync(
  resolve(__dirname, `../../../stories/uncertainty/${name}.json`), 'utf8')));

describe('the caption and description', () => {
  it('follow the whole trend of several series, and say how far it\'s projected', async () => {
    const summarizer = summarizerFor(storyModel('coffee-carts'), words, 'en');
    const ending = 'The total coffee sales rises throughout the chart. '
      + 'This chart estimates values for Harbor in 2026, and for Station in 2025 and 2026. '
      + 'The projected values for 2027 and 2028 continue the rising trend.';
    expect((await summarizer.getConciseSummaryHighlighted()).text).toBe(ending);
    expect((await summarizer.getChartSummaryHighlighted()).text).toBe(
      'This column chart compares the coffee sales over time from 2022 to 2026, projected to 2028. '
      + `The 3 bars of each group show the coffee sales for Park, Harbor, and Station. ${ending}`);
  });

  it('give the last projected value of one series, and say that a peak is projected', async () => {
    const summarizer = summarizerFor(storyModel('global-temperature'), words, 'en');
    const { text } = await summarizer.getChartSummaryHighlighted();
    expect(text).toContain('to 1.5 degrees in 2026, projected to be 1.7 degrees in 2027.');
    expect(text).toContain('rises from 2022 to 2024, falls to 2025, and then rises to 2027.');
    expect(text).toContain('peaks at 1.7 degrees in 2027 (projected).');
    expect(text).toMatch(/The projected value for 2027 continues the rising trend\.$/);
  });

  it.each([['es', /^Este gráfico .* en 2026, projected to be 1,7 grados in 2027\./], ['de', /^Dieses .* 2026, projected to be 1,7 Grad in 2027\./]] as const)(
    'are in ChartSignal\'s language, even if our own words aren\'t translated yet: %s', async (lang, start) => {
      expect((await summarizerFor(storyModel('global-temperature'), new Localization(() => 'en'), lang).getChartSummaryHighlighted()).text).toMatch(start);
    });

  it('round values as ChartSignal does', async () => {
    const { text } = await summarizerFor(storyModel('video-games'), words, 'en').getChartSummaryHighlighted();
    expect(text.match(/around 243 billion dollars/g)).toHaveLength(2);
  });

  it.each([
    ['percent', [0.1, 0.2, 0.3, 0.4], '30%', '40%'],
    ['percent', [0.001, 0.002, 0.003, 0.004], '0.3%', '0.4%'],
    ['USD', [10, 20, 30, 40], '$30', '$40'],
    ['degrees', [10, 20, 30, 40], '30 degrees', '40 degrees'],
  ])('give a projected value in the same units as the others: %s, %j', async (units, ys, before, last) => {
    const { text } = await summarizerFor(modelWith({ A: [ys, 'aaap'] }, units), words, 'en').getChartSummaryHighlighted();
    expect(text).toContain(`to ${before} in 2022, projected to be ${last} in 2023.`);
    expect(text).toContain(`peaks at ${last} in 2023 (projected).`);
  });

  // ChartSignal leaves its own values out for this unit ("from  in 2020"), so only ours is checked
  it('give a projected value without a unit if the unit is "number"', async () => {
    const { text } = await summarizerFor(modelWith({ A: [[10, 20, 30, 40], 'aaap'] }, 'number'), words, 'en').getChartSummaryHighlighted();
    expect(text).toContain('projected to be 40 in 2023.');
  });

  it('don\'t say projections continue a trend if some come before it', async () => {
    const summarizer = summarizerFor(modelWith({ A: [[10, 20, 30, 15, 20, 25, 30], 'aaapaap'] }), words, 'en');
    for (const { text } of [await summarizer.getConciseSummaryHighlighted(), await summarizer.getChartSummaryHighlighted()]) {
      expect(text).toMatch(/This chart projects the values for 2023 and 2026\.$/);
      expect(text).not.toContain('continue');
    }
  });

  it.each(['aaap', 'aaep'])('highlight only projected points for how far they go, if the series\' start apart: %s', async (letters) => {
    const model = modelWith({ A: [[1, 2, 3, 4], 'aapp'], B: [[2, 3, 4, 5], letters] });
    const { text, highlights } = await summarizerFor(model, words, 'en').getChartSummaryHighlighted();
    const { action } = highlights!.find(({ start, end }) => text.slice(start, end).includes('projected to 2023'))!;
    const [a, b] = model.series.map(({ key }) => key);
    expect(action).toBe(`getSeries(${a}).getPoints(2,3).highlight() getSeries(${b}).getPoints(3).highlight()`);
  });

  it('don\'t say a projection continues a trend that it doesn\'t', async () => {
    const { text } = await summarizerFor(storyModel('movie-tickets'), words, 'en').getConciseSummaryHighlighted();
    expect(text).toMatch(/This chart estimates the value for 2026, and projects the value for 2027\.$/);
  });

  it.each(['aaappp', 'aaaaap', 'aaaaaa'])('go by where a series\' own projections start, not another\'s: %s', async letters => {
    const model = modelWith({ A: [[10, 20, 30, 40, 50, 48], 'aaaaap'], B: [[1, 2, 3, 4, 5, 6], letters], C: [[1, 2, 3, 4, 5, 6], 'aaaapp'] });
    const summarizer = summarizerFor(model, words, 'en');
    const [a, , c] = await Promise.all(model.series.map(({ key }) => summarizer.getSeriesSummary(key)));
    // It falls at the end
    expect(a.text).toMatch(/This chart projects the value for 2025\.$/);
    expect(c.text).toMatch(/The projected values for 2024 and 2025 continue the rising trend\.$/);
  });

  it.each(['coffee-carts', 'global-temperature', 'movie-tickets', 'nfl-salary-cap', 'video-games'])(
    'have each phrase where its highlight says, with a code of its own, and never say "observed": %s', async (name) => {
      const model = storyModel(name);
      const summarizer = summarizerFor(model, words, 'en');
      for (const { text, html, highlights } of [await summarizer.getConciseSummaryHighlighted(),
        await summarizer.getChartSummaryHighlighted(), await summarizer.getSeriesSummary(model.series[0].key)]) {
        expect(text).not.toMatch(/observed/i);
        const place = document.createElement('div');
        place.innerHTML = html;
        expect(place.textContent).toBe(text);
        expect(new Set(highlights!.map(({ phrasecode }) => phrasecode)).size).toBe(highlights!.length);
        for (const { start, end, phrasecode } of highlights!) {
          expect(place.querySelector(`[data-phrasecode="${phrasecode}"]`)!.textContent).toBe(text.slice(start, end));
        }
      }
    });

  it('highlight both kinds, if one sentence is about both', () => {
    const model = modelOf({ A: 'aaep' });
    const { key } = model.series[0];
    expect(statusPhrases(model, words).map(({ action }) => action)).toEqual(
      [`getSeries(${key}).getPoints(2).highlight() getSeries(${key}).getPoints(3).highlight()`]);
  });

  it('highlight the points they\'re about', () => {
    const model = modelOf({ A: 'aapp', B: 'aapp' });
    const [{ action }] = statusPhrases(model, words);
    expect(action).toBe(model.series.map(({ key }) => `getSeries(${key}).getPoints(2,3).highlight()`).join(' '));
    expect(parseActions(action)).toHaveLength(2);
  });

  it('are ChartSignal\'s if every value is observed, and so is what\'s said about a point', async () => {
    const model = modelOf({ A: 'aaaa' });
    const plain = extendedSummarizerFromModelAndLang(model, 'en');
    const summarizer = summarizerFor(model, words, 'en');
    for (const method of ['getConciseSummaryHighlighted', 'getChartSummaryHighlighted'] as const) {
      expect(await summarizer[method]()).toEqual(await plain[method]());
    }
    const [point] = model.series[0].datapoints;
    expect(summarizer.getDatapointSummary(point, 'statusBar')).toBe(plain.getDatapointSummary(point, 'statusBar'));
  });

  it('can be only of projections after the first value', async () => {
    const { text } = await summarizerFor(modelOf({ A: 'apppp' }), words, 'en').getChartSummaryHighlighted();
    expect(text).toMatch(/This chart projects the values from 2021 to 2024\.$/);
  });

  it('never read the data as HTML', () => {
    const { html, text } = withPhrases({ text: '', html: '' }, [{ text: '<img src=x onerror="alert(1)">: 1 & 2', action: 'a"b' }]);
    const place = document.createElement('div');
    place.innerHTML = html;
    expect(place.querySelector('img')).toBeNull();
    expect(place.textContent).toBe(text);
    expect(place.querySelector('span')!.dataset.action).toBe('a"b');
  });
});
