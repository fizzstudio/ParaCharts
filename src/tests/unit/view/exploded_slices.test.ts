// WHICH SLICES ARE EXPLODED (lib/view/layers/data/chart_type/exploded_slices.ts)
import { describe, it, expect } from 'vitest';
import { explodedSlices, withSlice } from '../../../../lib/view/layers/data/chart_type/exploded_slices';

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
