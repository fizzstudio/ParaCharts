/* ParaCharts: Areas
Copyright (C) 2026 Fizz Studio

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.*/

/** A place along the edges of an area. `index` counts datapoints, and can be between two. */
export interface AreaCorner {
  index: number;
  /** The edge toward zero: zero itself, or the area below */
  inner: number;
  /** The edge away from zero, which is where the line goes */
  outer: number;
}

/** A part of an area that's all on one side of zero */
export type AreaRun = AreaCorner[];

/**
 * Stack areas. Positive values are stacked up from zero, and negative ones
 * down from it, so that neither covers the other.
 *
 * A value can go through zero between two datapoints. There, its area ends,
 * and starts again on the other side, in a new run. Areas further from zero
 * bend there, because it's no longer under them.
 * @param series - Each series' values, starting with the one nearest zero
 */
export function stackAreas(series: readonly (readonly number[])[]): AreaRun[][] {
  const count = series[0]?.length ?? 0;
  const valueAt = (values: readonly number[], index: number) => {
    const before = Math.floor(index);
    return index === before
      ? values[index]
      : values[before] + (values[before + 1] - values[before]) * (index - before);
  };
  // Every datapoint, and everywhere that a series goes through zero
  const places = new Set(Array.from({ length: count }, (_, i) => i));
  for (const values of series) {
    for (let i = 0; i < count - 1; i++) {
      if (values[i] * values[i + 1] < 0) places.add(i + values[i] / (values[i] - values[i + 1]));
    }
  }
  const indices = [...places].sort((a, b) => a - b);
  const runs: AreaRun[][] = series.map(() => []);
  // Zero is on the side that the series was on, or will be on
  const sides = series.map(values => Math.sign(values.find(value => value !== 0) ?? 1));
  for (let i = 0; i < indices.length - 1; i++) {
    const [start, end] = [indices[i], indices[i + 1]];
    const sums = { [1]: [0, 0], [-1]: [0, 0] } as Record<number, number[]>;
    series.forEach((values, s) => {
      const side = Math.sign(valueAt(values, (start + end) / 2)) || sides[s];
      const isNewRun = !runs[s].length || side !== sides[s];
      sides[s] = side;
      const [from, to] = [start, end].map((index, e) => {
        const inner = sums[side][e];
        sums[side][e] += valueAt(values, index);
        return { index, inner, outer: sums[side][e] };
      });
      if (isNewRun) runs[s].push([from, to]);
      else runs[s].at(-1)!.push(to);
    });
  }
  return runs;
}

/** A run's edges at `index`, or null if it isn't there */
export function cornerAt(run: AreaRun, index: number): AreaCorner | null {
  const next = run.findIndex(corner => corner.index >= index);
  if (next < 0 || (next === 0 && run[0].index > index)) return null;
  const to = run[next];
  if (to.index === index) return to;
  const from = run[next - 1];
  const t = (index - from.index) / (to.index - from.index);
  return {
    index,
    inner: from.inner + (to.inner - from.inner) * t,
    outer: from.outer + (to.outer - from.outer) * t,
  };
}

/** The corners from `start` to `end`, which can be in more than one run */
export function cornersBetween(runs: readonly AreaRun[], start: number, end: number): AreaCorner[] {
  return runs.flatMap(run => {
    const from = Math.max(start, run[0].index);
    const to = Math.min(end, run.at(-1)!.index);
    return from < to
      ? [cornerAt(run, from)!, ...run.filter(({ index }) => index > from && index < to), cornerAt(run, to)!]
      : [];
  });
}
