// WHAT CAPTIONS AND DESCRIPTIONS SAY about estimated and projected values
// (lib/chart_types/status_sentences.ts)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extendedSummarizerFromModelAndLang, modelFromInlineManifest } from '@fizz/chartsignal-internal';
import { statusPhrases, valuePhrases, withPhrases, withStatusSentences } from '../../../../lib/chart_types/status_sentences';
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
const said = (seriesStatuses: Record<string, string>) => statusPhrases(modelOf(seriesStatuses), words).map(({ text }) => text);

describe('the sentences', () => {
  it.each<[string, Record<string, string>, string[]]>([
    ['nothing, if every value is observed', { A: 'aaaa' }, []],
    ['one label each', { A: 'aaep' }, ['The value for 2022 is estimated.', 'The value for 2023 is projected.']],
    ['two labels', { A: 'aapp' }, ['The values for 2022 and 2023 are projected.']],
    ['a range', { A: 'aapppp' }, ['The values from 2022 to 2025 are projected.']],
    ['three labels that aren\'t in a row', { A: 'eaeae' }, ['The values for 2020, 2022, and 2024 are estimated.']],
    ['how many, if there are too many to list', { A: 'eaeaeae' }, ['4 of the 7 values are estimated.']],
    ['once for every series, if they\'re the same', { A: 'aap', B: 'aap' }, ['The values for 2022 are projected.']],
    ['each series, if they differ', { A: 'aap', B: 'app' },
      ['A: The value for 2022 is projected.', 'B: The values for 2021 and 2022 are projected.']],
    ['the only series that has any', { A: 'aap', B: 'aaa' }, ['A: The value for 2022 is projected.']],
    ['how many, if too many series differ', { A: 'ap', B: 'pa', C: 'ap', D: 'pa', E: 'aa' }, ['4 of the 10 values are projected.']],
  ])('say %s', (_name, statuses, sentences) => {
    expect(said(statuses)).toEqual(sentences);
  });
});

describe('the caption and description', () => {
  const both = async (statuses: Record<string, string>) => {
    const model = modelOf(statuses);
    const plain = extendedSummarizerFromModelAndLang(model, 'en');
    const summarizer = withStatusSentences(plain, model, words);
    return { plain, summarizer, model };
  };

  const METHODS = ['getConciseSummaryHighlighted', 'getChartSummaryHighlighted'] as const;

  it('are ChartSignal\'s, of only the observed values, and then the others\' values', async () => {
    const observed = extendedSummarizerFromModelAndLang(modelOf({ A: 'aaa' }), 'en');
    const { summarizer } = await both({ A: 'aaaep' });
    const added = ['This describes 2020 to 2022, where every value is observed.',
      'The estimated value for 2023 is 4 degrees.', 'The projected value for 2024 is 5 degrees.'];
    for (const method of METHODS) {
      const [plain, { text, html, highlights }] = [await observed[method](), await summarizer[method]()];
      expect(text).toBe([plain.text, ...added].join(' '));
      expect(html.startsWith(plain.html)).toBe(true);
      // Each highlight is where its text is, with a code of its own
      expect(highlights!.slice(-3).map(({ start, end }) => text.slice(start, end).trim())).toEqual(added);
      expect(new Set(highlights!.map(({ phrasecode }) => phrasecode)).size).toBe(highlights!.length);
    }
  });

  it('never call an estimate or a projection the peak, or part of a trend', async () => {
    const model = modelFromInlineManifest(JSON.parse(readFileSync(
      resolve(__dirname, '../../../stories/uncertainty/global-temperature.json'), 'utf8')));
    const summarizer = withStatusSentences(extendedSummarizerFromModelAndLang(model, 'en'), model, words);
    const { text } = await summarizer.getChartSummaryHighlighted();
    expect(text).toContain('rises from 2022 to 2024, and then falls to 2025.');
    expect(text).toContain('peaks at 1.55 degrees in 2024. The estimated value for 2026 is 1.5 degrees. The projected value for 2027 is 1.7 degrees.');
    expect(text).not.toContain('where every value');
    expect((await summarizer.getSeriesSummary(model.series[0].key)).text).toContain('peaks at 1.55 degrees in 2024.');
  });

  it('give the first and last of three or more in a row, and only count many that aren\'t', async () => {
    const said = async (letters: string) => (await (await both({ A: letters })).summarizer.getConciseSummaryHighlighted()).text;
    expect(await said('aappp')).toContain('The projected values run from 3 degrees for 2022 to 5 degrees for 2024.');
    expect(await said('aeaeaeae')).toContain('4 of the 8 values are estimated.');
  });

  it('highlight the right points when there are estimates among the observed values', async () => {
    const { summarizer } = await both({ A: 'aeaea' });
    const { text, html, highlights } = await summarizer.getChartSummaryHighlighted();
    expect(text).toContain('This describes only the observed values.');
    const actions = highlights!.map(({ action }) => action ?? '').join();
    // The third observed value is the fifth point
    expect(actions).toContain('getSequence(0, 5)');
    expect(actions).toContain('getPoints(4)');
    expect(actions).not.toContain('getPoints(2)');
    expect(html).toContain('getSequence(0, 5)');
  });

  it('say only which values they are for several series, and give them in each one\'s summary', async () => {
    const { summarizer, model } = await both({ A: 'aaaap', B: 'aaaep' });
    for (const method of METHODS) {
      expect((await summarizer[method]()).text).toMatch(
        /This describes 2020 to 2022, where every value is observed\. B: The value for 2023 is estimated\. The values for 2024 are projected\.$/);
    }
    // All four of its own observed values, not only the three that both have
    const { text } = await summarizer.getSeriesSummary(model.series[0].key);
    expect(text).toContain('to 4 degrees in 2023');
    expect(text).toMatch(/The projected value for 2024 is 5 degrees\.$/);
  });

  it('are of every value, if too few are observed for a trend', async () => {
    const { plain, summarizer } = await both({ A: 'apppp' });
    const before = await plain.getConciseSummaryHighlighted();
    expect((await summarizer.getConciseSummaryHighlighted()).text).toBe(`${before.text} The values from 2021 to 2024 are projected.`);
  });

  it('are in the descriptions\' language, units and all, where ChartSignal writes them', () => {
    const model = modelOf({ A: 'aap' });
    const { templum } = extendedSummarizerFromModelAndLang(model, 'es');
    expect(valuePhrases(model.series[0], model, words, templum)[0].text).toContain('3 grados');
  });

  it('highlight the points they\'re about', async () => {
    const { model } = await both({ A: 'aapp', B: 'aapp' });
    const [{ action }] = statusPhrases(model, words);
    expect(action).toBe(model.series.map(({ key }) => `getSeries(${key}).getPoints(2,3).highlight()`).join(' '));
    expect(parseActions(action)).toHaveLength(2);
  });

  it('are left alone if every value is observed, and so is what\'s said about a point', async () => {
    const observed = await both({ A: 'aaaa' });
    expect(observed.summarizer).toBe(observed.plain);
    const { plain, summarizer, model } = await both({ A: 'aaap', B: 'aaaa' });
    const [point] = model.series[0].datapoints;
    expect(summarizer.getDatapointSummary(point, 'statusBar')).toBe(plain.getDatapointSummary(point, 'statusBar'));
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
