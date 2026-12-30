// What a chart says as a reader explores it: from the language files, with
// the English it had when it was written in the code
import { afterEach, describe, expect, it } from 'vitest';
import { type PlaneDatapoint } from '@fizz/chartsignal-internal';
import { addControlsStrings, en, Localization } from '../../../../lib/l10n/l10n';
import { type ControlsLanguage } from '../../../../lib/l10n/languages';
import { compareToNeighbors, compareToSelected, extremesOf, type QueryChart } from '../../../../lib/query';
import { describeRun, trendName } from '../../../../lib/state/query_utils';

const english = new Localization();
const VALUES = [1000, 1000, 1234.5678, 900, 12345678.25, 0, 5];

// Only what these functions read
const points: any[] = VALUES.map((value, index) => ({ seriesKey: 's', datapointIndex: index, facetValueNumericized: () => value }));
const series = { datapoints: points, getLabel: () => 'Age' };
const chart = {
  model: { series: [series], atKey: () => series }, measureKey: 'y',
  shortText: (point: any) => `${2000 + point.datapointIndex}, ${VALUES[point.datapointIndex]}`,
} as unknown as QueryChart;

describe('comparing a point to the ones around it', () => {
  it('says the same English as before', () => {
    expect(points.map((point) => compareToNeighbors(point, chart, english))).toEqual([
      'will stay the same in 2001, 1000',
      'stayed the same from 2000, 1000 and will grow by 235 (20%) in 2002, 1234.5678',
      'grew by 235 (20%) from 2001, 1000 and will decrease by 335 (-30%) in 2003, 900',
      'decreased by 335 (-30%) from 2002, 1234.5678 and will grow by 12 million (1 million%) in 2004, 12345678.25',
      'grew by 12 million (1 million%) from 2003, 900 and will decrease by 12 million (-100%) in 2005, 0',
      'decreased by 12 million (-100%) from 2004, 12345678.25 and will grow by 5 (∞%) in 2006, 5',
      'grew by 5 (∞%) from 2005, 0',
    ]);
  });

  it('and to the selected ones', () => {
    expect(compareToSelected(points[1], [points[0], points[2], points[3]], chart, english)).toEqual([
      'Comparison to selected datapoints', '234.5678 less than Age 2002, 1234.5678',
      '0 equal to Age 2000, 1000', '100 more than Age 2003, 900',
    ]);
    expect(compareToSelected(points[1], [points[1], points[4]], chart, english)[0])
      .toBe('Comparison to other selected datapoints');
    expect(compareToSelected(points[1], [points[1]], chart, english)).toEqual([]);
  });

  it('and says which are highest and lowest', () => {
    expect(points.flatMap((point) => extremesOf(point, chart, english)))
      .toEqual(['Series high and chart high', 'Series low and chart low']);
  });

  it('skips a point with no value', () => {
    const gap: any = { seriesKey: 's', datapointIndex: 1, facetValueNumericized: () => null };
    const datapoints = [points[0], gap, { ...points[2] }];
    const withGap = { ...chart, model: { series: [{ datapoints }], atKey: () => ({ ...series, datapoints }) } } as unknown as QueryChart;
    expect(compareToNeighbors(points[0], withGap, english)).toBe('');
    expect(compareToSelected(points[0], [gap], withGap, english)).toEqual([]);
    expect(extremesOf(gap, withGap, english)).toEqual([]);
    expect(extremesOf(points[0], withGap, english)).toEqual(['Series low and chart low']);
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
    strings['messages.compare.next_growing'] = 'steigt in {point} um {difference} ({percent} %)';
    expect(compareToNeighbors(points[3], chart, german))
      .toBe('decreased by 335 (-30%) from 2002, 1234.5678 and steigt in 2004, 12345678.25 um 12 Millionen (1 Million %)');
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
