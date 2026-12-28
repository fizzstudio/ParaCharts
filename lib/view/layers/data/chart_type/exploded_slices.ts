// WHICH SLICES ARE EXPLODED, moved out from a pie or donut: the explode
// setting, slice numbers from 0 joined by colons ("0:2"; '' for none).

/** The exploded slices' numbers, in order */
export function explodedSlices(setting: string): number[] {
  const slices = setting.split(':').map(slice => parseInt(slice)).filter(slice => slice >= 0);
  return [...new Set(slices)].sort((a, b) => a - b);
}

/** The setting with a slice exploded, or put back, and the others as they were */
export function withSlice(setting: string, slice: number, isExploded: boolean): string {
  const others = explodedSlices(setting).filter(other => other !== slice);
  return explodedSlices([...others, ...isExploded ? [slice] : []].join(':')).join(':');
}

/** A slice's place in the circle, in radians clockwise from 3 o'clock */
export interface SliceAngles {
  start: number;
  sweep: number;
}

/**
 * How much smaller to draw a pie, and the distance its exploded slices move
 * out, so that those slices stay inside the plot: 1 if they already do. The
 * pie is in the middle of the plot.
 */
export function explodedScale(
  exploded: readonly SliceAngles[], radius: number, distance: number, width: number, height: number,
): number {
  let scale = 1;
  for (const { start, sweep } of exploded) {
    // Right, down, left, and up
    [width, height, width, height].forEach((size, i) => {
      const side = i * Math.PI / 2;
      // How far round from the slice's start this side is
      const turn = 2 * Math.PI;
      const fromStart = (((side - start) % turn) + turn) % turn;
      const arcReach = fromStart <= sweep ? 1 : Math.max(Math.cos(start - side), Math.cos(start + sweep - side));
      const reach = distance * Math.cos(start + sweep / 2 - side) + radius * arcReach;
      if (reach > 0) scale = Math.min(scale, size / 2 / reach);
    });
  }
  return scale;
}
