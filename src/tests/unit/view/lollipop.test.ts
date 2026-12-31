// LOLLIPOPS: where the parts go, and the gap between groups
// (lib/view/lollipop.ts).
import { describe, it, expect } from 'vitest';
import { lollipopParts, lollipopHeadRadius, lollipopGroupGap } from '../../../../lib/view/lollipop';

describe('lollipopParts', () => {
  // The space of a bar 20 wide, from the value at 50 to the baseline at 150
  const above = { x: 10, y: 50, width: 20, height: 100, isNegative: false };
  // From the baseline at 150 down to the value at 180
  const below = { x: 10, y: 150, width: 20, height: 30, isNegative: true };

  it('centers the head on the value, and the line under it', () => {
    const { head, stem } = lollipopParts(above, 8);
    expect(head).toEqual({ x: 20, y: 50 });
    expect(stem).toEqual({ x: 20, from: 150, to: 50 });
  });

  it('puts the head of a negative value at the bottom', () => {
    const { head, stem } = lollipopParts(below, 8);
    expect(head).toEqual({ x: 20, y: 180 });
    expect(stem).toEqual({ x: 20, from: 150, to: 180 });
  });

  it('takes the pointer as widely as a bar, and over all of the head', () => {
    expect(lollipopParts(above, 8).area).toEqual({ x: 10, y: 42, width: 20, height: 108 });
    expect(lollipopParts(below, 8).area).toEqual({ x: 10, y: 150, width: 20, height: 38 });
  });

  it('stops the line at the edge of an empty head, and never past the baseline', () => {
    expect(lollipopParts(above, 8, true).stem.to).toBe(58);
    expect(lollipopParts(below, 8, true).stem.to).toBe(172);
    expect(lollipopParts({ ...above, height: 1 }, 8, true).stem).toEqual({ x: 20, from: 51, to: 51 });
  });
});

describe('lollipopHeadRadius', () => {
  it('is a multiple of the symbol radius', () => {
    expect(lollipopHeadRadius(6, 1.5, 5)).toBe(9);
  });

  it('keeps the head wider than a thick line', () => {
    expect(lollipopHeadRadius(3, 1, 8) * 2).toBeGreaterThan(8);
  });
});

describe('lollipopGroupGap', () => {
  it('is the setting with one lollipop to a group', () => {
    expect(lollipopGroupGap(600, 10, 1, 5)).toBe(5);
  });

  it("is one lollipop's space with several, side by side", () => {
    // 60 for each group: two lollipops and a gap, 20 each
    expect(lollipopGroupGap(600, 10, 2, 5)).toBe(20);
  });

  it('is never less than the setting', () => {
    expect(lollipopGroupGap(100, 10, 4, 5)).toBe(5);
  });
});
