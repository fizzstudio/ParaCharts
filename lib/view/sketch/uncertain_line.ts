// THE UNCERTAIN PART OF A LINE: a stretch with an estimated or projected value
// at either end (point_status.ts). It's sketched, and dashed where a sketchy
// look doesn't set it apart, as bars are: if the whole line is sketched, or
// in low vision and tactile modes, where nothing is.

import type { Config } from '../../config/config_types';
import type { PointStatus } from '../../common/point_status';
import type { LineStroke } from '../shape/path';
import type { SketchStyle } from './sketch';
import { sketchStyle, uncertainStyle } from './sketch_style';

// The most a sketched line's width can be, in pixels: Sketchbook's. In a
// thicker one, the wobble and the two strokes don't show.
const SKETCHED_WIDTH = 2;
// The least it wobbles and bends in a chart that isn't sketched, where it has
// to look different from the plain line before it. Lines wander less than
// this in Sketchbook, where the dashes tell it apart. An estimate, which is
// more certain, wobbles less than a projection. That's only a hint: what tells
// the two apart is the words, in popups, announcements, and the data table.
const MIN_WOBBLE = { estimated: 2.5, projected: 4 };
const MIN_BEND = 1;

export type UncertainStatus = Exclude<PointStatus, 'actual'>;

/** The status of the line between two points: the less certain of theirs */
export function lineStatus(...ends: PointStatus[]): PointStatus {
  return ends.includes('projected') ? 'projected' : ends.includes('estimated') ? 'estimated' : 'actual';
}

/**
 * Dashes that fit a piece of a line, which starts and ends with half a dash.
 * A line is drawn in two pieces between each pair of points, so the halves
 * join up, and the dashes run on evenly. For flat ends (butt caps).
 */
export function dashesFor(length: number, width: number): LineStroke {
  const [dash, gap] = [Math.max(8, width * 2.5), Math.max(5, width * 1.5)];
  const count = Math.max(1, Math.round(length / (dash + gap)));
  const scale = length / count / (dash + gap);
  return { dashes: [dash * scale, gap * scale], dashOffset: dash * scale / 2, cap: 'butt' };
}

/**
 * How to draw an uncertain piece of a line.
 * @param width - The chart's line width
 * @param length - The piece's length, in pixels
 * @param status - How certain it is
 */
export function uncertainLine(config: Config, width: number, length: number, status: UncertainStatus): { style: SketchStyle | null; stroke: LineStroke } {
  // Low vision mode's style is for filling shapes, not for lines
  const style = config.ui.isLowVisionModeEnabled ? null : uncertainStyle(config);
  if (!style) return { style, stroke: dashesFor(length, width) };
  const sketched = Math.min(width, SKETCHED_WIDTH);
  if (sketchStyle(config)) return { style, stroke: { width: sketched, ...dashesFor(length, sketched) } };
  const [wobble, bend] = [Math.max(style.wobble, MIN_WOBBLE[status]), Math.max(style.bend, MIN_BEND)];
  return { style: { ...style, wobble, bend }, stroke: { width: sketched } };
}
