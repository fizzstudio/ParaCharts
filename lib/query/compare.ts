// HOW A DATAPOINT'S VALUE COMPARES with other datapoints', in words

import Decimal from 'decimal.js';
import type { Datapoint } from '@fizz/chartsignal-internal';
import type { Localization } from '../l10n/l10n';
import { type QueryChart, seriesOf } from './operations';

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

/** The datapoints before and after one, that have a value to compare with */
export function neighborsOf(point: Datapoint, chart: QueryChart): { previous?: Datapoint; next?: Datapoint } {
  const { datapoints } = seriesOf(point, chart);
  const at = (index: number) => datapoints[index] && valueOf(datapoints[index], chart) !== null ? datapoints[index] : undefined;
  return { previous: at(point.datapointIndex - 1), next: at(point.datapointIndex + 1) };
}

/** How a datapoint compares to each selected one, from the highest of them to the lowest */
export function compareToSelected(point: Datapoint, selected: readonly Datapoint[], chart: QueryChart, words: Localization): string[] {
  const others = selected.filter(other => !isSamePoint(other, point) && valueOf(other, chart) !== null)
    .sort((a, b) => valueOf(b, chart)! - valueOf(a, chart)!);
  if (!others.length) return [];
  return [
    words.message(`messages.compare.${selected.some(other => isSamePoint(other, point)) ? 'other_selected' : 'selected'}`),
    ...others.map(other => {
      const { relationship, diff } = compare(valueOf(other, chart)!, valueOf(point, chart)!);
      // From the selected point to this one, so "growing" means that this one is higher
      const message = { growing: 'more', shrinking: 'less', equal: 'equal' }[relationship];
      return words.message(`messages.compare.${message}`, {
        // As text, so it's exact, not shortened ("235" for 234.5678)
        difference: diff.toString(),
        series: seriesOf(other, chart).getLabel(),
        point: chart.shortText(other),
      });
    }),
  ];
}

/** How a datapoint compares to the ones before and after it; empty if it's the only one */
export function compareToNeighbors(point: Datapoint, chart: QueryChart, words: Localization): string {
  const neighbors = neighborsOf(point, chart);
  const comparedTo = (direction: 'previous' | 'next'): string | undefined => {
    const other = neighbors[direction];
    if (!other) return undefined;
    const [earlier, later] = direction === 'previous' ? [other, point] : [point, other];
    const { relationship, diff, percentage } = compare(valueOf(earlier, chart)!, valueOf(later, chart)!);
    // A whole sentence for each case, such as "grew by {difference}
    // ({percent}%) from {point}". The messages for no change have only
    // {point}, and the other values are left out.
    return words.message(`messages.compare.${direction}_${relationship}`, {
      difference: diff,
      // One significant digit, as before: 23.5% is "20%"
      percent: { number: percentage, digits: 1 },
      point: chart.shortText(other),
    });
  };
  const [previous, next] = [comparedTo('previous'), comparedTo('next')];
  return previous && next ? words.message('messages.compare.previous_and_next', { previous, next }) : previous ?? next ?? '';
}

/** Whether a datapoint is the lowest or highest of its series, or of the chart */
export function extremesOf(point: Datapoint, chart: QueryChart, words: Localization): string[] {
  const value = valueOf(point, chart);
  if (value === null) return [];
  const valuesIn = (points: readonly Datapoint[]) => points.map(each => valueOf(each, chart)).filter(each => each !== null);
  const inSeries = valuesIn(seriesOf(point, chart).datapoints);
  const inChart = valuesIn(chart.model!.series.flatMap(series => series.datapoints));
  // Not Math.min(...values), which fails if there are very many
  const isEnd = (values: number[], sign: 1 | -1) => values.every(each => sign * each >= sign * value);
  return ([['low', 1], ['high', -1]] as const).flatMap(([end, sign]) =>
    isEnd(inChart, sign) ? [words.message(`messages.explore.series_and_chart_${end}`)]
      : isEnd(inSeries, sign) ? [words.message(`messages.explore.series_${end}`)] : []);
}
