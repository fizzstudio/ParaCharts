// WHAT CAPTIONS AND DESCRIPTIONS SAY ABOUT ESTIMATED AND PROJECTED VALUES
// (common/point_status.ts). They follow the same rule as the drawing: the
// trend is the trend, projections and all, and the reader's told which part is
// a projection. For example:
//
//   This column chart compares the coffee sales over time from 2022 to 2026,
//   projected to 2028. ... The total coffee sales rises throughout the chart.
//   The value for Harbor in 2026 is estimated. The values for 2027 and 2028 are
//   projected, and continue the rising trend.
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
} from '@fizz/chartsignal-internal';
import { pointStatus, type UncertainStatus } from '../common/point_status';
import type { Localization } from '../l10n/l10n';
import { continuedTrend, describedLine, withTrends } from './status_trends';

const STATUSES = ['estimated', 'projected'] as const;

// This many values in a row or more are a range: "from 2027 to 2030"
const RANGE = 3;
// More labels than this, or more series that differ, are only counted
const MOST_LISTED = 3;
// As ChartSignal rounds the values in its own sentences
const DIGITS = 3;
// ChartSignal's name for the sentence that says what a chart shows
const OVERALL = '$.datasets[0]';

export interface StatusPhrase {
  text: string;
  /** The ParaActions that highlight its points */
  action: string;
}

type StatusPoints = { series: Series; points: Datapoint[] };
type Direction = 'rising' | 'falling';

const labelOf = (point: Datapoint, model: Model, words: Localization) =>
  formatBox(point.facetBox(model.independentFacetKeys[0])!, 'value', words.language as LangTag);
const highlightOf = ({ series, points }: StatusPoints) =>
  `getSeries(${series.key}).getPoints(${points.map(point => point.datapointIndex).join(',')}).highlight()`;
const isOverTime = (model: Model) => model.getFacet(model.independentFacetKeys[0])?.datatype === 'date';

/**
 * What to say about each status that any of these series' values has,
 * estimates first
 * @param trend - Which way the trend goes that the projected values continue, if they do
 */
export function statusPhrases(model: Model, words: Localization, trend?: Direction, allSeries: readonly Series[] = model.series): StatusPhrase[] {
  return STATUSES.flatMap(status => {
    const found = allSeries
      .map(series => ({ series, points: series.datapoints.filter(point => pointStatus(point) === status) }))
      .filter(({ points }) => points.length);
    return found.length ? phrasesFor(status, found, allSeries, model, words, status === 'projected' ? trend : undefined) : [];
  });
}

function phrasesFor(
  status: UncertainStatus, found: StatusPoints[], allSeries: readonly Series[], model: Model, words: Localization, trend?: Direction,
): StatusPhrase[] {
  const total = (all: number[]) => all.reduce((sum, each) => sum + each, 0);
  const action = (all: StatusPoints[]) => all.map(highlightOf).join(' ');

  /**
   * One sentence about these points, which `each` series has, or only the one
   * that's named; undefined if there are too many to list
   */
  const sentence = (points: Datapoint[], each = 1, series?: string): string | undefined => {
    const labels = points.map(point => labelOf(point, model, words));
    const isInARow = points.every((point, i) => point.datapointIndex === points[0].datapointIndex + i);
    const isRange = isInARow && labels.length >= RANGE;
    if (!isRange && labels.length > MOST_LISTED) return undefined;
    const kind = isRange ? 'range' : 'summary';
    const key = `messages.status.${status}.${series ? `series_${kind}` : trend ? `${kind}_${trend}` : kind}`;
    const values = {
      ...series && { series },
      ...isRange ? { first: labels[0], last: labels.at(-1)! }
        : { labels: new Intl.ListFormat(words.language, { type: 'conjunction' }).format(labels) },
    };
    return isRange ? words.message(key, values) : words.countMessage(key, labels.length * each, values);
  };

  // The same points in every series: once for all of them
  const indices = ({ points }: StatusPoints) => points.map(point => point.datapointIndex).join();
  const isSame = found.length === allSeries.length && found.every(each => indices(each) === indices(found[0]));
  const nameOf = (series: Series) => series.getLabel();
  const texts = isSame ? [sentence(found[0].points, found.length)]
    : found.length > MOST_LISTED ? [undefined]
      // "The value for Harbor in 2026", if the labels are dates
      : found.map(({ series, points }) => sentence(points, 1, isOverTime(model) ? nameOf(series) : undefined));
  if (texts.includes(undefined)) {
    return [{
      text: words.message(`messages.status.${status}.some`, {
        some: total(found.map(({ points }) => points.length)),
        all: total(allSeries.map(series => series.datapoints.length)),
      }),
      action: action(found),
    }];
  }
  if (isSame) return [{ text: texts[0]!, action: action(found) }];
  return found.map((each, i) => ({
    text: isOverTime(model) ? texts[i]! : words.message('messages.status.in_series', { series: nameOf(each.series), sentence: texts[i]! }),
    action: action([each]),
  }));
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

/** Where the projected values start, if every series ends in them, there are others first, and the chart is over time */
function projectedStart(model: Model): number | undefined {
  const { series } = model;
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
    // Annotations may be of points it doesn't have
    { ...manifest, jim: { ...manifest.jim, datasets: [{ ...dataset, annotations: undefined }, ...others] } } as typeof manifest);
}

