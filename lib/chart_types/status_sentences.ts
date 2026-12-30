// WHAT CAPTIONS AND DESCRIPTIONS SAY ABOUT ESTIMATED AND PROJECTED VALUES
// (common/point_status.ts). They follow the same rule as the drawing: the
// trend is the trend, projections and all, and the reader's told which part is
// a projection. For example:
//
//   This column chart compares the coffee sales over time from 2022 to 2026,
//   projected to 2028. ... The total coffee sales rises throughout the chart.
//   This chart estimates values for Harbor in 2026, and for Station in 2025 and
//   2026. The projected values for 2027 and 2028 continue the rising trend.
//
// The status comes first, so that the reader knows why those values are listed.
//
// A PROTOTYPE FOR CHARTSIGNAL, which should do this itself. So it's kept in one
// place, with status_trends.ts, and works as ChartSignal does: it takes a model
// and gives back phrases, each with the action that highlights the points it's
// about. When ChartSignal does it, delete both files, their use in
// BaseChartInfo, and messages.status, except for each status's point and cell.
//
// Don't say "observed" to readers: it's a word for people who work with data.

import {
  extendedSummarizerFromModelAndLang, formatBox, massNoun, numberToScaledNumberRounded, planeModelFromExternalData,
  type AllSeriesData, type Datapoint, type ExtendedSummarizer, type HighlightedSummary, type LangTag, type Model, type PlaneModel, type Series,
  type ThresholdAnnotation,
} from '@fizz/chartsignal-internal';
import { pointStatus, type UncertainStatus } from '../common/point_status';
import type { Localization } from '../l10n/l10n';
import { continuedTrend, describedLine, withTrends } from './status_trends';
import { thresholdPhrases } from './threshold_sentences';

const STATUSES = ['estimated', 'projected'] as const;

// This many values in a row or more are a range: "from 2027 to 2030"
export const RANGE = 3;
// More labels than this, or more series that differ, are only counted
export const MOST_LISTED = 3;
// As ChartSignal rounds the values in its own sentences
const DIGITS = 3;
// A threshold's value isn't rounded: it's what the author, or the reader, set
const ALL_DIGITS = 15;
// ChartSignal's name for the sentence that says what a chart shows
const OVERALL = '$.datasets[0]';

export interface StatusPhrase {
  text: string;
  /** The ParaActions that highlight its points */
  action: string;
}

type StatusPoints = { series: Series; points: Datapoint[] };
type Direction = 'rising' | 'falling';

export const labelOf = (point: Datapoint, model: Model, words: Localization) =>
  formatBox(point.facetBox(model.independentFacetKeys[0])!, 'value', words.language as LangTag);
export const highlightOf = ({ series, points }: StatusPoints) =>
  `getSeries(${series.key}).getPoints(${points.map(point => point.datapointIndex).join(',')}).highlight()`;
export const isOverTime = (model: Model) => model.getFacet(model.independentFacetKeys[0])?.datatype === 'date';

/**
 * What to say about each status that any of these series' values has,
 * estimates first
 * @param trend - Which way the trend goes that the projected values continue, if they do
 */
export function statusPhrases(model: Model, words: Localization, trend?: Direction, allSeries: readonly Series[] = model.series): StatusPhrase[] {
  const [estimated, projected] = STATUSES.map(status => {
    const found = allSeries
      .map(series => ({ series, points: series.datapoints.filter(point => pointStatus(point) === status) }))
      .filter(({ points }) => points.length);
    return found.length ? valuesOf(found, allSeries, model, words, status === 'projected' ? trend : undefined) : undefined;
  });
  if (estimated && projected && !projected.continues) {
    return [{
      text: words.message('messages.status.both', { estimated: estimated.values, projected: projected.values }),
      action: `${estimated.action} ${projected.action}`,
    }];
  }
  const sentence = (status: UncertainStatus, { values, continues, action }: StatusValues): StatusPhrase =>
    ({ text: continues ?? words.message(`messages.status.${status}.sentence`, { values }), action });
  return [
    ...estimated ? [sentence('estimated', estimated)] : [],
    ...projected ? [sentence('projected', projected)] : [],
  ];
}

interface StatusValues {
  /** Which values they are, as part of a sentence: "the values for 2027 and 2028" */
  values: string;
  /** A sentence that says they continue the trend, if they do */
  continues?: string;
  action: string;
}

