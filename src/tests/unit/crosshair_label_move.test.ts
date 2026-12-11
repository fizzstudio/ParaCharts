// CROSSHAIR LABEL PLACEMENT: moveCrosshairLabel() (lib/common/utils.ts)
// moves a crosshair value label to an edge of the plot, outside it or just
// inside. It only reads the label's grid size and moves its grid and box,
// so a small stand-in object is enough.
import { describe, it, expect } from 'vitest';
import { moveCrosshairLabel } from '../../../lib/common/utils';
import type { Popup } from '../../../lib/view/popup';

const PLOT_WIDTH = 400;
const PLOT_HEIGHT = 300;
// A label 40 wide and 20 high
const WIDTH = 40;
const HEIGHT = 20;

/** An x-value label as the crosshair builders make it: at the bottom edge, at x. */
function xLabel(x: number) {
  // The popup puts its top at the edge minus its height
  const grid = { x: x - WIDTH / 2, y: PLOT_HEIGHT - HEIGHT, width: WIDTH, height: HEIGHT };
  return { grid, box: { x: grid.x, y: grid.y + HEIGHT } };
}

/** A y-value label as the builders make it: at the left edge, at y. */
function yLabel(y: number) {
  const grid = { x: -WIDTH / 2, y, width: WIDTH, height: HEIGHT };
  return { grid, box: { x: grid.x, y: grid.y + HEIGHT } };
}

const move = (label: ReturnType<typeof xLabel>, edge: 'top' | 'bottom' | 'left' | 'right', outside: boolean) =>
  moveCrosshairLabel(label as unknown as Popup, edge, outside, PLOT_WIDTH, PLOT_HEIGHT);

describe('moveCrosshairLabel', () => {
  it('puts an x-value label below the plot, outside, 11px away, as vertAdjust() did', () => {
    const label = xLabel(100);
    move(label, 'bottom', true);
    expect(label.grid.y).toBe(PLOT_HEIGHT + 11);
    // Its box moves with it, and it stays on its line
    expect(label.box.y).toBe(label.grid.y + HEIGHT);
    expect(label.grid.x).toBe(100 - WIDTH / 2);
  });

  it('puts an x-value label just inside the bottom edge', () => {
    const label = xLabel(100);
    move(label, 'bottom', false);
    expect(label.grid.y + HEIGHT).toBe(PLOT_HEIGHT - 11);
  });

  it('puts an x-value label above the plot, outside, or just inside the top edge', () => {
    const outside = xLabel(100);
    move(outside, 'top', true);
    expect(outside.grid.y + HEIGHT).toBe(-11);
    const inside = xLabel(100);
    move(inside, 'top', false);
    expect(inside.grid.y).toBe(11);
  });

  it('puts a y-value label left of the plot, outside, 11px away, as horizAdjust() did, centered on its line', () => {
    const label = yLabel(150);
    move(label, 'left', true);
    expect(label.grid.x + WIDTH).toBe(-11);
    expect(label.grid.y).toBe(150 - HEIGHT / 2);
    expect(label.box.x).toBe(label.grid.x);
  });

  it('puts a y-value label just inside the left or right edge', () => {
    const left = yLabel(150);
    move(left, 'left', false);
    expect(left.grid.x).toBe(11);
    const right = yLabel(150);
    move(right, 'right', false);
    expect(right.grid.x + WIDTH).toBe(PLOT_WIDTH - 11);
  });

  it('puts a y-value label right of the plot, outside', () => {
    const label = yLabel(150);
    move(label, 'right', true);
    expect(label.grid.x).toBe(PLOT_WIDTH + 11);
  });
});
