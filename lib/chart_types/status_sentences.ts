// WHICH VALUES ARE ESTIMATED OR PROJECTED (common/point_status.ts), said at
// the end of a chart's caption and description, which otherwise state them as
// fact: "The value for 2027 is projected."
//
// A PROTOTYPE FOR CHARTSIGNAL, which should say this itself. So it's kept in
// one place, and works as ChartSignal does: it takes a model and gives back
// phrases, each with the action that highlights the points it's about. When
// ChartSignal does it, delete this file, its use in BaseChartInfo, and
// messages.status.*.summary, range, and some, and messages.status.in_series.

import { formatBox, type Datapoint, type ExtendedSummarizer, type HighlightedSummary, type LangTag, type Model, type Series } from '@fizz/chartsignal-internal';
import { pointStatus, type UncertainStatus } from '../common/point_status';
import type { Localization } from '../l10n/l10n';

const STATUSES = ['estimated', 'projected'] as const;

// This many values in a row or more are a range: "from 2027 to 2030"
const RANGE = 3;
// More labels than this, or more series that differ, are only counted
const MOST_LISTED = 3;

export interface StatusPhrase {
  text: string;
  /** The ParaActions that highlight its points */
  action: string;
}

type StatusPoints = { series: Series; points: Datapoint[] };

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
  const labelsOf = (points: Datapoint[]) =>
    points.map(point => formatBox(point.facetBox(model.independentFacetKeys[0])!, 'value', words.language as LangTag));
  const total = (all: number[]) => all.reduce((sum, each) => sum + each, 0);
  const action = (all: StatusPoints[]) => all.map(({ series, points }) =>
    `getSeries(${series.key}).getPoints(${points.map(point => point.datapointIndex).join(',')}).highlight()`).join(' ');

  /** One sentence about these points, which `each` series has; undefined if there are too many to list */
  const sentence = (points: Datapoint[], each = 1): string | undefined => {
    const labels = labelsOf(points);
    const isInARow = points.every((point, i) => point.datapointIndex === points[0].datapointIndex + i);
    if (isInARow && labels.length >= RANGE) {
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

/**
 * A summarizer whose caption (the concise summary) and full description end
 * with which values are estimated or projected; the same one if none are.
 */
export function withStatusSentences(summarizer: ExtendedSummarizer, model: Model, words: Localization): ExtendedSummarizer {
  const phrases = statusPhrases(model, words);
  if (!phrases.length) return summarizer;
  return Object.create(summarizer, {
    getConciseSummaryHighlighted: { value: async () => withPhrases(await summarizer.getConciseSummaryHighlighted(), phrases) },
    getChartSummaryHighlighted: { value: async () => withPhrases(await summarizer.getChartSummaryHighlighted(), phrases) },
  });
}
