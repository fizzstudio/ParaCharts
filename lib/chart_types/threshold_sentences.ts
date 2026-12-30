// WHAT DESCRIPTIONS AND ANNOUNCEMENTS SAY ABOUT THRESHOLDS: which values are on
// the side that matters. For example, in the caption and the description:
//
//   The box office is above the Target threshold of 32 billion dollars in 2023,
//   and from 2025 to 2027.
//
// and when the reader comes to one of those points: "Above the Target threshold."
//
// - WHERE THE VALUES ARE, not where they cross it. The data doesn't say when a
//   value crossed, only that one is below and the next above, and bars don't
//   cross anything.
// - WHICH SIDE is the threshold's `polarity`: above, if above is better or the
//   author didn't say, or below, if below is better. A point on the other side
//   isn't announced.
// - "THE TARGET THRESHOLD", not "the target": a name isn't always a word that
//   can stand alone in a sentence ("the POR of 32 billion dollars").
// - A value exactly on the threshold is on neither side.
//
// Only for a threshold across the values. One across the other axis, such as a
// year, doesn't have the values on a side, so it's not described yet.
//
// Like status_sentences.ts, a prototype for ChartSignal, which should do this
// itself.

import type { Datapoint, Model, Series, ThresholdAnnotation } from '@fizz/chartsignal-internal';
import { betterSide } from '../common/threshold_side';
import type { Localization } from '../l10n/l10n';
import { highlightOf, isOverTime, labelOf, MOST_LISTED, RANGE, type StatusPhrase } from './status_sentences';

type Side = 'above' | 'below';
/** A threshold's value in words, with its unit */
export type ValueText = (value: number) => string;

const sideOf = ({ polarity }: ThresholdAnnotation): Side => betterSide(polarity);
const otherSide = (side: Side): Side => side === 'above' ? 'below' : 'above';

const isOn = (side: Side, point: Datapoint, { value }: ThresholdAnnotation, model: Model) => {
  const at = point.facetValueAsNumber(model.dependentFacetKeys[0]);
  return typeof at === 'number' && (side === 'above' ? at > value : at < value);
};

/** Which points, as the end of a sentence: "in 2023, and from 2025 to 2027". None if there are too many to list. */
function placesOf(points: Datapoint[], model: Model, words: Localization): string | undefined {
  const base = 'messages.threshold_sides.places';
  const listOf = (items: string[]) => new Intl.ListFormat(words.language, { type: 'conjunction' }).format(items);
  const labelsOf = (some: Datapoint[]) => some.map(point => labelOf(point, model, words));
  // Categories have no order that a range could go by
  if (!isOverTime(model)) {
    return points.length > MOST_LISTED ? undefined : words.message(`${base}.categories`, { labels: listOf(labelsOf(points)) });
  }
  const runs: Datapoint[][] = [];
  for (const point of points) {
    const run = runs.at(-1);
    if (run && run.at(-1)!.datapointIndex === point.datapointIndex - 1) run.push(point);
    else runs.push([point]);
  }
  // Points that aren't in a range go together, until the next range: "in 2020 and 2022"
  const parts: { points: Datapoint[]; isRange: boolean }[] = [];
  for (const run of runs) {
    const isRange = run.length >= RANGE;
    const part = parts.at(-1);
    if (part && !isRange && !part.isRange) part.points.push(...run);
    else parts.push({ points: [...run], isRange });
  }
  const listed = parts.reduce((count, part) => count + (part.isRange ? 1 : part.points.length), 0);
  if (listed > MOST_LISTED) return undefined;
  const places = parts.map(part => {
    const labels = labelsOf(part.points);
    return part.isRange ? words.message(`${base}.range`, { first: labels[0], last: labels.at(-1)! })
      : words.message(`${base}.labels`, { labels: listOf(labels) });
  });
  // A list of two has no comma, but these can have "and" in them
  return places.length === 2 ? words.message(`${base}.two`, { first: places[0], last: places[1] }) : listOf(places);
}

/** What to say about each threshold, in the chart or in these series */
export function thresholdPhrases(
  thresholds: readonly ThresholdAnnotation[], model: Model, words: Localization, valueText: ValueText,
  allSeries: readonly Series[] = model.series,
): StatusPhrase[] {
  return thresholds.flatMap(threshold => {
    const base = 'messages.threshold_sides';
    const name = threshold.text?.trim();
    const value = valueText(threshold.value);
    const text = name ? words.message(`${base}.named`, { name, value }) : words.message(`${base}.unnamed`, { value });
    const side = sideOf(threshold);

    const say = (subject: string, series: readonly Series[]): StatusPhrase | undefined => {
      const all = series.flatMap(({ datapoints }) => [...datapoints]);
      if (!all.length) return undefined;
      const on = (which: Side) => series.map(each =>
        ({ series: each, points: each.datapoints.filter(point => isOn(which, point, threshold, model)) }))
        .filter(({ points }) => points.length);
      const count = (found: ReturnType<typeof on>) => found.reduce((sum, { points }) => sum + points.length, 0);
      const found = on(side);
      const some = count(found);
      const sentence = (kind: string, values = {}) => words.message(`${base}.${kind}`, { subject, threshold: text, ...values });
      const action = found.map(highlightOf).join(' ');
      if (some === all.length) return { text: sentence(`${side}.all`), action };
      if (!some) {
        const others = on(otherSide(side));
        // Some may be exactly on it
        return { text: sentence(count(others) === all.length ? `${otherSide(side)}.all` : `${side}.none`), action: others.map(highlightOf).join(' ') };
      }
      const places = series.length === 1 ? placesOf(found[0].points, model, words) : undefined;
      return { text: places ? sentence(`${side}.places`, { places }) : sentence(`${side}.count`, { some, all: all.length }), action };
    };

    // Several series are each compared with it, if there aren't too many
    const isEach = allSeries.length > 1 && allSeries.length <= MOST_LISTED;
    const { baseQuantity } = model.getChartTopic();
    const quantity = typeof baseQuantity === 'string' ? baseQuantity : model.series[0].getLabel();
    const phrases = isEach || (model.multi && allSeries.length === 1)
      ? allSeries.map(series => say(series.getLabel(), [series]))
      : [say(words.message(`${base}.quantity`, { quantity }), allSeries)];
    return phrases.filter(phrase => phrase !== undefined);
  });
}

/** What a popup calls a threshold: "the Target threshold", or "the threshold of 32" if it has no name */
export function thresholdInPopup({ text, align }: { text?: string; align: number }, words: Localization): string {
  const name = text?.trim();
  // The value is a string, so that it isn't rounded
  return name ? words.message('messages.threshold.named', { name }) : words.message('messages.threshold.unnamed', { value: String(align) });
}

/** What to say about each threshold at a point: only one that it's on the side of that matters */
export function thresholdsAt(
  point: Datapoint, thresholds: readonly ThresholdAnnotation[], model: Model, words: Localization, valueText: ValueText,
): string[] {
  return thresholds.filter(threshold => isOn(sideOf(threshold), point, threshold, model)).map(threshold => {
    const base = `messages.threshold_sides.${sideOf(threshold)}.point`;
    const name = threshold.text?.trim();
    // The side comes first, so that a reader who's heard enough can move on
    return name ? words.message(`${base}_named`, { name }) : words.message(`${base}_unnamed`, { value: valueText(threshold.value) });
  });
}
