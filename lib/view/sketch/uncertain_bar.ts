// HOW ESTIMATED AND PROJECTED BARS ARE DRAWN (point_status.ts). An observed
// value's bar is solid. They can be told apart without color:
//
// - estimated: even diagonal lines, with a dashed outline, in every style
// - projected: sketched and hatched. Where that wouldn't set it apart, since
//   every bar is sketched, or none can be (low vision and tactile modes), it
//   has a different pattern, and a dotted outline. Later ones are sketchier
//   (projected_style.ts).
//
// Lines are done the same way (uncertain_line.ts).

import type { UncertainStatus } from '../../common/point_status';
import type { Config } from '../../config/config_types';
import { projectedStyle } from './projected_style';
import type { SketchFill, SketchStyle } from './sketch';
import { sketchStyle } from './sketch_style';

// Straight, even diagonal lines: the same as the pattern palette's first
// pattern, 'diagonal' (colors.ts), whose tiles are 6 pixels wide. That one's
// colors are fixed; these lines are in the bar's own color, and change with it
// when it's visited.
const RULED = {
  wobble: 0,
  bend: 0,
  isDoubleStroke: false,
  cornerOverdraw: 0,
  fillStyle: 'hatching',
  hatchGap: 6 / Math.SQRT2,
  hatchWidth: 1.4,
} as const satisfies SketchStyle;
// The same, both ways. Farther apart, so that it isn't darker.
const RULED_ACROSS = { ...RULED, fillStyle: 'crossHatch', hatchGap: 10 / Math.SQRT2 } as const satisfies SketchStyle;

// The least a projected bar wobbles and bends: more than Sketchbook's do, but
// less than a line, since its hatching and four sides also look sketchy
const LEAST = { wobble: 2, bend: 1 };

// How far inside a projected bar the second stroke of its value edge may
// wander, in pixels. The first is always exactly at the value. It's further
// than on other sketched bars (EDGE_UNDER in sketch.ts), to say that the value
// isn't known exactly. It isn't a measure of how uncertain the value is, and
// has to be too small to be taken for a range.
const PROJECTED_UNDER = 3;

export interface BarTreatment {
  style: SketchStyle;
  outline: 'plain' | 'dashed' | 'dotted';
  /** How far inside the bar its value edge's second stroke may wander, if it's not the usual */
  edgeUnder?: number;
  /** Whether its lines are straight and even, not sketched */
  isRuled: boolean;
}

/** @param step - For a projected bar, how many projections in a row are before it */
export function uncertainBar(config: Config, status: UncertainStatus, step = 0): BarTreatment {
  if (status === 'estimated') return { style: RULED, outline: 'dashed', isRuled: true };
  if (config.ui.isLowVisionModeEnabled || config.chart.isTactileEnabled) {
    return { style: RULED_ACROSS, outline: 'dotted', isRuled: true };
  }
  const { fillStyle } = config.sketching;
  const style = projectedStyle(config.sketching, LEAST, step);
  if (sketchStyle(config)) {
    // Not the other bars' fill, and more open, so that it isn't darker. One
    // line of dots, since two would blur.
    const other: SketchFill = fillStyle === 'crossHatch' ? 'zigzag' : 'crossHatch';
    return { style: { ...style, fillStyle: other, hatchGap: config.sketching.hatchGap * 1.5, isDoubleStroke: false }, outline: 'dotted', isRuled: false };
  }
  // Never a solid fill, or none, so that it looks different from a solid bar
  const hatched: SketchFill = fillStyle === 'solid' || fillStyle === 'none' ? 'hatching' : fillStyle;
  return { style: { ...style, fillStyle: hatched }, outline: 'plain', edgeUnder: PROJECTED_UNDER, isRuled: false };
}
