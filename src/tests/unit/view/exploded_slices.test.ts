// WHICH SLICES ARE EXPLODED (lib/view/layers/data/chart_type/exploded_slices.ts)
import { describe, it, expect } from 'vitest';
import { explodedScale, explodedSlices, withSlice } from '../../../../lib/view/layers/data/chart_type/exploded_slices';

describe('the explode setting', () => {
  it('lists slices by number, and ignores what isn\'t one', () => {
    expect(explodedSlices('')).toEqual([]);
    expect(explodedSlices('2:0')).toEqual([0, 2]);
    expect(explodedSlices('1:1:x:-3:')).toEqual([1]);
  });

  it('changes one slice, and keeps the others', () => {
    expect(withSlice('', 0, true)).toBe('0');
    expect(withSlice('0:10', 2, true)).toBe('0:2:10');
    expect(withSlice('0:2', 2, true)).toBe('0:2');
    expect(withSlice('0:2:10', 2, false)).toBe('0:10');
    expect(withSlice('0', 0, false)).toBe('');
  });
});

describe('room for exploded slices', () => {
  // The Universe chart's shares, from 12 o'clock
  const SHARES = [0.73, 0.23, 0.036, 0.004];
  const TURN = 2 * Math.PI;
  const angles = SHARES.map((share, i) => ({
    start: TURN * (SHARES.slice(0, i).reduce((a, b) => a + b, 0) - 0.25),
    sweep: TURN * share,
  }));

  /** How far past the plot's edge the slices' arcs go, by points along them */
  function overflow(slices: typeof angles, radius: number, distance: number, width: number, height: number) {
    return Math.max(...slices.flatMap(({ start, sweep }) => Array.from({ length: 1001 }, (_, i) => {
      const middle = start + sweep / 2;
      const angle = start + sweep * i / 1000;
      const x = distance * Math.cos(middle) + radius * Math.cos(angle);
      const y = distance * Math.sin(middle) + radius * Math.sin(angle);
      return Math.max(Math.abs(x) - width / 2, Math.abs(y) - height / 2);
    })));
  }

  const plots = [[600, 300], [300, 600], [300, 300], [80, 80]];
  const cases = plots.flatMap(([width, height]) => [0, 20, 100].flatMap(distance =>
    [[0], [1], [2], [3], [0, 2], [0, 1, 2, 3]].map(exploded => ({ width, height, distance, exploded }))));

  it.each(cases)('is enough, and no more: $width by $height, distance $distance, slices $exploded', (
    { width, height, distance, exploded },
  ) => {
    const slices = exploded.map(i => angles[i]);
    const radius = Math.min(width, height) / 2;
    const scale = explodedScale(slices, radius, distance, width, height);
    expect(scale).toBeGreaterThan(0);
    expect(overflow(slices, radius * scale, distance * scale, width, height)).toBeLessThan(0.01);
    // Smaller only if it has to be, and then up to the edge
    if (scale < 1) expect(overflow(slices, radius * scale, distance * scale, width, height)).toBeGreaterThan(-0.01);
  });

  it('is needed at the default distance too', () => {
    expect(overflow(angles, 150, 20, 300, 300)).toBeGreaterThan(5);
    expect(explodedScale(angles, 150, 20, 300, 300)).toBeLessThan(1);
  });

  it('isn\'t taken if no slice is exploded, or they aren\'t moved', () => {
    expect(explodedScale([], 150, 100, 300, 300)).toBe(1);
    expect(explodedScale(angles, 150, 0, 300, 300)).toBeCloseTo(1);
  });
});
