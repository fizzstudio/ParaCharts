// WHAT CAPTIONS AND DESCRIPTIONS SAY ABOUT ESTIMATED AND PROJECTED VALUES
// (common/point_status.ts). ChartSignal takes every value for an observed one,
// so a trend could run on into a projection, and a projection be called the
// peak. Instead, it's given only the observed values, and the others are stated
// after, each as what it is: "The projected value for 2027 is 1.7 degrees."
//
// If the chart has several series, that would be a lot to say, so the chart's
// caption and description say only which values are estimated or projected, and
// each series' own summary gives the values.
//
// A PROTOTYPE FOR CHARTSIGNAL, which should do this itself. So it's kept in
// one place, and works as ChartSignal does: it takes a model and gives back
// phrases, each with the action that highlights the points it's about. When
// ChartSignal does it, delete this file, its use in BaseChartInfo, and
// messages.status, except for each status's point and cell.

import {
  extendedSummarizerFromModelAndLang, formatBox, massNoun, numberToScaledNumberRounded, planeModelFromExternalData,
  type AllSeriesData, type Datapoint, type ExtendedSummarizer, type HighlightedSummary, type LangTag, type Model, type Series,
} from '@fizz/chartsignal-internal';
import { pointStatus, type UncertainStatus } from '../common/point_status';
import type { Localization } from '../l10n/l10n';

const STATUSES = ['estimated', 'projected'] as const;

// This many values in a row or more are a range: "from 2027 to 2030"
const RANGE = 3;
// More labels than this, or more series that differ, are only counted
const MOST_LISTED = 3;
// Fewer observed values than this have no trend
const LEAST_OBSERVED = 2;
// As ChartSignal rounds the values in its own sentences
const DIGITS = 3;

export interface StatusPhrase {
  text: string;
  /** The ParaActions that highlight its points */
  action: string;
}

type StatusPoints = { series: Series; points: Datapoint[] };

const labelOf = (point: Datapoint, model: Model, words: Localization) =>
  formatBox(point.facetBox(model.independentFacetKeys[0])!, 'value', words.language as LangTag);
const highlightOf = (series: Series, points: Datapoint[]) =>
  `getSeries(${series.key}).getPoints(${points.map(point => point.datapointIndex).join(',')}).highlight()`;
const isInARow = (indices: readonly number[]) => indices.every((index, i) => index === indices[0] + i);

/** What to say about each status that any of the chart's values has, estimates first */
export function statusPhrases(model: Model, words: Localization): StatusPhrase[] {
  return STATUSES.flatMap(status => {
    const found = model.series
      .map(series => ({ series, points: series.datapoints.filter(point => pointStatus(point) === status) }))
      .filter(({ points }) => points.length);
    return found.length ? phrasesFor(status, found, model, words) : [];
  });
}

function phrasesFor(status: UncertainStatus, found: StatusPoints[], model: Model, words: Localization): StatusPhrase[] {
  const labelsOf = (points: Datapoint[]) => points.map(point => labelOf(point, model, words));
  const total = (all: number[]) => all.reduce((sum, each) => sum + each, 0);
  const action = (all: StatusPoints[]) => all.map(({ series, points }) => highlightOf(series, points)).join(' ');

  /** One sentence about these points, which `each` series has; undefined if there are too many to list */
  const sentence = (points: Datapoint[], each = 1): string | undefined => {
    const labels = labelsOf(points);
    if (isInARow(points.map(point => point.datapointIndex)) && labels.length >= RANGE) {
      return words.message(`messages.status.${status}.range`, { first: labels[0], last: labels.at(-1)! });
    }
    if (labels.length > MOST_LISTED) return undefined;
    return words.countMessage(`messages.status.${status}.summary`, labels.length * each,
      { labels: new Intl.ListFormat(words.language, { type: 'conjunction' }).format(labels) });
  };

  // The same points in every series: once for all of them
  const indices = ({ points }: StatusPoints) => points.map(point => point.datapointIndex).join();
  const isSame = found.length === model.series.length && found.every(each => indices(each) === indices(found[0]));
  const texts = isSame ? [sentence(found[0].points, found.length)]
    : found.length > MOST_LISTED ? [undefined]
      : found.map(({ points }) => sentence(points));
  if (texts.includes(undefined)) {
    return [{
      text: words.message(`messages.status.${status}.some`, {
        some: total(found.map(({ points }) => points.length)),
        all: total(model.series.map(series => series.datapoints.length)),
      }),
      action: action(found),
    }];
  }
  if (isSame) return [{ text: texts[0]!, action: action(found) }];
  return found.map((each, i) => ({
    text: words.message('messages.status.in_series', { series: each.series.getLabel(), sentence: texts[i]! }),
    action: action([each]),
  }));
}

