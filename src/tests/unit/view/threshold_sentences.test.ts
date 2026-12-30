// WHAT DESCRIPTIONS AND ANNOUNCEMENTS SAY ABOUT THRESHOLDS
// (lib/chart_types/threshold_sentences.ts)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modelFromInlineManifest, type PlaneModel, type ThresholdAnnotation } from '@fizz/chartsignal-internal';
import { describe, expect, it } from 'vitest';
// First: the chart types and the state import each other
import '../../../../lib/state';
import { summarizerFor, valueText } from '../../../../lib/chart_types/status_sentences';
import { thresholdInPopup, thresholdPhrases, thresholdsAt } from '../../../../lib/chart_types/threshold_sentences';
import { PlaneChartInfo } from '../../../../lib/chart_types/plane_chart';
import { Localization } from '../../../../lib/l10n/l10n';

const words = new Localization(() => 'en');
const FIRST_YEAR = 2020;

/** A chart with these values, by the series' names, and a threshold at 10 called Target, unless told otherwise */
function chartWith(all: Record<string, number[]>, { at = 10, name = 'Target', polarity, categories = false }: {
  at?: number; name?: string; polarity?: string; categories?: boolean;
} = {}) {
  const manifest = JSON.parse(readFileSync(
    resolve(__dirname, '../../../stories/thresholds/movie-tickets-target.json'), 'utf8'));
  const [dataset] = manifest.jim.datasets;
  delete dataset.facets.status;
  if (categories) Object.assign(dataset.facets.x, { datatype: 'string', measure: 'nominal' });
  dataset.series = Object.entries(all).map(([key, ys]) => ({
    ...dataset.series[0], key, records: ys.map((y, i) => ({ x: categories ? 'ABCDEFGH'[i] : `${FIRST_YEAR + i}`, y: `${y}` })),
  }));
  const [annotation] = manifest.jim.annotations;
  annotation.target.marker.selector.value = at;
  Object.assign(annotation.content, { polarity, label: { en: name } });
  const model = modelFromInlineManifest(manifest) as PlaneModel;
  const summarizer = summarizerFor(model, words, 'en', () => model.allThresholdAnnotations);
  const inWords = (value: number) => valueText(value, model, summarizer);
  return {
    model, summarizer,
    said: () => thresholdPhrases(model.allThresholdAnnotations, model, words, inWords).map(({ text }) => text),
    actions: () => thresholdPhrases(model.allThresholdAnnotations, model, words, inWords).map(({ action }) => action),
    saidAt: (index: number) => thresholdsAt(model.series[0].datapoints[index], model.allThresholdAnnotations, model, words, inWords),
  };
}
const TARGET = 'the Target threshold of 10 billion dollars';

describe('the sentence for one series', () => {
  it.each<[string, number[], string]>([
    ['one place, and a range', [5, 11, 5, 11, 12, 13], `is above ${TARGET} in 2021, and from 2023 to 2025.`],
    ['places that aren\'t in a range', [11, 5, 11, 12], `is above ${TARGET} in 2020, 2022, and 2023.`],
    ['a count, if there are too many', [11, 5, 11, 5, 11, 5, 11], `is above ${TARGET} for 4 of the 7 values.`],
    ['every value', [11, 12, 13], `is above ${TARGET} throughout.`],
    ['no value, by the side they are on', [5, 6, 7], `is below ${TARGET} throughout.`],
    ['no value, if one is exactly on it', [5, 10, 7], `is never above ${TARGET}.`],
  ])('says %s', (_name, values, sentence) => {
    expect(chartWith({ Sales: values }).said()).toEqual([`The box office ${sentence}`]);
  });

  it('says which are below if below is better', () => {
    expect(chartWith({ Sales: [5, 11, 5] }, { polarity: 'below-is-better' }).said()).toEqual([`The box office is below ${TARGET} in 2020 and 2022.`]);
    expect(chartWith({ Sales: [5, 11, 5] }, { polarity: 'above-is-better' }).said()).toEqual([`The box office is above ${TARGET} in 2021.`]);
  });

  it('has only the value if there\'s no name, and never rounds it', () => {
    expect(chartWith({ Sales: [5, 11] }, { name: '', at: 10.0625 }).said()).toEqual(['The box office is above the threshold of 10.0625 billion dollars in 2021.']);
  });

  it('doesn\'t make a range of categories', () => {
    expect(chartWith({ Sales: [11, 12, 13, 5] }, { categories: true }).said()).toEqual([`The box office is above ${TARGET} for A, B, and C.`]);
  });

  it('highlights the points it\'s about', () => {
    const { model, actions } = chartWith({ Sales: [5, 11, 5, 11] });
    expect(actions()).toEqual([`getSeries(${model.series[0].key}).getPoints(1,3).highlight()`]);
  });
});

