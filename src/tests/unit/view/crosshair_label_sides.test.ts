// CROSSHAIR LABEL SIDES: which plot edges a crosshair's value labels go on
// (lib/view/crosshair_label_sides.ts).
import { describe, it, expect } from 'vitest';
import { crosshairLabelSides, roomAroundPlot } from '../../../../lib/view/crosshair_label_sides';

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

describe('roomAroundPlot', () => {
  it('measures from each edge of the plot to the edge of the SVG', () => {
    // A 400 x 300 plot at (60, 40) in a 500 x 400 SVG
    expect(roomAroundPlot({ x: 60, y: 40, width: 400, height: 300 }, { width: 500, height: 400 }))
      .toEqual({ top: 40, bottom: 60, left: 60, right: 40 });
  });

  it('gives no room on an edge where the plot reaches the SVG\'s edge', () => {
    expect(roomAroundPlot({ x: 60, y: 0, width: 440, height: 300 }, { width: 500, height: 400 }))
      .toEqual({ top: 0, bottom: 100, left: 60, right: 0 });
  });
});
