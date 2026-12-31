// WHAT A READER CAN ASK ABOUT WHERE THEY ARE, with the `q` key. Each question
// is an operation, and they're the same for every type of chart. A chart type
// has only the facts that differ, such as what a slice of a pie is a share of
// (QueryChart, which BaseChartInfo implements).
//
// Describing is offered first, since it can always be asked. Asked for an answer
// without being told which, the API compares if it can (BaseChartInfo.queryData()).
//
// The text is in the language files, under messages.explore and
// messages.compare, in whole sentences. #1427 is about moving some of this to
// ChartSignal's summarizer.
//
// An operation is code, so only code can add one: never a manifest.

import type { Datapoint, Model, Series } from '@fizz/chartsignal-internal';
import type { Localization } from '../l10n/l10n';
import type { NavNodeType } from '../view/layers/data/navigation';
import type { Place } from '../common/json_path';
import type { SourceGroup } from '../common/provenance';
import { compareToNeighbors, compareToSelected, extremesOf, isSamePoint, neighborsOf, valueOf } from './compare';
import { sourceFollowUps, sourceText } from './source';

/** What a question is about */
export interface QueryTarget {
  /** The kind of place that the reader is at */
  kind: NavNodeType;
  /** The datapoints there: one, or a whole series', and so on */
  points: readonly Datapoint[];
  /** The other datapoints that are selected, for the one there to be compared with */
  selected: readonly Datapoint[];
}

/** What the operations need to know about a chart */
export interface QueryChart {
  readonly model: Model | null;
  /** The facet whose values are compared; null if they aren't numbers */
  readonly measureKey: string | null;
  /** Whether a datapoint follows from the one before it, as years do, so that a change between them means something */
  readonly arePointsInOrder: boolean;
  /** Whether to say which values are the highest and lowest */
  readonly hasExtremes: boolean;
  /** Whether each value is a share of a total, such as a slice of a pie */
  readonly areValuesShares: boolean;
  /** A datapoint's label: "1950" */
  nameOf(point: Datapoint): string;
  /** A datapoint's label and value, to name it by: "1950, 24.5" */
  shortText(point: Datapoint): string;
  /** The manifest as the author wrote it, for what it says about its sources */
  readonly sourceManifest: unknown;
  /** Where the record is, in that manifest, that a datapoint shows; undefined if it isn't one record, such as a histogram's bar */
  placeOf(point: Datapoint): Place | undefined;
  /** What's at the target */
  describeTarget(target: QueryTarget): string[];
}

/** Something to do after hearing an answer: one of a web page to open, Source Details to show, or datapoints to select */
export interface QueryFollowUp {
  label: string;
  url?: string;
  details?: SourceGroup[];
  select?: Datapoint[];
}

export interface QueryOperation {
  id: 'compare' | 'describe' | 'source';
  /** Whether it can be asked about this target */
  isFor(target: QueryTarget, chart: QueryChart): boolean;
  /** Its answer, in whole sentences */
  answer(target: QueryTarget, chart: QueryChart, words: Localization): string[];
  /** What the list offers after it, if anything */
  next?(target: QueryTarget, chart: QueryChart, words: Localization): QueryFollowUp[];
}

export const seriesOf = (point: Datapoint, { model }: QueryChart): Series => model!.atKey(point.seriesKey)!;

const isOnePoint = ({ kind }: QueryTarget) => kind === 'datapoint' || kind === 'scatterpoint';
const extremes = ({ points: [point] }: QueryTarget, chart: QueryChart, words: Localization) =>
  chart.hasExtremes ? extremesOf(point, chart, words) : [];

const compare: QueryOperation = {
  id: 'compare',
  isFor: (target, chart) => {
    if (!isOnePoint(target) || valueOf(target.points[0], chart) === null) return false;
    const [point] = target.points;
    if (target.selected.length) return target.selected.some(other => !isSamePoint(other, point) && valueOf(other, chart) !== null);
    const { previous, next } = neighborsOf(point, chart);
    return chart.arePointsInOrder && !!(previous || next);
  },
  answer: (target, chart, words) => {
    const [point] = target.points;
    return [
      // A share isn't described when it's compared: it never was
      ...target.selected.length && chart.areValuesShares ? [] : chart.describeTarget(target),
      ...target.selected.length ? compareToSelected(point, target.selected, chart, words) : [compareToNeighbors(point, chart, words)],
      ...extremes(target, chart, words),
    ];
  },
};

const describe: QueryOperation = {
  id: 'describe',
  isFor: () => true,
  answer: (target, chart, words) => [
    ...chart.describeTarget(target),
    ...isOnePoint(target) ? extremes(target, chart, words) : [],
    ...isOnePoint(target) ? target.selected.filter(other => !isSamePoint(other, target.points[0]))
      .flatMap(other => chart.describeTarget({ kind: target.kind, points: [other], selected: [] })) : [],
  ],
};

const source: QueryOperation = {
  id: 'source',
  // Even if none is given, which is worth knowing, and keeps the list the same
  isFor: () => true,
  answer: sourceText,
  next: sourceFollowUps,
};

/** The same for the same target, and no other, to tell whether the reader has moved, or selected something else */
export const placeKey = ({ kind, points, selected }: QueryTarget): string =>
  JSON.stringify([kind, ...[points, selected].map(each => each.map(({ seriesKey, datapointIndex }) => [seriesKey, datapointIndex]))]);

/** What the list is about, as its heading: "Ask about 2027" */
export function queryHeading({ kind, points, selected }: QueryTarget, chart: QueryChart, words: Localization): string {
  if (kind === 'top') return words.message('messages.query.about_chart');
  const [point] = points;
  const series = points.length ? seriesOf(point, chart).getLabel() : '';
  if (kind === 'series') return words.message('messages.query.about_series', { series });
  if (points.length !== 1) return words.countMessage('messages.query.about_points', points.length);
  const name = chart.model!.series.length > 1
    ? words.message('messages.query.point_in_series', { series, label: chart.nameOf(point) }) : chart.nameOf(point);
  return selected.length
    ? words.countMessage('messages.query.about_point_and_selected', selected.filter(other => !isSamePoint(other, point)).length, { point: name })
    : words.message('messages.query.about_point', { point: name });
}

/** In the order that they're offered in, starting with the one that's always available. It doesn't change, so that it can be learned */
export const QUERY_OPERATIONS: readonly QueryOperation[] = [describe, compare, source];

/** The operations that can be used on a target: always at least one */
export const operationsFor = (target: QueryTarget, chart: QueryChart): QueryOperation[] =>
  QUERY_OPERATIONS.filter(operation => operation.isFor(target, chart));

/**
 * The one that `q` asks: comparing, if there are other selected datapoints to
 * compare with, or else describing
 */
export const usualOperation = (target: QueryTarget, chart: QueryChart): QueryOperation =>
  target.selected.length && compare.isFor(target, chart) ? compare : describe;
