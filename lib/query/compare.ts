// HOW A DATAPOINT'S VALUE COMPARES with other datapoints', in words

import Decimal from 'decimal.js';
import type { Datapoint } from '@fizz/chartsignal-internal';
import type { Localization } from '../l10n/l10n';
import { type Fact, factWith } from '../common/fact';
import { markStatus } from '../common/point_status';
import { differenceText } from './amount';
import { inSeries, type QueryChart, seriesOf } from './operations';

// TODO (@simonvarey): This is a redefined from the `ComparisonRelationship` in @fizz/dataframe. I should
//   check whether the one in @fizz/dataframe should be changed/removed.
type ComparisonRelationship = 'equal' | 'growing' | 'shrinking';

// TODO (@simonvarey): This is a redefined from the `ComparisonResult` in @fizz/dataframe. I should
//   check whether the one in @fizz/dataframe should be changed/removed.
interface ComparisonResult {
  relationship: ComparisonRelationship;
  diff: number;
  percentage: number;
}

export function compare(earlier: number, later: number): ComparisonResult {
  if (earlier === later) return { relationship: 'equal', diff: 0, percentage: 0 };
  const change = new Decimal(later).sub(earlier);
  return {
    relationship: earlier > later ? 'shrinking' : 'growing',
    diff: change.abs().toNumber(),
    percentage: change.dividedBy(earlier).times(100).toNumber(),
  };
}

/** The value that's compared, or null if there's none, as where data is missing */
export function valueOf(point: Datapoint, { measureKey }: QueryChart): number | null {
  const value = measureKey === null ? null : point.facetValueNumericized(measureKey);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export const isSamePoint = (a: Datapoint, b: Datapoint) => a.seriesKey === b.seriesKey && a.datapointIndex === b.datapointIndex;

/** The datapoints on each side of one in the data, that have a value to compare with */
export function neighborsOf(point: Datapoint, chart: QueryChart): { previous?: Datapoint; next?: Datapoint } {
  const { datapoints } = seriesOf(point, chart);
  const at = (index: number) => datapoints[index] && valueOf(datapoints[index], chart) !== null ? datapoints[index] : undefined;
  return { previous: at(point.datapointIndex - 1), next: at(point.datapointIndex + 1) };
}

/** How a datapoint compares to each selected one, from the highest of them to the lowest */
export function compareToSelected(point: Datapoint, selected: readonly Datapoint[], chart: QueryChart, words: Localization): Fact[] {
  const { measure, measureName } = chart;
  return selected.filter(other => !isSamePoint(other, point) && valueOf(other, chart) !== null)
    .sort((a, b) => valueOf(b, chart)! - valueOf(a, chart)!)
    .map(other => factWith(isShort => {
      const { relationship, diff } = compare(valueOf(other, chart)!, valueOf(point, chart)!);
      const at = inSeries(other, chart, chart.nameOf(other), words);
      // From the selected point to this one, so "growing" means that this one is higher
      const message = { growing: 'more', shrinking: 'less', equal: 'equal' }[relationship];
      return words.message(`messages.compare.${measureName ? 'named_' : ''}${message}`, {
        name: measureName ?? '',
        difference: differenceText(diff, measure, words, isShort),
        // The messages with a name have no {value}
        point: measureName ? markStatus(at, other, words) : at,
        value: markStatus(chart.valueText(other, isShort), other, words),
      });
    }));
}

/** How much a value changed, with what percentage of the earlier one that is, if it means anything */
export function changeText(earlier: number, { diff, percentage }: ComparisonResult, { measure }: QueryChart, words: Localization, isShort: boolean): string {
  const difference = differenceText(diff, measure, words, isShort);
  // There's no percentage of zero, or a useful one of a loss, and thousands
  // of percent are hard to picture
  if (earlier <= 0 || Math.abs(percentage) > MOST_PERCENT) return difference;
  const percent = new Intl.NumberFormat(words.language, { style: 'percent', maximumSignificantDigits: 2 }).format(Math.abs(percentage) / 100);
  return words.message('messages.compare.change', { difference, percent });
}

const MOST_PERCENT = 1000;

/**
 * How a datapoint compares to the ones on each side of it; empty if it's the
 * only one. Over time, it's how the value changed, from the earliest: the data
 * can be newest first, or in no order. The tenses are the reader's place in the
 * chart, not today's date: from 2000, 2001 is the future.
 */
export function compareToNeighbors(point: Datapoint, chart: QueryChart, words: Localization): Fact[] {
  const { previous, next } = neighborsOf(point, chart);
  const others = [previous, next].filter(other => other !== undefined);
  const now = chart.timeOf(point);
  const times = new Map(others.map(other => [other, chart.timeOf(other)]));
  // Which came first has to be known, to say that a value grew or decreased
  if (now === null || [...times.values()].some(time => time === null || time === now)) {
    return others.flatMap(other => compareToSelected(point, [other], chart, words));
  }
  const changeBetween = (earlier: Datapoint, later: Datapoint, other: Datapoint, direction: 'previous' | 'next'): Fact => factWith(isShort => {
    const from = valueOf(earlier, chart)!;
    const comparison = compare(from, valueOf(later, chart)!);
    // A whole sentence for each case. The messages for no change have no {change}.
    return words.message(`messages.compare.${direction}_${comparison.relationship}`, {
      change: changeText(from, comparison, chart, words, isShort),
      point: chart.nameOf(other),
      value: markStatus(chart.valueText(other, isShort), other, words),
    });
  });
  return others.toSorted((a, b) => times.get(a)! - times.get(b)!).map(other => times.get(other)! < now
    ? changeBetween(other, point, other, 'previous') : changeBetween(point, other, other, 'next'));
}

const PLACES = ['', 'second_', 'third_'];

/** Where a value comes among others: the message for it, such as "second_highest", if it's one of the three highest or lowest */
function rankAmong(value: number, values: readonly number[]): string | undefined {
  // Values that are the same share a place, and the next one's place is after
  // all of them. Not Math.min(...values), which fails if there are very many.
  const [above, below] = [values.filter(each => each > value).length, values.filter(each => each < value).length];
  // All the same, or the only one
  if (!above && !below) return undefined;
  const place = PLACES[Math.min(above, below)];
  return place === undefined ? undefined : `${place}${above <= below ? 'highest' : 'lowest'}`;
}

/** Whether a datapoint is one of the three highest or lowest of the chart, and of its series, if that says more */
export function rankOf(point: Datapoint, chart: QueryChart, words: Localization): string[] {
  const value = valueOf(point, chart);
  if (value === null) return [];
  const valuesIn = (points: readonly Datapoint[]) => points.map(each => valueOf(each, chart)).filter(each => each !== null);
  const { series: all } = chart.model!;
  const inChart = rankAmong(value, valuesIn(all.flatMap(series => series.datapoints)));
  const inSeries = all.length > 1 ? rankAmong(value, valuesIn(seriesOf(point, chart).datapoints)) : undefined;
  return [
    ...inChart ? [words.message(`messages.explore.${inChart}_in_chart`)] : [],
    // The highest in the chart is also the highest in its series
    ...inSeries && inSeries !== inChart
      ? [words.message(`messages.explore.${inSeries}_in_series`, { series: seriesOf(point, chart).getLabel() })] : [],
  ];
}
