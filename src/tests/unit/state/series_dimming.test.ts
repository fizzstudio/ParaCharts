// SERIES DIMMING: which series are dimmed, by hovering or pinning one, or
// else by visiting one (lib/state/series_dimming.ts).
import { describe, it, expect } from 'vitest';
import { isSeriesDimmed } from '../../../../lib/state/series_dimming';

const ALL = ['china', 'us', 'japan', 'germany'];
const dimmed = (explicit: string[], visited: string[], isDimOnVisit = true) =>
  ALL.filter(key => isSeriesDimmed(key, explicit, new Set(visited), ALL, isDimOnVisit));

describe('isSeriesDimmed', () => {
  it('dims nothing with nothing hovered, pinned or visited', () => {
    expect(dimmed([], [])).toEqual([]);
  });

  it('dims the other series while a series, or a point on it, is visited', () => {
    expect(dimmed([], ['china'])).toEqual(['us', 'japan', 'germany']);
  });

  it('dims the series with no visited point when points on several are visited', () => {
    expect(dimmed([], ['china', 'us'])).toEqual(['japan', 'germany']);
  });

  it('dims nothing when every series has a visited point (a whole column)', () => {
    expect(dimmed([], ALL)).toEqual([]);
  });

  it('lets hovering or pinning take over from the visit', () => {
    expect(dimmed(['us', 'japan', 'germany'], ['japan'])).toEqual(['us', 'japan', 'germany']);
  });

  it('dims nothing for a visit with chart.isDimOtherSeriesOnVisit off', () => {
    expect(dimmed([], ['china'], false)).toEqual([]);
    expect(dimmed(['us'], ['china'], false)).toEqual(['us']);
  });

  it('dims nothing on a single-series chart', () => {
    expect(isSeriesDimmed('only', [], new Set(['only']), ['only'], true)).toBe(false);
  });
});
