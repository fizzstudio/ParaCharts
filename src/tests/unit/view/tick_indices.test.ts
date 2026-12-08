// TICK INDICES: which horizontal-axis tick positions get a tick mark
// (lib/view/axis/tick_indices.ts). The tick at the origin is always drawn,
// as on the vertical axis; the vertical axis line covers it when drawn.
import { describe, it, expect } from 'vitest';
import { horizTickIndices, type HorizTickIndexOptions } from '../../../../lib/view/axis/tick_indices';

// A line chart with five x labels and the default settings
const base: HorizTickIndexOptions = {
  tickCount: 5,
  tickStep: 1,
  isXIntertick: false,
  isOnDatapoint: false,
  isOrthoEast: false,
  isDrawOppositeLine: true,
};

describe('horizTickIndices', () => {
  it('draws a tick at every position, the origin included', () => {
    expect(horizTickIndices(base)).toEqual([0, 1, 2, 3, 4]);
  });

  it('does the same with the vertical axis on the east', () => {
    expect(horizTickIndices({ ...base, isOrthoEast: true })).toEqual([0, 1, 2, 3, 4]);
  });

  it('keeps every tickStep-th position, counting from the origin', () => {
    expect(horizTickIndices({ ...base, tickStep: 2 })).toEqual([0, 2, 4]);
  });

  describe('ticks between categories (bar charts)', () => {
    const intertick = { ...base, isXIntertick: true };

    it('has one more position than labels, a boundary on each side of every category', () => {
      expect(horizTickIndices(intertick)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('leaves out position 0 when ticks sit on the categories, where it falls outside the plot', () => {
      expect(horizTickIndices({ ...intertick, isOnDatapoint: true })).toEqual([1, 2, 3, 4, 5]);
    });
  });

  describe('with the opposite line off (unchanged: drops from the axis side on the west)', () => {
    const noOpposite = { ...base, isDrawOppositeLine: false };

    it('drops the first position with the vertical axis on the west', () => {
      expect(horizTickIndices(noOpposite)).toEqual([1, 2, 3, 4]);
    });

    it('drops the last position with the vertical axis on the east', () => {
      expect(horizTickIndices({ ...noOpposite, isOrthoEast: true })).toEqual([0, 1, 2, 3]);
    });
  });
});
