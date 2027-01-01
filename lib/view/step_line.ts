// STEP LINES: where the pointer is on a line whose values hold until the next
// datapoint ("step after"). Kept apart from the views so it can be unit-tested.

/** How near the plot's right edge the pointer reaches the last datapoint, in pixels */
export const LAST_POINT_REACH = 20;

/**
 * The index of the datapoint whose value holds at `x`, for `count` datapoints
 * `stepWidth` pixels apart, the first at 0.
 *
 * The last datapoint's value has no width (its line only goes up or down), so
 * the pointer reaches it from a little before it: LAST_POINT_REACH, but never
 * more than half of the step.
 */
export function stepIndexAt(x: number, stepWidth: number, count: number): number {
  const last = count - 1;
  if (last < 1) {
    return 0;
  }
  if (last * stepWidth - x <= Math.min(LAST_POINT_REACH, stepWidth / 2)) {
    return last;
  }
  return Math.max(0, Math.floor(x / stepWidth));
}

/**
 * The corners of a step line through `points`: each value holds until the next
 * point, then the line jumps
 */
export function stepCorners(points: readonly { x: number, y: number }[]): { x: number, y: number }[] {
  return points.flatMap(({ x, y }, i) =>
    i ? [{ x, y: points[i - 1].y }, { x, y }] : [{ x, y }]);
}
