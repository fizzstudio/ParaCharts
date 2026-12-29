// HOW ESTIMATED AND PROJECTED PARTS OF A LINE ARE DRAWN: the stretches with
// such a value at either end (point_status.ts). The rest is solid.
//
// - estimated: dashed
// - projected: sketchy. Where that wouldn't set it apart, since the whole
//   line is sketched, or none of it can be (low vision and tactile modes),
//   it's dotted. Later ones are sketchier (projected_style.ts).
//
// Bars are done the same way (uncertain_bar.ts).

import type { PointStatus, UncertainStatus } from '../../common/point_status';
import type { Config } from '../../config/config_types';
import type { LineStroke } from '../shape/path';
import type { LineHalf } from './hand_line';
import { projectedStyle } from './projected_style';
import type { SketchStyle } from './sketch';
import { sketchStyle } from './sketch_style';

// The most a sketchy line's width can be, in pixels: Sketchbook's. In a
// thicker one, the wobble and the two strokes don't show.
const SKETCHED_WIDTH = 2;
// The least it wobbles and bends, to look different from the plain line
// before it. (Lines wander less than this in Sketchbook.)
const LEAST = { wobble: 4, bend: 1 };
// In Sketchbook, the dots already set it apart
const LEAST_DOTTED = { wobble: 0, bend: 0 };
// The least a dot's width can be: smaller ones look like a faint line
const MIN_DOT = 3;

/** The status of the line between two points. One that leads to a projected value is projected: it goes into the future. */
export function lineStatus(...ends: PointStatus[]): PointStatus {
  return ends.includes('projected') ? 'projected' : ends.includes('estimated') ? 'estimated' : 'observed';
}

/**
 * Dashes that fit half of a line between two points, which is drawn in two
 * halves. Half a dash is at the point, and half a gap is in the middle, so the
 * dashes run on evenly, and none is cut in two where the halves meet.
 */
export function dashesFor(length: number, width: number, half: LineHalf): LineStroke {
  // As they look, with their round ends
  const [dashLook, gapLook] = [Math.max(8, width * 2.5) - 2, Math.max(5, width * 1.5)];
  const count = Math.max(0, Math.round(length / (dashLook + gapLook) - 0.5)) + 0.5;
  const period = length / count;
  // The round ends add the line's width to a dash, and take it from the gap
  const dash = Math.max(0, period * dashLook / (dashLook + gapLook) - width);
  const gap = period - dash;
  return {
    dashes: [dash, gap],
    // The second half starts in the middle
    dashOffset: half === 'first' ? dash / 2 : dash + gap / 2,
    cap: 'round',
  };
}

/** Round dots that fit half of a line, with half a gap at each end */
export function dotsFor(length: number, width: number): LineStroke {
  const dot = Math.max(MIN_DOT, width);
  const gap = length / Math.max(1, Math.round(length / (dot * 2)));
  // A dash of no length, with round ends
  return { width: dot, dashes: [0, gap], dashOffset: gap / 2, cap: 'round' };
}

/**
 * How to draw an estimated or projected piece of a line.
 * @param width - The chart's line width
 * @param length - The piece's length, in pixels
 * @param half - Which half of the line between two points it is
 * @param step - For a projected piece, how many projections in a row are before the one it leads to
 */
export function uncertainLine(config: Config, width: number, length: number, status: UncertainStatus, half: LineHalf, step = 0): { style: SketchStyle | null; stroke: LineStroke } {
  const sketched = sketchStyle(config);
  // One stroke of dashes or dots, since two would blur
  const style = sketched && { ...sketched, isDoubleStroke: false };
  if (status === 'estimated') return { style, stroke: dashesFor(length, width, half) };
  if (sketched || config.ui.isLowVisionModeEnabled || config.chart.isTactileEnabled) {
    return { style: style && projectedStyle(style, LEAST_DOTTED, step), stroke: dotsFor(length, width) };
  }
  return {
    style: projectedStyle(config.sketching, LEAST, step),
    stroke: { width: Math.min(width, SKETCHED_WIDTH) },
  };
}
