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