function valuesOf(
  found: StatusPoints[], allSeries: readonly Series[], model: Model, words: Localization, trend?: Direction,
): StatusValues {
  const total = (all: number[]) => all.reduce((sum, each) => sum + each, 0);
  const base = 'messages.status.values';
  const listOf = (items: string[]) => new Intl.ListFormat(words.language, { type: 'conjunction' }).format(items);
  const action = found.map(highlightOf).join(' ');

  /** The labels of these points, listed or as a range; undefined if there are too many to list */
  const labelsOf = (points: Datapoint[]): { labels: string } | { first: string; last: string } | undefined => {
    const labels = points.map(point => labelOf(point, model, words));
    const isInARow = points.every((point, i) => point.datapointIndex === points[0].datapointIndex + i);
    if (isInARow && labels.length >= RANGE) return { first: labels[0], last: labels.at(-1)! };
    return labels.length > MOST_LISTED ? undefined : { labels: listOf(labels) };
  };

  // The same points in every series: once for all of them
  const indices = ({ points }: StatusPoints) => points.map(point => point.datapointIndex).join();
  const isSame = found.length === allSeries.length && found.every(each => indices(each) === indices(found[0]));
  if (isSame) {
    const labels = labelsOf(found[0].points);
    if (labels) {
      const count = total(found.map(({ points }) => points.length));
      const say = (from: string, ending = '') => 'first' in labels ? words.message(`${from}.range${ending}`, labels)
        : words.countMessage(`${from}.summary${ending}`, count, labels);
      return { values: say(base), ...trend && { continues: say('messages.status.projected', `_${trend}`) }, action };
    }
  } else if (found.length <= MOST_LISTED) {
    // "for Harbor in 2026", if the labels are dates
    const places = found.map(({ series, points }) => {
      const labels = labelsOf(points);
      const kind = labels && 'first' in labels ? 'in_series_range' : isOverTime(model) ? 'in_series' : 'in_series_categories';
      return labels && words.message(`${base}.${kind}`, { series: series.getLabel(), ...labels });
    }).filter(place => place !== undefined);
    if (places.length === found.length) {
      const values = places.length === 1
        ? words.countMessage(`${base}.one_series`, found[0].points.length, { place: places[0] })
        : words.message(`${base}.several_series`, {
          // A list of two has no comma, but these can have "and" in them
          places: places.length === 2 ? words.message(`${base}.two_series`, { first: places[0], last: places[1] }) : listOf(places),
        });
      return { values, action };
    }
  }
  const values = words.message(`${base}.some`, {
    some: total(found.map(({ points }) => points.length)),
    all: total(allSeries.map(series => series.datapoints.length)),
  });
  return { values, action };
}

const escaped = (text: string) =>
  text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

const nextCode = ({ highlights }: HighlightedSummary) =>
  Math.max(-1, ...(highlights ?? []).map(({ phrasecode }) => Number(phrasecode) || 0)) + 1;

/** A summary with phrases at its end, in ChartSignal's form */
export function withPhrases(summary: HighlightedSummary, phrases: readonly StatusPhrase[], space = ' '): HighlightedSummary {
  let { text, html } = summary;
  const highlights = [...summary.highlights ?? []];
  let code = nextCode(summary);
  for (const phrase of phrases) {
    const spaced = text ? `${space}${phrase.text}` : phrase.text;
    const phrasecode = `${code++}`;
    highlights.push({ start: text.length, end: text.length + spaced.length, phrasecode, action: phrase.action });
    // Labels and series' names are data, so they mustn't be read as HTML
    html += `<span data-action="${escaped(phrase.action)}" data-phrasecode="${phrasecode}">${escaped(spaced)}</span>`;
    text += spaced;
  }
  return { text, html, highlights };
}

/** A summary whose first sentence, `from`, is replaced by `to`; unchanged if it doesn't start that way */
export function withStart(summary: HighlightedSummary, from: HighlightedSummary, to: HighlightedSummary): HighlightedSummary {
  const rest = (summary.highlights ?? []).filter(({ start }) => start >= from.text.length);
  // Where the next sentence's first phrase is. The space before it is in the phrase before.
  const at = rest[0]?.start;
  const htmlAt = rest[0] && summary.html.indexOf(`data-phrasecode="${rest[0].phrasecode}"`);
  if (!from.text || !summary.text.startsWith(from.text) || at === undefined || htmlAt < 0) return summary;
  const moved = to.text.length + 1 - at;
  // So that no two phrases have the same code
  const code = nextCode(to);
  return {
    text: `${to.text} ${summary.text.slice(at)}`,
    html: `${to.html} ${summary.html.slice(summary.html.lastIndexOf('<span', htmlAt))
      .replace(/data-phrasecode="(\d+)"/g, (_, old) => `data-phrasecode="${Number(old) + code}"`)}`,
    highlights: [...to.highlights ?? [], ...rest.map(highlight => ({
      ...highlight,
      start: highlight.start + moved,
      end: highlight.end + moved,
      phrasecode: `${Number(highlight.phrasecode) + code}`,
    }))],
  };
}