/** ChartSignal's sentence on what a chart shows, with how far it's projected: "from 2022 to 2026, projected to 2028." */
async function overallSentence(model: PlaneModel, start: number, words: Localization, lang: LangTag): Promise<HighlightedSummary> {
  const summarizer = extendedSummarizerFromModelAndLang(modelUntil(model, start), lang);
  const { text, html, highlights } = await summarizer.getRequestedSummaries([OVERALL]);
  const found = model.series.map(series => ({ series, points: series.datapoints.slice(start) }));
  const last = found[0].points.at(-1)!;
  const label = labelOf(last, model, words);
  const facetKey = model.dependentFacetKeys[0];
  const valueOf = () => {
    const { number, scale, roundingDirection } = numberToScaledNumberRounded(last.facetValueAsNumber(facetKey)!, DIGITS);
    // With its unit, in the description's language, as ChartSignal writes it
    const unit = model.getFacet(facetKey)?.units;
    return summarizer.templum.join([massNoun(number, DIGITS, scale, unit ? 'unit' : 'decimal', unit, roundingDirection, true)]);
  };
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

/** ChartSignal's summarizer for a chart, which also takes account of which values are estimated or projected */
export function summarizerFor(model: Model, words: Localization, lang: LangTag): ExtendedSummarizer {
  const plain = extendedSummarizerFromModelAndLang(model, lang);
  if (!model.isPlaneModel()) return withStatusesOnly(plain, model, words);
  const trending = withTrends(model);
  const summarizer = extendedSummarizerFromModelAndLang(trending, lang);
  const hasStatuses = model.series.some(({ datapoints }) => datapoints.some(point => pointStatus(point) !== 'observed'));
  const start = projectedStart(model);

  /** The trend that the projected values carry on, in the chart or one series */
  const trendOf = async (seriesKey?: string): Promise<Direction | undefined> => {
    const line = start === undefined ? undefined : describedLine(model, seriesKey);
    if (!line) return undefined;
    const analysis = await (seriesKey || !model.multi ? trending.getSeriesAnalysis(seriesKey ?? model.series[0].key) : trending.getSummedAnalysis());
    return analysis ? continuedTrend(line, analysis.sequences, start!) : undefined;
  };
  const ended = async (summary: HighlightedSummary, seriesKey?: string) => {
    const phrases = statusPhrases(model, words, await trendOf(seriesKey), seriesKey ? [model.atKey(seriesKey)!] : model.series);
    return withPhrases(withMarks(summary, model, words), phrases);
  };

  return Object.create(summarizer, {
    ...hasStatuses && {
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
