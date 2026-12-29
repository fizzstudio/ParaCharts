// HOW SKETCHY A PROJECTION IS, for bars and lines alike: enough to look
// different from the plain ones, and a little more for each one after the
// first, since the further ahead, the less is known.

import type { SketchStyle } from './sketch';

// How much more each projection wobbles and bends than the one before
const GROWTH = 0.2;
// After this many, they stay the same: any more, and they're hard to read
const MOST_STEPS = 4;

/**
 * A projection's sketching settings.
 * @param least - The least the first projection wobbles and bends. The reader's own settings can be more.
 * @param step - How many projections in a row are before it (projectionStep() in point_status.ts)
 */
export function projectedStyle(sketching: SketchStyle, least: { wobble: number; bend: number }, step: number): SketchStyle {
  const growth = 1 + GROWTH * Math.min(step, MOST_STEPS);
  return {
    ...sketching,
    wobble: Math.max(sketching.wobble, least.wobble) * growth,
    bend: Math.max(sketching.bend, least.bend) * growth,
  };
}
