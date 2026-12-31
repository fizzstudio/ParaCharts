// What a chart says as a reader explores it: from the language files, with
// the English it had when it was written in the code
import { afterEach, describe, expect, it } from 'vitest';
import { type PlaneDatapoint } from '@fizz/chartsignal-internal';
import { addControlsStrings, en, Localization } from '../../../../lib/l10n/l10n';
import { type ControlsLanguage } from '../../../../lib/l10n/languages';
import { amountText, compareToNeighbors, compareToSelected, rankOf, type Measure, measureOf, type QueryChart } from '../../../../lib/query';
import { describeRun, trendName } from '../../../../lib/state/query_utils';

const english = new Localization();
const VALUES = [1000, 1000, 1234.5678, 900, 12345678.25, 0, 5];

// Only what these functions read
const points: any[] = VALUES.map((value, index) => ({ seriesKey: 's', datapointIndex: index, facetBox: () => undefined, facetValueNumericized: () => value }));
const series = { datapoints: points, getLabel: () => 'Age' };
const measure: Measure = { scale: 1, magnitude: 1 };
const chart = {
  model: { series: [series], atKey: () => series }, measureKey: 'y', measureName: null, timeOf: (point: any) => point.datapointIndex, measure,
  nameOf: (point: any) => `${2000 + point.datapointIndex}`,
  valueText: (point: any, isShort?: boolean) => amountText(VALUES[point.datapointIndex], measure, english, isShort),
} as unknown as QueryChart;

describe('comparing a point to the ones around it', () => {
  it('says how the value changed, in the tenses of the reader\'s place in the chart', () => {
    expect(points.map((point) => compareToNeighbors(point, chart, english))).toEqual([
      ['Will stay the same in 2001, at 1,000'],
      ['Stayed the same from 2000, 1,000', 'Will grow by 234.5678 (23%) in 2002, to 1,234.5678'],
      ['Grew by 234.5678 (23%) from 2001, 1,000', 'Will decrease by 334.5678 (27%) in 2003, to 900'],
      // No percentage that's in the thousands
      ['Decreased by 334.5678 (27%) from 2002, 1,234.5678', 'Will grow by 12,344,778.25 in 2004, to 12,345,678.25'],
      ['Grew by 12,344,778.25 from 2003, 900', 'Will decrease by 12,345,678.25 (100%) in 2005, to 0'],
      // Or of zero
      ['Decreased by 12,345,678.25 (100%) from 2004, 12,345,678.25', 'Will grow by 5 in 2006, to 5'],
      ['Grew by 5 from 2005, 0'],
    ]);
  });

  it('says only which is more, if they aren\'t over time', () => {
    expect(compareToNeighbors(points[2], { ...chart, timeOf: () => null } as QueryChart, english))
      .toEqual(['234.5678 more than 2001, with 1,000', '334.5678 more than 2003, with 900']);
  });

  it('and to the selected ones', () => {
    expect(compareToSelected(points[1], [points[0], points[2], points[3]], chart, english)).toEqual([
      '234.5678 less than 2002, with 1,234.5678', 'The same as 2000, with 1,000', '100 more than 2003, with 900',
    ]);
    expect(compareToSelected(points[1], [points[1]], chart, english)).toEqual([]);
  });

  it('names what\'s compared, if a point has several numbers', () => {
    expect(compareToSelected(points[1], [points[0], points[3]], { ...chart, measureName: 'Height' } as QueryChart, english))
      .toEqual(['Height is the same as at 2000', 'Height is 100 more than at 2003']);
  });

  it('and says which are the three highest and lowest', () => {
    const ranksOf = (...values: number[]) => {
      const datapoints = values.map((value, index) => ({ seriesKey: 's', datapointIndex: index, facetValueNumericized: () => value })) as any[];
      const ranked = { ...chart, model: { series: [{ datapoints }], atKey: () => ({ ...series, datapoints }) } } as unknown as QueryChart;
      return datapoints.map(point => rankOf(point, ranked, english).join());
    };
    expect(ranksOf(1, 2, 3, 4, 5, 6, 7)).toEqual(['Lowest in the chart', 'Second lowest in the chart', 'Third lowest in the chart', '',
      'Third highest in the chart', 'Second highest in the chart', 'Highest in the chart']);
    // In the middle, it's from the top
    expect(ranksOf(1, 2, 3)[1]).toBe('Second highest in the chart');
    // The same value shares a place, and the next one's is after both
    expect(ranksOf(9, 9, 8, 1, 1, 1, 1)).toEqual(['Highest in the chart', 'Highest in the chart', 'Third highest in the chart',
      ...Array(4).fill('Lowest in the chart')]);
    // Nothing to be higher or lower than
    expect([ranksOf(5, 5), ranksOf(5)]).toEqual([['', ''], ['']]);
  });

  it('and says it for the series too, if that\'s more than for the chart', () => {
    const seriesOf = (key: string, ...values: number[]) => ({ getLabel: () => key,
      datapoints: values.map((value, index) => ({ seriesKey: key, datapointIndex: index, facetValueNumericized: () => value })) });
    const all: any[] = [seriesOf('A', 10, 9, 5, 4), seriesOf('B', 8, 7, 1, 2)];
    const both = { ...chart, model: { series: all, atKey: (key: string) => all.find(each => each.getLabel() === key) } } as unknown as QueryChart;
    const said = (at: number, index: number) => rankOf(all[at].datapoints[index], both, english);
    expect(said(0, 0)).toEqual(['Highest in the chart']);
    expect(said(1, 0)).toEqual(['Third highest in the chart', 'Highest in B']);
    expect(said(0, 3)).toEqual(['Third lowest in the chart', 'Lowest in A']);
  });

  it('skips a point with no value', () => {
    const gap: any = { seriesKey: 's', datapointIndex: 1, facetBox: () => undefined, facetValueNumericized: () => null };
    const datapoints = [points[0], gap, { ...points[2] }];
    const withGap = { ...chart, model: { series: [{ datapoints }], atKey: () => ({ ...series, datapoints }) } } as unknown as QueryChart;
    expect(compareToNeighbors(points[0], withGap, english)).toEqual([]);
    expect(compareToSelected(points[0], [gap], withGap, english)).toEqual([]);
    expect(rankOf(gap, withGap, english)).toEqual([]);
    expect(rankOf(points[0], withGap, english)).toEqual(['Lowest in the chart']);
  });
});

