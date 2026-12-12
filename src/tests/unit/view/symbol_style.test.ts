// SYMBOL STYLE: symbol size from a radius, and fill from chart.symbolFill
// (lib/view/symbol_style.ts).
import { describe, it, expect } from 'vitest';
import { symbolScaleForRadius, symbolTypeWithFill } from '../../../../lib/view/symbol_style';
import { AREA, circleInfo } from '../../../../lib/view/symbol_geometry';

describe('symbolScaleForRadius', () => {
  it('gives the scale whose circle has that radius', () => {
    for (const radius of [2, 3, 4]) {
      const area = symbolScaleForRadius(radius) * AREA;
      expect(Math.sqrt(area / Math.PI)).toBeCloseTo(radius);
    }
  });

  it('gives 1 for the default circle, about 5.64px', () => {
    expect(symbolScaleForRadius(Math.sqrt(AREA / Math.PI))).toBeCloseTo(1);
  });

  it('agrees with the circle DataSymbol draws', () => {
    // circleInfo takes an area and gives the circle's full width
    expect(circleInfo(symbolScaleForRadius(3) * AREA).baseWidth).toBeCloseTo(6);
  });
});

describe('symbolTypeWithFill', () => {
  it('keeps the series\' fill for \'series\'', () => {
    expect(symbolTypeWithFill('circle.outline', 'series')).toBe('circle.outline');
  });

  it('replaces the fill, keeping the shape', () => {
    expect(symbolTypeWithFill('circle.outline', 'solid')).toBe('circle.solid');
    expect(symbolTypeWithFill('triangle_up.solid', 'outline')).toBe('triangle_up.outline');
    expect(symbolTypeWithFill('diamond.outline', 'empty')).toBe('diamond.empty');
  });
});