// The end of a phrase, before its punctuation
const PHRASE_END = /[.,;:\s]*$/;

/** A summary that says so after any single value that's estimated or projected: "peaks at 1.7 degrees in 2027 (projected)" */
export function withMarks(summary: HighlightedSummary, model: Model, words: Localization): HighlightedSummary {
  let { text, html } = summary;
  const highlights = (summary.highlights ?? []).map(highlight => ({ ...highlight }));
  highlights.forEach((highlight, i) => {
    const [, key, index] = highlight.action?.match(/getSeries\(([^)]*)\)\.getPoints\((\d+)\)/) ?? [];
    const point = key === undefined ? undefined : model.atKey(key)?.datapoints[Number(index)];
    const status = point && pointStatus(point);
    const opening = html.indexOf(`data-phrasecode="${highlight.phrasecode}"`);
    if (!status || status === 'observed' || opening < 0) return;
    const mark = words.message(`messages.status.${status}.mark`);
    const insert = (into: string, from: number, to: number) => {
      const at = from + into.slice(from, to).search(PHRASE_END);
      return into.slice(0, at) + mark + into.slice(at);
    };
    text = insert(text, highlight.start, highlight.end);
    html = insert(html, html.indexOf('>', opening) + 1, html.indexOf('</span>', opening));
    highlight.end += mark.length;
    for (const later of highlights.slice(i + 1)) {
      later.start += mark.length;
      later.end += mark.length;
    }
  });
  return { text, html, highlights };
}

/** Where these series' projected values start, if each ends in them, there are others first, and the chart is over time */
function projectedStart(model: Model, series: readonly Series[] = model.series): number | undefined {
  const isProjected = (index: number) => series.some(({ datapoints }) => datapoints[index] && pointStatus(datapoints[index]) === 'projected');
  const { length } = series[0];
  if (!isOverTime(model) || series.some(each => each.length !== length || pointStatus(each.datapoints[length - 1]) !== 'projected')) return undefined;
  let start = length;
  while (start > 0 && isProjected(start - 1)) start--;
  return start >= 2 ? start : undefined;
}

/** A model of only the points before `end` */
function modelUntil(model: PlaneModel, end: number): PlaneModel {
  const { manifest } = model;
  const [dataset, ...others] = manifest.jim.datasets;
  return planeModelFromExternalData(
    Object.fromEntries(model.series.map(({ originalKey, rawData }) => [originalKey, rawData.slice(0, end)])) as AllSeriesData,
    // WITHOUT THE CHART'S ANNOTATIONS. They may be of points it doesn't have,
    // and making a model gives each one in its manifest a new `id`, from its
    // value now. They're the same objects as the chart's own model has, which
    // finds them by the `id` they had at first. So once a threshold had been
    // dragged, writing a description changed its `id`, and the chart couldn't
    // save, or show, any move after that.
    { ...manifest, jim: { ...manifest.jim, annotations: undefined, datasets: [dataset, ...others] } } as typeof manifest);
}

/** How to write a number with this unit, by ChartSignal's rules: percentages are in the data as fractions, and currencies as codes */
function numberStyle(unit: string | undefined): 'decimal' | 'percent' | 'currency' | 'unit' {
  if (!unit || unit === 'number') return 'decimal';
  if (unit === 'percent') return 'percent';
  return Intl.supportedValuesOf('currency').includes(unit) ? 'currency' : 'unit';
}

/** A value in words, with its unit, in the description's language, as ChartSignal writes it */
export function valueText(value: number, model: Model, summarizer: ExtendedSummarizer, digits = ALL_DIGITS): string {
  const { number, scale, roundingDirection } = numberToScaledNumberRounded(value, digits);
  const unit = model.getFacet(model.dependentFacetKeys[0])?.units;
  return summarizer.templum.join([massNoun(number, digits, scale, numberStyle(unit), unit === 'number' ? undefined : unit, roundingDirection, true)]);
}

