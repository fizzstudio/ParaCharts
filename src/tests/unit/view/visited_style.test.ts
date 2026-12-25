// VISITED STYLE: halo or color for the visited point, and the visit color
// (lib/view/visited_style.ts).
import { describe, it, expect } from 'vitest';
import {
  usesVisitedHalo, showsVisitedHalo, visitColorValue, HALO_CHART_TYPES,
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
  it('shows the halo for points visited on their own or as a chord', () => {
    expect(showsVisitedHalo('halo', 'line', 'datapoint')).toBe(true);
    expect(showsVisitedHalo('halo', 'line', 'chord')).toBe(true);
  });

  it('shows no halos while a whole series is visited', () => {
    expect(showsVisitedHalo('halo', 'line', 'series')).toBe(false);
  });

  it('shows none with the color style or on other chart types', () => {
    expect(showsVisitedHalo('color', 'line', 'datapoint')).toBe(false);
    expect(showsVisitedHalo('halo', 'bar', 'datapoint')).toBe(false);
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