describe('the popup of a trend, or a whole line', () => {
  const run = (...values: number[]) =>
    values.map((value) => ({ facetValueAsNumber: () => value })) as unknown as PlaneDatapoint[];

  it('says the same English as before, but "1 record"', () => {
    const heading = (slope: string) => english.message(`messages.trend.${trendName(slope)}_trend`);
    expect(describeRun(english, heading('1'), run(1, 7, 3.123456), ['1950', '1955', '1960']))
      .toBe('Rising trend\n+2.1235\n1950-1960\n3 records');
    expect(describeRun(english, heading('-1'), run(5, 2), ['a', 'b'])).toBe('Falling trend\n-3\na-b\n2 records');
    expect(describeRun(english, heading('0'), run(5), ['a'])).toBe('Stable trend\n0\na-a\n1 record');
  });
});

describe('messages in another language', () => {
  let strings: Record<string, string> = {};
  const german = new Localization(() => 'de' as ControlsLanguage);
  afterEach(() => { strings = {}; });
  addControlsStrings('de', (path) => strings[path]);

  it('are whole sentences, so their words can move, with numbers in that language', () => {
    strings['messages.compare.next_growing'] = 'Steigt in {point} um {change}, auf {value}';
    const euros = measureOf({ units: 'EUR', multiplier: 1e6 });
    const inGerman = { ...chart, measure: euros, valueText: (point: any, isShort?: boolean) =>
      amountText(VALUES[point.datapointIndex], euros, german, isShort) } as QueryChart;
    expect(compareToNeighbors(points[1], inGerman, german)[1]).toEqual({
      text: 'Steigt in 2002 um 234,5678 Millionen\u00a0€ (23\u00a0%), auf 1.234,5678 Millionen\u00a0€',
      short: 'Steigt in 2002 um 234,5678\u00a0Mio.\u00a0€ (23\u00a0%), auf 1.234,5678\u00a0Mio.\u00a0€',
    });
  });

  it('use the form for the count, and English for a form that\'s missing', () => {
    strings['messages.select.total.other'] = '{count} Punkte ausgewählt.';
    expect(german.countMessage('messages.select.total', 3)).toBe('3 Punkte ausgewählt.');
    expect(german.countMessage('messages.select.total', 1)).toBe('1 point selected.');
    strings['messages.select.total.one'] = '{count} Punkt ausgewählt.';
    expect(german.countMessage('messages.select.total', 1)).toBe('1 Punkt ausgewählt.');
    expect(english.countMessage('messages.select.total', 0)).toBe('0 points selected.');
  });

  it('leave a {name} in the chart\'s own words alone', () => {
    expect(english.message('messages.visit.venn_pair', { first: '{second}', second: 'B', items: '{x}' }))
      .toBe('Intersection of {second} and B: {x}');
  });
});

it('every message that depends on a count has both forms', () => {
  const check = (group: Record<string, unknown>, path: string): void => {
    if ('one' in group || 'other' in group) expect(Object.keys(group), path).toEqual(['one', 'other']);
    for (const [name, value] of Object.entries(group)) {
      if (typeof value === 'object') check(value as Record<string, unknown>, `${path}.${name}`);
    }
  };
  check(en.en.messages, 'messages');
});
