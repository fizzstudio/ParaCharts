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
