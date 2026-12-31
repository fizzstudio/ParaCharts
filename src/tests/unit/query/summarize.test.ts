// The highest, lowest, and average of several datapoints
import { expect, it } from 'vitest';
import { Localization } from '../../../../lib/l10n/l10n';
import { amountText, measureOf, pointsToSummarize, summaryOf, type QueryChart, type QueryTarget } from '../../../../lib/query';

const english = new Localization();

function chartOf(values: (number | null)[], more: Partial<QueryChart> = {}) {
  const datapoints = values.map((value, index) => ({ seriesKey: 's', datapointIndex: index, facetBox: () => undefined, facetValueNumericized: () => value })) as any[];
  const measure = more.measure ?? measureOf(undefined);
  const series = { datapoints, getLabel: () => 'Sales' };
  const valueText = (point: any, isShort?: boolean) => amountText(values[point.datapointIndex]!, measure, english, isShort);
  const chart = { model: { series: [series], atKey: () => series }, measureKey: 'y', measure, measureName: null, hasExtremes: true, hasAverage: true, timeOf: () => null, valueText,
    shortText: (point: any, isShort?: boolean) => `${2020 + point.datapointIndex}, ${valueText(point, isShort)}`, ...more } as unknown as QueryChart;
  return { chart, datapoints, summary: () => summaryOf(pointsToSummarize({ kind: 'series', points: datapoints, selected: [] }, chart), chart, english) };
}

it('says the highest, lowest, and average, with amounts', () => {
  expect(chartOf([208.2, 224.8, 255.4, 279.2, 301.2, 320], { measure: measureOf({ units: 'million dollars' }) }).summary()).toEqual([
    { text: 'Highest: 2025, $320 million', short: 'Highest: 2025, $320M' },
    { text: 'Lowest: 2020, $208.2 million', short: 'Lowest: 2020, $208.2M' },
    { text: 'Average: $264.8 million', short: 'Average: $264.8M' },
  ]);
});

it('says how many, if several are the highest or lowest, or all are the same', () => {
  expect(chartOf([3, 9, 9, 3, 3]).summary()).toEqual(['Highest: 9, at 2 datapoints', 'Lowest: 3, at 3 datapoints', 'Average: 5.4']);
  expect(chartOf([7, 7, 7]).summary()).toEqual(['All 3 datapoints are 7']);
});

it('rounds the average no more than the values need', () => {
  const average = (...values: number[]) => chartOf(values).summary().at(-1);
  expect(average(2, 3)).toBe('Average: 2.5');
  expect(average(0.1, 0.2, 0.2)).toBe('Average: 0.2');
  expect(average(15203, 15204, 15206)).toBe('Average: 15,204');
  expect(average(-1, 1)).toBe('Average: 0');
  // The same percentages, as fractions and not. Rounded as a fraction, 0.15 would be 20%.
  const percent = (values: number[], measure: Parameters<typeof measureOf>[0]) => chartOf(values, { measure: measureOf(measure) }).summary().at(-1);
  expect(percent([0.1, 0.2], { units: 'percent' })).toBe('Average: 15%');
  expect(percent([10, 20], { units: '', multiplier: 0.01 })).toBe('Average: 15%');
  expect(percent([0.1, 0.25], { units: 'percent' })).toBe('Average: 17.5%');
});

it('names what\'s summarized, where points have several numbers, and leaves out an average that means nothing', () => {
  expect(chartOf([1, 2], { measureName: 'Height' }).summary()[0]).toBe('Highest for Height: 2021, 2');
  expect(chartOf([1, 2], { hasAverage: false }).summary()).toHaveLength(2);
});

it('starts with the change from first to last, over time, in one series, in whatever order they were selected', () => {
  const overTime = { timeOf: (point: any) => point.datapointIndex, nameOf: (point: any) => `${2020 + point.datapointIndex}` };
  const { chart, datapoints: [a, b, c] } = chartOf([10, 40, 15], { ...overTime, measure: measureOf({ units: 'USD', multiplier: 1e6 }) });
  const changeOf = (points: any[], on = chart) => summaryOf(points, on, english)[0];
  expect(changeOf([c, a, b])).toEqual({ text: 'Grew by $5 million (50%) from 2020 to 2022', short: 'Grew by $5M (50%) from 2020 to 2022' });
  // The same with or without those between them
  expect(changeOf([a, c])).toEqual(changeOf([a, b, c]));
  expect(changeOf([b, c])).toMatchObject({ short: 'Decreased by $25M (63%) from 2021 to 2022' });
  expect(chartOf([3, 9, 3], overTime).summary()[0]).toBe('The same in 2022 as in 2020');
  expect(changeOf([a, { ...b, seriesKey: 'other' }])).toMatchObject({ short: expect.stringContaining('Highest') });
  expect(changeOf([a, b], { ...chart, timeOf: () => null } as QueryChart)).toMatchObject({ short: expect.stringContaining('Highest') });
});

it('is of the reader\'s point and the selected ones, once each, or of all there', () => {
  const { chart, datapoints: [a, b, c] } = chartOf([1, 2, null]);
  const pointsOf = (target: Partial<QueryTarget>, on = chart) => pointsToSummarize({ kind: 'datapoint', points: [a], selected: [], ...target }, on);
  expect(pointsOf({ selected: [a, b] })).toEqual([a, b]);
  // Only one, or no values
  expect(pointsOf({})).toEqual([]);
  expect(pointsOf({ selected: [c] })).toEqual([]);
  // The whole chart, if that's one series
  expect(pointsOf({ kind: 'top', points: [] })).toEqual([a, b]);
  const { series } = chart.model!;
  expect(pointsOf({ kind: 'top', points: [] }, { ...chart, model: { ...chart.model, series: [...series, ...series] } } as unknown as QueryChart)).toEqual([]);
});
