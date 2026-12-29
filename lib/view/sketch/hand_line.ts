// A HAND-DRAWN LINE, as a hand draws one: it drifts to one side on the way,
// and every so often strays a little and is brought back.

import { fixed } from '../../common/utils';
import type { SketchPoint, SketchStyle, StrayLimits } from './sketch';

// About how far a hand goes between corrections, in pixels
const REACH = 45;
// The same in a line that's drawn in halves, an uncertain one
// (uncertain_line.ts): a less steady hand, so that even a short one shows it
const HALF_REACH = 18;
// How far it strays by then, at a wobble of 1
const STRAY = 0.9;
// How much of its last stray is left
const LEFTOVER = 0.5;
// How far a line drifts, for the square root of its length: long lines drift
// further, but not by as much as they're longer
const DRIFT = 0.12;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/** Half of a line, for one that's drawn in two pieces */
export type LineHalf = 'first' | 'second';

/**
 * One stroke from `a` to `b`, as path data. It never strays past `limits`.
 * @param half - Only this half of it. With the same random numbers, the two
 *   halves join smoothly, wherever the line has strayed to by then.
 * @param side - Which side to drift to, so that two strokes don't cover each other
 */
export function stroke(
  a: SketchPoint, b: SketchPoint, style: SketchStyle, random: () => number, limits: StrayLimits, half?: LineHalf,
  side?: 1 | -1,
): string {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const [dx, dy] = length ? [(b.x - a.x) / length, (b.y - a.y) / length] : [1, 0];
  const either = () => random() * 2 - 1;

  const stray = Math.min(style.wobble * STRAY, length / 12);
  // To the side it's given, or either one by chance
  const lean = side ? side * (0.25 + random() * 0.35) : either();
  const drift = clamp(lean * style.wobble * style.bend * DRIFT * Math.sqrt(length), length / 10);

  // Where the hand is at each correction: how far along the line, and how
  // far off it
  const count = half ? 2 * Math.max(1, Math.round(length / HALF_REACH / 2)) : Math.max(2, Math.round(length / REACH));
  let off = 0;
  const joints = Array.from({ length: count + 1 }, (_, i) => {
    if (i === 0 || i === count) {
      // Along and across together, no further than the limit
      const slip = () => clamp(either() * stray, limits.ends * Math.SQRT1_2);
      return { along: length * i / count + slip(), off: slip() };
    }
    const t = (i + either() * 0.25) / count;
    off = off * LEFTOVER + either() * stray;
    return { along: length * t, off: clamp(off + drift * 4 * t * (1 - t), limits.middle) };
  });

  // The line's slope at each joint: level where it turns back, and otherwise
  // the gentler of the slopes on either side, so that the curve between two
  // joints never goes further out than they do
  const slopes = joints.slice(1).map((to, i) => (to.off - joints[i].off) / ((to.along - joints[i].along) || 1));
  const slopeAt = (i: number) => {
    const [before, after] = [slopes[i - 1] ?? slopes[i], slopes[i] ?? slopes[i - 1]];
    return before * after <= 0 ? 0 : Math.abs(before) < Math.abs(after) ? before : after;
  };
  const at = (along: number, across: number) =>
    fixed`${a.x + dx * along - dy * across},${a.y + dy * along + dx * across}`;
  const [first, last] = [half === 'second' ? count / 2 : 0, half === 'first' ? count / 2 : count];
  return `M${at(joints[first].along, joints[first].off)}` + joints.slice(first + 1, last + 1).map((to, piece) => {
    const i = first + piece;
    const from = joints[i];
    const third = (to.along - from.along) / 3;
    return `C${at(from.along + third, from.off + slopeAt(i) * third)}`
      + ` ${at(to.along - third, to.off - slopeAt(i + 1) * third)} ${at(to.along, to.off)}`;
  }).join('');
}
