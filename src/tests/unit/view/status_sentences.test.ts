// WHAT CAPTIONS AND DESCRIPTIONS SAY about estimated and projected values
// (lib/chart_types/status_sentences.ts)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extendedSummarizerFromModelAndLang, modelFromInlineManifest } from '@fizz/chartsignal-internal';
import { statusPhrases, withPhrases, withStatusSentences } from '../../../../lib/chart_types/status_sentences';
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

  it('end with the sentences, and are otherwise ChartSignal\'s', async () => {
    const { plain, summarizer } = await both({ A: 'aaep' });
    for (const method of ['getConciseSummaryHighlighted', 'getChartSummaryHighlighted'] as const) {
      const [before, after] = [await plain[method](), await summarizer[method]()];
      expect(after.text).toBe(`${before.text} The value for 2022 is estimated. The value for 2023 is projected.`);
      expect(after.html.startsWith(before.html)).toBe(true);
      // Each highlight is where its text is, with a code of its own
      const added = after.highlights!.slice(-2);
      expect(added.map(({ start, end }) => after.text.slice(start, end)))
        .toEqual([' The value for 2022 is estimated.', ' The value for 2023 is projected.']);
      expect(new Set(after.highlights!.map(({ phrasecode }) => phrasecode)).size).toBe(after.highlights!.length);
    }
  });

  it('highlight the points they\'re about', async () => {
    const { model } = await both({ A: 'aapp', B: 'aapp' });
    const [{ action }] = statusPhrases(model, words);
    expect(action).toBe(model.series.map(({ key }) => `getSeries(${key}).getPoints(2,3).highlight()`).join(' '));
    expect(parseActions(action)).toHaveLength(2);
  });

  it('are left alone if every value is observed, and so is the rest of what\'s said', async () => {
    const observed = await both({ A: 'aaaa' });
    expect(observed.summarizer).toBe(observed.plain);
    const { plain, summarizer, model } = await both({ A: 'aaap' });
    const { key, datapoints } = model.series[0];
    expect((await summarizer.getSeriesSummary(key)).text).toBe((await plain.getSeriesSummary(key)).text);
    expect(summarizer.getDatapointSummary(datapoints[0], 'statusBar')).toBe(plain.getDatapointSummary(datapoints[0], 'statusBar'));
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
