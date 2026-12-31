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
import { type Fact, leadWith } from '../common/fact';
import { markStatus } from '../common/point_status';
import type { Measure } from './amount';
import { compareToNeighbors, compareToSelected, isSamePoint, neighborsOf, rankOf, valueOf } from './compare';
import { sourceFollowUps, sourceText } from './source';
import { pointsToSummarize, summaryOf } from './summarize';

/** What a question is about */
export interface QueryTarget {
  /** The kind of place that the reader is at */
  kind: NavNodeType;
  /** The datapoints there: one, or a whole series', and so on */
  points: readonly Datapoint[];
  /** The other datapoints that are selected, for the one there to be compared with. None if the reader isn't at one datapoint. */
  selected: readonly Datapoint[];
}

/** What the operations need to know about a chart */
export interface QueryChart {
  readonly model: Model | null;
  /** The facet whose values are compared; null if they aren't numbers */
  readonly measureKey: string | null;
  /** Whether a datapoint follows from the one before it, as years do, so that a change between them means something */
  readonly arePointsInOrder: boolean;
  /** How the values that are compared are written */
  readonly measure: Measure;
  /** What's compared, if a datapoint has several numbers, so it has to be said: "Height" */
  readonly measureName: string | null;
  /** Whether to say which values are the highest and lowest */
  readonly hasExtremes: boolean;
  /** Whether an average of the values means something */
  readonly hasAverage: boolean;
  /** When a datapoint is, to put it in order with others; null if that isn't known, so that a value can't be said to grow or decrease */
  timeOf(point: Datapoint): number | null;
  /** A datapoint's label: "1950" */
  nameOf(point: Datapoint): string;
  /** The value that's compared, with its unit: "$224.8 million", or "$224.8M" */
  valueText(point: Datapoint, isShort?: boolean): string;
  /** A datapoint's label and value: "2023, $224.8 million" */
  shortText(point: Datapoint, isShort?: boolean): string;
  /** The manifest as the author wrote it, for what it says about its sources */
  readonly sourceManifest: unknown;
  /** Where the record is, in that manifest, that a datapoint shows; undefined if it isn't one record, such as a histogram's bar */
  placeOf(point: Datapoint): Place | undefined;
  /** What's at the target */
  describeTarget(target: QueryTarget): Fact[];
}

/** Something to do after hearing an answer: one of a web page to open, Source Details to show, or datapoints to select */
export interface QueryFollowUp {
  label: string;
  url?: string;
  details?: SourceGroup[];
  select?: Datapoint[];
}

export interface QueryOperation {
  id: 'compare' | 'details' | 'source' | 'summarize';
  /** Whether it can be asked about this target */
  isFor(target: QueryTarget, chart: QueryChart): boolean;
  /** Its answer: a list, if it's more than one fact */
  answer(target: QueryTarget, chart: QueryChart, words: Localization): Fact[];
  /** What the list offers after it, if anything */
  next?(target: QueryTarget, chart: QueryChart, words: Localization): QueryFollowUp[];
}

export const seriesOf = (point: Datapoint, { model }: QueryChart): Series => model!.atKey(point.seriesKey)!;

/** With its series' name, if there's more than one: "Industry 2009" */
export const inSeries = (point: Datapoint, chart: QueryChart, text: string, words: Localization): string =>
  chart.model!.series.length > 1
    ? words.message('messages.explore.in_series', { series: seriesOf(point, chart).getLabel(), point: text }) : text;

const isOnePoint = ({ kind }: QueryTarget) => kind === 'datapoint' || kind === 'scatterpoint';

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
      // What's compared, and then what with
      leadWith(isShort => markStatus(inSeries(point, chart, chart.shortText(point, isShort), words), point, words)),
      ...target.selected.length ? compareToSelected(point, target.selected, chart, words) : compareToNeighbors(point, chart, words),
    ];
  },
};

const details: QueryOperation = {
  id: 'details',
  isFor: () => true,
  answer: (target, chart, words) => [
    ...chart.describeTarget(target),
    ...isOnePoint(target) && chart.hasExtremes ? rankOf(target.points[0], chart, words) : [],
  ],
};

const summarize: QueryOperation = {
  id: 'summarize',
  isFor: (target, chart) => pointsToSummarize(target, chart).length > 0,
  answer: (target, chart, words) => summaryOf(pointsToSummarize(target, chart), chart, words, target.kind === 'series' || target.kind === 'sequence'),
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
export const QUERY_OPERATIONS: readonly QueryOperation[] = [details, compare, summarize, source];

/** The operations that can be used on a target: always at least one */
export const operationsFor = (target: QueryTarget, chart: QueryChart): QueryOperation[] =>
  QUERY_OPERATIONS.filter(operation => operation.isFor(target, chart));

/**
 * The one that `q` asks: comparing, if there are other selected datapoints to
 * compare with, or else describing
 */
export const usualOperation = (target: QueryTarget, chart: QueryChart): QueryOperation =>
  target.selected.length && compare.isFor(target, chart) ? compare : details;
