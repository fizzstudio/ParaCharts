// CROSSHAIR LABEL SIDES: which plot edges a crosshair's value labels go on
// (lib/view/crosshair_label_sides.ts).
import { describe, it, expect } from 'vitest';
import { crosshairLabelSides } from '../../../../lib/view/crosshair_label_sides';

describe('crosshairLabelSides', () => {
  it('\'axis\' with the axes where they usually are: bottom and left, as before the setting', () => {
    expect(crosshairLabelSides('axis', 'south', 'west'))
      .toEqual({ top: false, bottom: true, left: true, right: false });
  });

  it('\'axis\' follows axes that have been moved', () => {
    expect(crosshairLabelSides('axis', 'north', 'east'))
      .toEqual({ top: true, bottom: false, left: false, right: true });
    expect(crosshairLabelSides('axis', 'north', 'west'))
      .toEqual({ top: true, bottom: false, left: true, right: false });
  });

  it('\'opposite\' takes the sides away from the axes', () => {
    expect(crosshairLabelSides('opposite', 'south', 'west'))
      .toEqual({ top: true, bottom: false, left: false, right: true });
    expect(crosshairLabelSides('opposite', 'north', 'east'))
      .toEqual({ top: false, bottom: true, left: true, right: false });
  });

  it('\'both\' labels all four edges, wherever the axes are', () => {
    for (const horiz of ['north', 'south'] as const) {
      for (const vert of ['east', 'west'] as const) {
        expect(crosshairLabelSides('both', horiz, vert))
          .toEqual({ top: true, bottom: true, left: true, right: true });
      }
    }
  });

  it('always labels exactly one of top and bottom, and one of left and right, except under \'both\'', () => {
    for (const side of ['axis', 'opposite'] as const) {
      for (const horiz of ['north', 'south'] as const) {
        for (const vert of ['east', 'west'] as const) {
          const sides = crosshairLabelSides(side, horiz, vert);
          expect(sides.top !== sides.bottom).toBe(true);
          expect(sides.left !== sides.right).toBe(true);
        }
      }
    }
  });
});