describe('the sentences for several series', () => {
  it('compare each, or count them all if there are too many', () => {
    expect(chartWith({ North: [5, 11], South: [5, 6] }).said()).toEqual([
      `North is above ${TARGET} in 2021.`, `South is below ${TARGET} throughout.`]);
    expect(chartWith({ A: [5, 11], B: [5, 6], C: [5, 6], D: [11, 12] }).said()).toEqual([`The box office is above ${TARGET} for 3 of the 8 values.`]);
  });

  it('are only about the one series in its own summary', async () => {
    const { model, summarizer } = chartWith({ North: [5, 11], South: [5, 6] });
    const { text } = await summarizer.getSeriesSummary(model.series[0].key);
    expect(text).toContain(`North is above ${TARGET} in 2021.`);
    expect(text).not.toContain('South is below');
  });
});

describe('the caption and description', () => {
  it('both say it, with the value it has now', async () => {
    const { model, summarizer } = chartWith({ Sales: [5, 11, 5, 14] });
    const texts = async () => [(await summarizer.getConciseSummaryHighlighted()).text, (await summarizer.getChartSummaryHighlighted()).text];
    for (const text of await texts()) expect(text).toContain(`The box office is above ${TARGET} in 2021 and 2023.`);
    model.editAnnotationValue(model.allThresholdAnnotations[0].id, 12);
    for (const text of await texts()) expect(text).toContain('The box office is above the Target threshold of 12 billion dollars in 2023.');
  });

  it('say it after the trend, and before which values are projected', async () => {
    const model = modelFromInlineManifest(JSON.parse(readFileSync(
      resolve(__dirname, '../../../stories/thresholds/movie-tickets-target.json'), 'utf8')));
    const { text } = await summarizerFor(model, words, 'en', () => model.allThresholdAnnotations).getConciseSummaryHighlighted();
    expect(text).toBe('The box office sharply rises from 2022 to 2023, falls to 2024, and then rises to 2027. '
      + 'The box office is above the Target threshold of 32 billion dollars in 2023, and from 2025 to 2027. '
      + 'This chart estimates the value for 2026, and projects the value for 2027.');
  });
});

describe('the announcement at a point', () => {
  it('is on the side that matters only, side first', () => {
    const above = chartWith({ Sales: [5, 11, 10] });
    expect([0, 1, 2].map(above.saidAt)).toEqual([[], ['Above the Target threshold.'], []]);
    const below = chartWith({ Sales: [5, 11] }, { polarity: 'below-is-better' });
    expect([0, 1].map(below.saidAt)).toEqual([['Below the Target threshold.'], []]);
    expect(chartWith({ Sales: [11] }, { name: '' }).saidAt(0)).toEqual(['Above the threshold of 10 billion dollars.']);
  });
});

describe('a popup', () => {
  const said = (place: string, threshold: { text?: string; align: number }) =>
    words.message(`messages.threshold.${place}`, { threshold: thresholdInPopup(threshold, words) });

  it('names a threshold as the announcements do, or gives its value', () => {
    expect(said('above', { text: 'Target', align: 32 })).toBe('Above the Target threshold.');
    expect(said('below', { text: '', align: 26.23 })).toBe('Below the threshold of 26.23.');
    expect(said('on', { align: 32 })).toBe('On the threshold of 32.');
  });
});

describe('the thresholds that are described', () => {
  const described = (type: string, { series = 1, stacking = 'standard' } = {}) => {
    const thresholds = [{ axis: 'x' }, { axis: 'y' }] as ThresholdAnnotation[];
    const info = Object.create(PlaneChartInfo.prototype, {
      _type: { value: type }, _paraState: { value: {} }, config: { value: { stacking } }, model: { value: { multi: series > 1, allThresholdAnnotations: thresholds } },
    });
    return info._describedThresholds.map(({ axis }: ThresholdAnnotation) => axis);
  };

  it('are those across the values, where each value is drawn at its place', () => {
    for (const type of ['line', 'column', 'bar', 'scatter']) expect(described(type)).toEqual(['y']);
    expect(described('line', { series: 2 })).toEqual(['y']);
    expect(described('column', { series: 2, stacking: 'none' })).toEqual(['y']);
    for (const type of ['waterfall', 'histogram', 'heatmap']) expect(described(type)).toEqual([]);
    expect(described('column', { series: 2 })).toEqual([]);
  });
});
