// TICK INDICES: which horizontal-axis tick positions get a tick mark
// (lib/view/axis/tick_indices.ts). The tick at the origin is always drawn,
// as on the vertical axis; the vertical axis line covers it when drawn.
import { describe, it, expect } from 'vitest';
import {
  horizTickIndices, horizTickXs, isEmphasizedZero, tickMarkStart, parseStrokeWidths, nearestIndex, isGridlineDrawn,
  type HorizTickIndexOptions,
} from '../../../../lib/view/axis/tick_indices';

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

  describe('bands (vertical bar charts)', () => {
    const intertick = { ...base, isXIntertick: true };

    it('with ticks between bands, has one more position than labels, a boundary on each side of every band', () => {
      expect(horizTickIndices(intertick)).toEqual([0, 1, 2, 3, 4, 5]);
    });

    it('with ticks on bands, has one position per band, 0 the first, as on the vertical axis', () => {
      expect(horizTickIndices({ ...intertick, isOnDatapoint: true })).toEqual([0, 1, 2, 3, 4]);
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

// The zero gridline, by grid.zeroLineEmphasis: by default emphasized only
// inside the plot, since on the axis the axis line marks it
describe('isEmphasizedZero', () => {
  it('emphasizes the zero line inside the plot', () => {
    expect(isEmphasizedZero(3, 3, 0)).toBe(true);
  });

  it('draws it as a plain gridline when it lies on the axis', () => {
    expect(isEmphasizedZero(0, 0, 0)).toBe(false);
    expect(isEmphasizedZero(5, 5, 5)).toBe(false);
  });

  it('emphasizes no other gridline, and none when there is no zero', () => {
    expect(isEmphasizedZero(2, 3, 0)).toBe(false);
    expect(isEmphasizedZero(0, -1, 5)).toBe(false);
  });

  it("with 'always', emphasizes it on the axis too", () => {
    expect(isEmphasizedZero(0, 0, 0, 'always')).toBe(true);
    expect(isEmphasizedZero(3, 3, 0, 'always')).toBe(true);
    expect(isEmphasizedZero(2, 3, 0, 'always')).toBe(false);
  });

  it("with 'never', emphasizes it nowhere", () => {
    expect(isEmphasizedZero(3, 3, 0, 'never')).toBe(false);
    expect(isEmphasizedZero(0, 0, 0, 'never')).toBe(false);
  });
});

// Where each tick goes, from the vertical axis's side
describe('horizTickXs', () => {
  it('puts points and boundaries at position × interval', () => {
    expect(horizTickXs([0, 1, 2], 10, 100, false, false)).toEqual([0, 10, 20]);
  });

  it('puts ticks on bands in the middle of each band', () => {
    expect(horizTickXs([0, 1, 2], 10, 30, false, true)).toEqual([5, 15, 25]);
  });

  it('measures from the right edge with the vertical axis on the east', () => {
    expect(horizTickXs([0, 1, 2], 10, 100, true, false)).toEqual([100, 90, 80]);
    expect(horizTickXs([0, 1, 2], 10, 30, true, true)).toEqual([25, 15, 5]);
  });
});

// Where a tick mark starts: offsetGap out from the axis, the way it points
// (axis.*.ticks.offsetGap)
describe('tickMarkStart', () => {
  it('starts on the axis with no gap', () => {
    expect(tickMarkStart(0, 0, false)).toBe(0);
    expect(tickMarkStart(10, 0, true)).toBe(10);
  });

  it('moves out by the gap, the way the tick points', () => {
    // A south or east axis: the strip's axis edge is 0, ticks point forward
    expect(tickMarkStart(0, 4, false)).toBe(4);
    // A west axis: the axis edge is the strip's far side (tick length plus
    // gap), ticks point back
    expect(tickMarkStart(14, 4, true)).toBe(10);
  });
});

// Gridline widths at rest and on hover (grid.horizStrokeWidth, …)
describe('parseStrokeWidths', () => {
  it('reads one width as both', () => {
    expect(parseStrokeWidths('1')).toEqual({ rest: 1, hover: 1 });
  });

  it('reads two, separated by spaces or a comma', () => {
    expect(parseStrokeWidths('0 2')).toEqual({ rest: 0, hover: 2 });
    expect(parseStrokeWidths('0, 3')).toEqual({ rest: 0, hover: 3 });
    expect(parseStrokeWidths(' 1   6 ')).toEqual({ rest: 1, hover: 6 });
    expect(parseStrokeWidths('0.5,1.5')).toEqual({ rest: 0.5, hover: 1.5 });
  });

  it('falls back for anything else', () => {
    for (const text of ['', 'wide', '1 2 3', '-1', '1 x']) {
      expect(parseStrokeWidths(text, 1)).toEqual({ rest: 1, hover: 1 });
    }
  });
});

// The gridline a tick label stands for, by position
describe('nearestIndex', () => {
  it('finds the nearest position within reach', () => {
    expect(nearestIndex([0, 10, 20], 11, 3)).toBe(1);
    expect(nearestIndex([0, 10, 20], 0, 3)).toBe(0);
  });

  it('finds none out of reach, or among none', () => {
    expect(nearestIndex([0, 10, 20], 15, 3)).toBe(-1);
    expect(nearestIndex([], 5, 3)).toBe(-1);
  });
});

// A gridline direction is off when both its widths are 0
describe('isGridlineDrawn', () => {
  it('draws any width but 0', () => {
    expect(isGridlineDrawn('1')).toBe(true);
    expect(isGridlineDrawn('0 2')).toBe(true);
    expect(isGridlineDrawn('1 0')).toBe(true);
  });

  it('draws nothing at 0, or 0 and 0', () => {
    expect(isGridlineDrawn('0')).toBe(false);
    expect(isGridlineDrawn('0, 0')).toBe(false);
  });
});