const escaped = (text: string) =>
  text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

/** A summary with phrases at its end, in ChartSignal's form */
export function withPhrases(summary: HighlightedSummary, phrases: readonly StatusPhrase[]): HighlightedSummary {
  let { text, html } = summary;
  const highlights = [...summary.highlights ?? []];
  let code = Math.max(-1, ...highlights.map(({ phrasecode }) => Number(phrasecode) || 0));
  for (const phrase of phrases) {
    const spaced = text ? ` ${phrase.text}` : phrase.text;
    const phrasecode = `${++code}`;
    highlights.push({ start: text.length, end: text.length + spaced.length, phrasecode, action: phrase.action });
    // Labels and series' names are data, so they mustn't be read as HTML
    html += `<span data-action="${escaped(phrase.action)}" data-phrasecode="${phrasecode}">${escaped(spaced)}</span>`;
    text += spaced;
  }
  return { text, html, highlights };
}

/** What each estimated or projected value in a series is, estimates first */
export function valuePhrases(series: Series, model: Model, words: Localization, templum: ExtendedSummarizer['templum']): StatusPhrase[] {
  const facetKey = model.dependentFacetKeys[0];
  // With its unit, in the description's language, as ChartSignal writes it
  const valueOf = (point: Datapoint) => {
    const { number, scale, roundingDirection } = numberToScaledNumberRounded(point.facetValueAsNumber(facetKey)!, DIGITS);
    const unit = model.getFacet(facetKey)?.units;
    return templum.join([massNoun(number, DIGITS, scale, unit ? 'unit' : 'decimal', unit, roundingDirection)]);
  };
  const label = (point: Datapoint) => labelOf(point, model, words);
  return STATUSES.flatMap((status): StatusPhrase[] => {
    const points = series.datapoints.filter(point => pointStatus(point) === status);
    if (points.length >= RANGE && isInARow(points.map(point => point.datapointIndex))) {
      const [first, last] = [points[0], points.at(-1)!];
      return [{
        text: words.message(`messages.status.${status}.value_range`,
          { first: label(first), first_value: valueOf(first), last: label(last), last_value: valueOf(last) }),
        action: highlightOf(series, points),
      }];
    }
    if (points.length > MOST_LISTED) {
      return [{
        text: words.message(`messages.status.${status}.some`, { some: points.length, all: series.datapoints.length }),
        action: highlightOf(series, points),
      }];
    }
    return points.map(point => ({
      text: words.message(`messages.status.${status}.value`, { label: label(point), value: valueOf(point) }),
      action: highlightOf(series, [point]),
    }));
  });
}

/** Where the observed values are that every one of these series has */
function observedIndices(allSeries: readonly Series[]): number[] {
  const [first, ...rest] = allSeries.map(series =>
    series.datapoints.filter(point => pointStatus(point) === 'observed').map(point => point.datapointIndex));
  return first.filter(index => rest.every(indices => indices.includes(index)));
}

/** A model of only these points, of only these series */
function modelOfOnly(model: Model, allSeries: readonly Series[], indices: readonly number[]): Model {
  const { manifest } = model;
  const keys = allSeries.map(series => series.originalKey);
  const [dataset, ...others] = manifest.jim.datasets;
  return planeModelFromExternalData(
    Object.fromEntries(allSeries.map(series => [series.originalKey, indices.map(index => series.rawData[index])])) as AllSeriesData,
    // Annotations may be of points it doesn't have
    { ...manifest, jim: { ...manifest.jim, datasets: [
      { ...dataset, annotations: undefined, series: dataset.series.filter(({ key }) => keys.includes(key)) }, ...others] } } as typeof manifest);
}

