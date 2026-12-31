// THE CHANGE, HIGHEST, LOWEST, AND AVERAGE of a series, or of the selected
// datapoints.
//
// No totals: a total of ages, temperatures, or share prices means nothing, and
// the data doesn't say reliably when one does.

import Decimal from 'decimal.js';
import type { Datapoint } from '@fizz/chartsignal-internal';
import { type Fact, factWith } from '../common/fact';
import type { Localization } from '../l10n/l10n';
import { amountText } from './amount';
import { changeText, compare, isSamePoint, valueOf } from './compare';
import { inSeries, type QueryChart, type QueryTarget } from './operations';

/** The datapoints to summarize: the reader's and the selected ones, or all of the series or place they're at. None if there's nothing to summarize. */
export function pointsToSummarize({ kind, points, selected }: QueryTarget, chart: QueryChart): Datapoint[] {
  if (!chart.hasExtremes || !chart.model) return [];
  const { series } = chart.model;
  const isOnePoint = kind === 'datapoint' || kind === 'scatterpoint';
  const all = isOnePoint ? [...points, ...selected.filter(other => !isSamePoint(other, points[0]))]
    // A chart's only series is the whole chart
    : kind === 'top' ? series.length === 1 ? series[0].datapoints : [] : points;
  const withValues = all.filter(point => valueOf(point, chart) !== null);
  return withValues.length > 1 ? withValues : [];
}

/** Their average, to as many decimals as the values have, or one more where that's needed to tell it from them */
function averageOf(values: readonly number[]): number {
  const decimals = values.map(value => new Decimal(value));
  const average = decimals.reduce((sum, value) => sum.plus(value), new Decimal(0)).dividedBy(values.length);
  const places = decimals.reduce((most, value) => Math.max(most, value.decimalPlaces()), 0);
  // "2.5" for 2 and 3, but "15,204" for thousands
  return average.toDecimalPlaces(places || (average.abs().lessThan(100) ? 1 : 0)).toNumber();
}

/**
 * How much the value changed from the first datapoint to the last, over time and
 * in one series. A rise and fall between them isn't in it, but shows in when the
 * highest and lowest were.
 */
function changeOver(points: readonly Datapoint[], chart: QueryChart, words: Localization): Fact[] {
  if (!chart.isOverTime || points.some(({ seriesKey }) => seriesKey !== points[0].seriesKey)) return [];
  const inOrder = points.toSorted((a, b) => a.datapointIndex - b.datapointIndex);
  const [first, last] = [inOrder[0], inOrder.at(-1)!];
  const from = valueOf(first, chart)!;
  const comparison = compare(from, valueOf(last, chart)!);
  return [factWith(isShort => words.message(`messages.summarize.${comparison.relationship}`, {
    change: changeText(from, comparison, chart, words, isShort), first: chart.nameOf(first), last: chart.nameOf(last),
  }))];
}

/** @param isSeriesKnown - Whether the reader is on their series, so it needn't be named with each */
export function summaryOf(points: readonly Datapoint[], chart: QueryChart, words: Localization, isSeriesKnown = false): Fact[] {
  const { measure, measureName } = chart;
  const values = points.map(point => valueOf(point, chart)!);
  const say = (message: string, more: Record<string, string>) =>
    words.message(`messages.summarize.${measureName ? 'named_' : ''}${message}`, { name: measureName ?? '', ...more });
  // Not Math.max(...values), which fails if there are very many
  const [highest, lowest] = [values.reduce((a, b) => a > b ? a : b), values.reduce((a, b) => a < b ? a : b)];
  if (highest === lowest) {
    return [factWith(isShort => say('same', { count: `${values.length}`, value: chart.valueText(points[0], isShort) }))];
  }
  const end = (message: 'highest' | 'lowest', value: number) => {
    const there = points.filter((_, i) => values[i] === value);
    const pointText = (isShort: boolean) => {
      const text = chart.shortText(there[0], isShort);
      return isSeriesKnown ? text : inSeries(there[0], chart, text, words);
    };
    return factWith(isShort => there.length > 1
      ? say(`${message}_several`, { count: `${there.length}`, value: chart.valueText(there[0], isShort) })
      : say(message, { point: pointText(isShort) }));
  };
  return [
    ...changeOver(points, chart, words),
    end('highest', highest),
    end('lowest', lowest),
    // Each slice's average share would only be how many slices there are
    ...chart.hasAverage ? [factWith(isShort => say('average', { value: amountText(averageOf(values), measure, words, isShort) }))] : [],
  ];
}
