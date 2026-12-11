// HIGHLIGHT CONTRAST: the contrast shown in Highlight Options
// (lib/view/highlight_contrast.ts).
import { describe, it, expect } from 'vitest';
import { blendOver, contrastAgainst, weakestHalo } from '../../../../lib/view/highlight_contrast';

describe('blendOver', () => {
  it('is the color at full opacity, and the background at none', () => {
    expect(blendOver('#336699', '#ffffff', 1)).toBe('#336699');
    expect(blendOver('#336699', '#ffffff', 0)).toBe('#ffffff');
  });

  it('mixes each channel in proportion', () => {
    // Black at half opacity over white: each channel halfway, 127.5 → 128
    expect(blendOver('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('contrastAgainst', () => {
  it('gives the WCAG ratio for CSS colors', () => {
    expect(contrastAgainst('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrastAgainst('hsl(0, 100%, 50%)', '#ffffff')).toBeCloseTo(4, 0);
  });

  it('is null for a color it can not read', () => {
    expect(contrastAgainst('not a color', '#ffffff')).toBeNull();
  });
});

describe('weakestHalo', () => {
  const colors = [
    { name: 'dark', value: '#000000' },
    { name: 'mid', value: '#808080' },
  ];

  it('finds the color with the least contrast at that opacity', () => {
    const weakest = weakestHalo(colors, '#ffffff', 1)!;
    expect(weakest.name).toBe('mid');
    expect(weakest.ratio).toBeCloseTo(contrastAgainst('#808080', '#ffffff')!);
  });

  it('has less contrast at a lower opacity', () => {
    expect(weakestHalo(colors, '#ffffff', 0.5)!.ratio)
      .toBeLessThan(weakestHalo(colors, '#ffffff', 1)!.ratio);
  });

  it('is null with no colors or an unreadable background', () => {
    expect(weakestHalo([], '#ffffff', 1)).toBeNull();
    expect(weakestHalo(colors, 'not a color', 1)).toBeNull();
  });
});