/**
 * A summary of only the points at `indices`, with the places its actions
 * highlight changed to where they are in the whole chart
 */
export function withPlaces(summary: HighlightedSummary, indices: readonly number[]): HighlightedSummary {
  const moved = (action: string) => action
    .replace(/getPoints\(([\d, ]+)\)/g, (_, places: string) => `getPoints(${places.split(',').map(place => indices[Number(place)]).join(', ')})`)
    // A sequence ends before its second number
    .replace(/getSequence\((\d+), *(\d+)\)/g, (_, start, end) => `getSequence(${indices[Number(start)]}, ${indices[Number(end) - 1] + 1})`);
  return {
    text: summary.text,
    html: summary.html.replace(/data-action="[^"]*"/g, moved),
    highlights: summary.highlights?.map(highlight => highlight.action ? { ...highlight, action: moved(highlight.action) } : highlight),
  };
}

/**
 * A summarizer that describes only the observed values, and then says which
 * others are estimated or projected; the same one if none are.
 */
export function withStatusSentences(summarizer: ExtendedSummarizer, model: Model, words: Localization): ExtendedSummarizer {
  const phrases = statusPhrases(model, words);
  if (!phrases.length) return summarizer;

  type Method = (of: ExtendedSummarizer) => Promise<HighlightedSummary>;
  const summarizers = new Map<string, ExtendedSummarizer>();
  /** Describe these series' observed values, and then say `after` */
  const describe = async (allSeries: readonly Series[], method: Method, after: StatusPhrase[]) => {
    const indices = observedIndices(allSeries);
    if (indices.length < LEAST_OBSERVED || !model.isPlaneModel()) return undefined;
    const name = [...allSeries.map(({ key }) => key), ...indices].join();
    if (!summarizers.has(name)) {
      summarizers.set(name, extendedSummarizerFromModelAndLang(modelOfOnly(model, allSeries, indices), words.language as LangTag));
    }
    const summary = await method(summarizers.get(name)!);
    // A trend through all of them is said to be "throughout the chart"
    const isThroughout = summary.highlights?.some(({ action }) => action?.includes(`getSequence(0, ${indices.length})`));
    const label = (index: number) => labelOf(allSeries[0].datapoints[index], model, words);
    const scope = !isThroughout && allSeries.length === 1 ? [] : [{
      text: isInARow(indices)
        ? words.message('messages.status.scope', { first: label(indices[0]), last: label(indices.at(-1)!) })
        : words.message('messages.status.scope_gaps'),
      action: allSeries.map(series => highlightOf(series, indices.map(index => series.datapoints[index]))).join(' '),
    }];
    return withPhrases(withPlaces(summary, indices), [...scope, ...after]);
  };

  const ofChart = async (method: Method) =>
    await describe(model.series, method, model.multi ? phrases : valuePhrases(model.series[0], model, words, summarizer.templum))
      ?? withPhrases(await method(summarizer), phrases);
  const ofSeries = async (key: string) => {
    const series = model.atKey(key);
    const values = series ? valuePhrases(series, model, words, summarizer.templum) : [];
    const method: Method = of => of.getSeriesSummary(key);
    if (!series || !values.length) return method(summarizer);
    // With the other series, if it can be, since it's described as one of them
    const isLikeAll = String(observedIndices([series])) === String(observedIndices(model.series));
    return await describe(isLikeAll ? model.series : [series], method, values)
      ?? withPhrases(await method(summarizer), values);
  };
  return Object.create(summarizer, {
    getConciseSummaryHighlighted: { value: () => ofChart(of => of.getConciseSummaryHighlighted()) },
    getChartSummaryHighlighted: { value: () => ofChart(of => of.getChartSummaryHighlighted()) },
    getSeriesSummary: { value: ofSeries },
  });
}
