// VISITED STYLE: halo or color for the visited point, and the visit color
// (lib/view/visited_style.ts).
import { describe, it, expect } from 'vitest';
import {
  usesVisitedHalo, showsVisitedHalo, isWholeSeriesVisit, visitColorValue, HALO_CHART_TYPES,
} from '../../../../lib/view/visited_style';

describe('usesVisitedHalo', () => {
  it('is true for the halo style on line, step and scatter charts', () => {
    for (const type of HALO_CHART_TYPES) {
      expect(usesVisitedHalo('halo', type)).toBe(true);
    }
  });

  it('is false for the color style', () => {
    expect(usesVisitedHalo('color', 'line')).toBe(false);
  });

  it('is false on chart types without a halo yet, which keep the color change', () => {
    for (const type of ['bar', 'column', 'pie', 'donut', 'waterfall', 'heatmap']) {
      expect(usesVisitedHalo('halo', type)).toBe(false);
    }
  });
});

describe('showsVisitedHalo', () => {
  it('shows the halo unless a whole series is visited', () => {
    expect(showsVisitedHalo('halo', 'line', false)).toBe(true);
  });

  it('shows no halos while a whole series is visited', () => {
    expect(showsVisitedHalo('halo', 'line', true)).toBe(false);
  });

  it('shows none with the color style or on other chart types', () => {
    expect(showsVisitedHalo('color', 'line', false)).toBe(false);
    expect(showsVisitedHalo('halo', 'bar', false)).toBe(false);
  });
});

describe('isWholeSeriesVisit', () => {
  const onNorth = { type: 'series', options: { seriesKey: 'north' } };

  it("is true with the cursor on the series and all of its points visited", () => {
    expect(isWholeSeriesVisit(onNorth, 'north', 14, 14)).toBe(true);
  });

  // A press on a SparkBraille cell: one point visited, or two with two
  // values per cell, and the cursor still on the series
  it.each([1, 2])('is false with only %d of its points visited', count => {
    expect(isWholeSeriesVisit(onNorth, 'north', 14, count)).toBe(false);
  });

  it("is false for another series' points", () => {
    expect(isWholeSeriesVisit(onNorth, 'south', 14, 14)).toBe(false);
  });

  it('is false with the cursor on a point or chord, or with no cursor', () => {
    expect(isWholeSeriesVisit({ type: 'datapoint', options: { seriesKey: 'north', index: 0 } }, 'north', 1, 1)).toBe(false);
    expect(isWholeSeriesVisit({ type: 'chord', options: { index: 0 } }, 'north', 2, 2)).toBe(false);
    expect(isWholeSeriesVisit(undefined, 'north', 14, 14)).toBe(false);
  });
});

describe('visitColorValue', () => {
  it('is the setting when set', () => {
    expect(visitColorValue('#0066ff', 'hsl(0, 100%, 50%)')).toBe('#0066ff');
  });

  it("is the palette's visit color when the setting is empty", () => {
    expect(visitColorValue('', 'hsl(0, 100%, 50%)')).toBe('hsl(0, 100%, 50%)');
    expect(visitColorValue('  ', 'hsl(0, 100%, 50%)')).toBe('hsl(0, 100%, 50%)');
  });
});
