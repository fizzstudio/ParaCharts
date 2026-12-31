// LOLLIPOPS: where the parts of one go, and how far apart groups of them are.
// Kept apart from the views so it can be unit-tested.

/** The space for one lollipop: where a bar with its value would be drawn */
export interface LollipopSpace {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Below the baseline, with its head at the bottom */
  isNegative: boolean;
}

export interface LollipopParts {
  /** The middle of the head, exactly at the value */
  head: { x: number; y: number };
  /** The line, from the baseline to the head */
  stem: { x: number; from: number; to: number };
  /** The area that takes the pointer: as wide as a bar, and all of the head */
  area: { x: number; y: number; width: number; height: number };
}

/**
 * Lay out one lollipop. With `isHeadEmpty`, the line stops at the head's edge,
 * since it would show through.
 */
export function lollipopParts(space: LollipopSpace, headRadius: number, isHeadEmpty = false): LollipopParts {
  const { x, y, width, height, isNegative } = space;
  const center = x + width / 2;
  const valueY = isNegative ? y + height : y;
  const baseY = isNegative ? y : y + height;
  const inset = isHeadEmpty ? Math.min(headRadius, height) : 0;
  return {
    head: { x: center, y: valueY },
    stem: { x: center, from: baseY, to: isNegative ? valueY - inset : valueY + inset },
    area: { x, y: isNegative ? y : y - headRadius, width, height: height + headRadius },
  };
}

/** A head's radius: `scale` times the chart's symbols', and always wider than the line */
export function lollipopHeadRadius(symbolRadius: number, scale: number, lineWidth: number): number {
  return Math.max(symbolRadius * scale, lineWidth * 1.25);
}

/**
 * The gap between groups of lollipops. Side by side, that's at least the space
 * one lollipop has, so that each group can be told from the next.
 */
export function lollipopGroupGap(
  plotWidth: number, numGroups: number, numPerGroup: number, smallest: number
): number {
  return numPerGroup > 1
    ? Math.max(smallest, plotWidth / numGroups / (numPerGroup + 1))
    : smallest;
}

/** The smallest a head's radius gets, in pixels, however little room there is */
export const MIN_HEAD_RADIUS = 3;

/** How wide a line that several series share is, as a part of their own lines' width */
const SHARED_LINE_SCALE = 0.4;

/**
 * A head's radius and a line's width where each lollipop has `room` pixels
 * across. Both shrink together, so that heads don't cover their neighbors (the
 * widest symbols are wider than a circle of that radius).
 */
export function fitLollipop(
  headRadius: number, lineWidth: number, room: number
): { headRadius: number, lineWidth: number } {
  const scale = Math.min(1, Math.max(MIN_HEAD_RADIUS, room * 0.4) / headRadius);
  return { headRadius: headRadius * scale, lineWidth: Math.max(1, lineWidth * scale) };
}

/** The width of a line that several series share: thin, since the heads are what counts */
export function sharedLineWidth(lineWidth: number): number {
  return Math.max(1, lineWidth * SHARED_LINE_SCALE);
}

/**
 * The part of a shared line, from `top` to `bottom`, where the pointer is on
 * the head at `y`: halfway to the heads above and below it. The outermost ones
 * reach past their own edge, and to the baseline if there's no head on the way.
 */
export function sharedSpan(
  y: number, otherYs: readonly number[], headRadius: number, baseY: number
): { top: number, bottom: number } {
  const above = otherYs.filter(other => other < y);
  const below = otherYs.filter(other => other > y);
  return {
    top: above.length ? (y + Math.max(...above)) / 2 : Math.min(y - headRadius, baseY),
    bottom: below.length ? (y + Math.min(...below)) / 2 : Math.max(y + headRadius, baseY),
  };
}