/** ChartSignal's sentence on what a chart shows, with how far it's projected: "from 2022 to 2026, projected to 2028." */
async function overallSentence(model: PlaneModel, start: number, words: Localization, lang: LangTag): Promise<HighlightedSummary> {
  const summarizer = extendedSummarizerFromModelAndLang(modelUntil(model, start), lang);
  const { text, html, highlights } = await summarizer.getRequestedSummaries([OVERALL]);
  // The series' projections can start at different points
  const found = model.series.map(series =>
    ({ series, points: series.datapoints.slice(start).filter(point => pointStatus(point) === 'projected') }));
  const last = found[0].points.at(-1)!;
  const label = labelOf(last, model, words);
  const facetKey = model.dependentFacetKeys[0];
  const valueOf = () => valueText(last.facetValueAsNumber(facetKey)!, model, summarizer, DIGITS);
  const unended = text.replace(/\.$/, '');
  return withPhrases({
    text: unended,
    html: html.replace(/\.(<\/span>)?$/, '$1'),
    highlights: highlights?.map(highlight => ({ ...highlight, end: Math.min(highlight.end, unended.length) })),
  }, [{
    text: model.multi ? words.message('messages.status.projected_to', { last: label })
      : words.message('messages.status.projected_to_value', { last: label, value: valueOf() }),
    action: found.map(highlightOf).join(' '),
  }], '');
}

/**
 * ChartSignal's summarizer for a chart, which also takes account of which
 * values are estimated or projected, and says how they compare with its
 * thresholds (threshold_sentences.ts)
 * @param getThresholds - The thresholds to describe. Asked each time, since the reader can move them.
 */
export function summarizerFor(
  model: Model, words: Localization, lang: LangTag, getThresholds: () => readonly ThresholdAnnotation[] = () => [],
): ExtendedSummarizer {
  const plain = extendedSummarizerFromModelAndLang(model, lang);
  if (!model.isPlaneModel()) return withStatusesOnly(plain, model, words);
  const trending = withTrends(model);
  const summarizer = extendedSummarizerFromModelAndLang(trending, lang);
  const hasStatuses = model.series.some(({ datapoints }) => datapoints.some(point => pointStatus(point) !== 'observed'));
  const start = projectedStart(model);

  /** The trend that the projected values carry on, in the chart or one series */
  const trendOf = async (seriesKey?: string): Promise<Direction | undefined> => {
    // One series goes by where its own projections start. By the chart's, which
    // can be earlier, a fall after a long rise was said to continue the rise.
    const described = seriesKey ? [model.atKey(seriesKey)!] : model.series;
    const start = projectedStart(model, described);
    // A sentence about them all can't say it if there are others before that
    const isOneRun = !described.some(({ datapoints }) => datapoints.slice(0, start).some(point => pointStatus(point) === 'projected'));
    const line = start === undefined || !isOneRun ? undefined : describedLine(model, seriesKey);
    if (!line) return undefined;
    const analysis = await (seriesKey || !model.multi ? trending.getSeriesAnalysis(seriesKey ?? model.series[0].key) : trending.getSummedAnalysis());
    return analysis ? continuedTrend(line, analysis.sequences, start!) : undefined;
  };
  const ended = async (summary: HighlightedSummary, seriesKey?: string) => {
    const series = seriesKey ? [model.atKey(seriesKey)!] : model.series;
    // The trend, then the thresholds, then which of the values are projections
    return withPhrases(withMarks(summary, model, words), [
      ...thresholdPhrases(getThresholds(), model, words, value => valueText(value, model, summarizer), series),
      ...statusPhrases(model, words, await trendOf(seriesKey), series),
    ]);
  };

  return Object.create(summarizer, {
    ...(hasStatuses || getThresholds().length) && {
      getConciseSummaryHighlighted: { value: async () => ended(await summarizer.getConciseSummaryHighlighted()) },
      getChartSummaryHighlighted: { value: async () => {
        const summary = await ended(await summarizer.getChartSummaryHighlighted());
        if (start === undefined) return summary;
        // As it is in the summary, to find it there
        const overall = withMarks(await summarizer.getRequestedSummaries([OVERALL]), model, words);
        return withStart(summary, overall, await overallSentence(model, start, words, lang));
      } },
      getSeriesSummary: { value: async (key: string) => {
        const summary = await summarizer.getSeriesSummary(key);
        return model.atKey(key) ? ended(summary, key) : summary;
      } },
    },
    // Moving through a line chart uses the chart's own trends (seriesAnalyses in parastate.ts)
    getSequenceSummary: { value: plain.getSequenceSummary.bind(plain) },
  });
}

/** For charts without axes, which have no trends */
function withStatusesOnly(summarizer: ExtendedSummarizer, model: Model, words: Localization): ExtendedSummarizer {
  const phrases = statusPhrases(model, words);
  if (!phrases.length) return summarizer;
  return Object.create(summarizer, {
    getConciseSummaryHighlighted: { value: async () => withPhrases(await summarizer.getConciseSummaryHighlighted(), phrases) },
    getChartSummaryHighlighted: { value: async () => withPhrases(await summarizer.getChartSummaryHighlighted(), phrases) },
  });
}
