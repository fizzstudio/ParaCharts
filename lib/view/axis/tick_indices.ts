/* ParaCharts: Tick Indices
Copyright (C) 2025 Fizz Studio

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

// TICK INDICES: which of the horizontal axis's tick positions get a tick
// mark (and a vertical gridline). Kept apart from HorizTickStrip so it can
// be tested without drawing anything.

import { mapn } from '@fizz/chartsignal-internal';

export interface HorizTickIndexOptions {
  /** The number of tick labels */
  tickCount: number;
  /** Draw every `tickStep`th tick */
  tickStep: number;
  /** The categories are bands (vertical bar charts), not points */
  isXIntertick: boolean;
  /**
   * With bands: a tick at the middle of each band (ticks.isOnDatapoint),
   * rather than at the boundaries between them
   */
  isOnDatapoint: boolean;
  /** The vertical axis is on the east side, so index 0 is the right edge */
  isOrthoEast: boolean;
  /** grid.isDrawVertAxisOppositeLine */
  isDrawOppositeLine: boolean;
}

/**
 * The tick positions (0 is the vertical axis's side) that get a tick mark,
 * as on the vertical axis: tick, label and category share an index.
 * - Points (line charts and the like): one position per label, 0 at the
 *   origin. That tick is always drawn; when the vertical axis line is drawn,
 *   it covers the tick (same 2px width, drawn after the tick strip).
 * - Bands with ticks on them: one position per band, 0 at the first band's
 *   middle (horizTickXs() places them).
 * - Bands with ticks between them: one more position than bands, the
 *   boundaries, 0 at the origin.
 */
export function horizTickIndices(options: HorizTickIndexOptions): number[] {
  const isBoundaries = options.isXIntertick && !options.isOnDatapoint;
  let indices = mapn(options.tickCount + (isBoundaries ? 1 : 0), i => i)
    .filter(i => i % options.tickStep === 0);
  // KNOWN ISSUE (unchanged here): with the vertical axis on the west, this
  // drops a tick from the axis side, not the far side the "opposite line"
  // would cover. The setting defaults to true, so this doesn't normally run.
  if (!options.isDrawOppositeLine) {
    indices = options.isOrthoEast
      ? indices.slice(0, -1)
      : indices.slice(1);
  }
  return indices;
}

/**
 * Where each tick position goes, from the vertical axis's side: at
 * `position × interval` on points and boundaries, and half an interval
 * further, in the band's middle, with ticks on bands (`isOnBands`). With
 * the vertical axis on the east, measured from the right edge, `width`.
 * Before, ticks on bands were placed half an interval back from the
 * boundary after them, and only on the west: on the east they sat on the
 * boundaries.
 */
export function horizTickXs(indices: readonly number[], interval: number, width: number,
  isOrthoEast: boolean, isOnBands: boolean): number[] {
  const offset = isOnBands ? interval / 2 : 0;
  return indices.map(i => isOrthoEast
    ? width - (i * interval + offset)
    : i * interval + offset);
}

/** grid.zeroLineEmphasis: when the zero gridline is emphasized */
export type ZeroLineEmphasis = 'inside' | 'always' | 'never';

/**
 * Whether the gridline at tick `position` is drawn as the zero line
 * (emphasized: darker and thicker), by grid.zeroLineEmphasis: 'inside'
 * (the default), only when zero falls inside the plot, since a zero line on
 * the axis lies under the axis line, which marks it; 'always'; or 'never'.
 * `zeroPosition` is the zero label's tick position (-1 if none);
 * `axisPosition` is the position on the axis line's side.
 */
export function isEmphasizedZero(position: number, zeroPosition: number, axisPosition: number,
  emphasis: ZeroLineEmphasis = 'inside'): boolean {
  if (emphasis === 'never' || zeroPosition < 0 || position !== zeroPosition) return false;
  return emphasis === 'always' || position !== axisPosition;
}

/**
 * Where a tick mark starts, across the axis: `axisPosition` (the tick
 * strip's edge on the axis side, where the gridlines start) moved
 * `offsetGap` further out, the way the tick points (`pointsBack`: toward
 * smaller coordinates, as for a north or west axis), so the gap is between
 * the axis line and the tick's near end (axis.*.ticks.offsetGap).
 */
export function tickMarkStart(axisPosition: number, offsetGap: number, pointsBack: boolean): number {
  return pointsBack ? axisPosition - offsetGap : axisPosition + offsetGap;
}

/**
 * A gridline width setting (grid.horizStrokeWidth, grid.vertStrokeWidth):
 * one width, or two, at rest and while hovered, separated by a space or a
 * comma ('1', '0 2', '1, 6'). One width serves both. Anything that isn't
 * one or two non-negative numbers gives `fallback` for both.
 */
export function parseStrokeWidths(text: string, fallback = 1): { rest: number; hover: number } {
  const tokens = text.trim().split(/[\s,]+/).filter(token => token !== '');
  const widths = tokens.map(Number);
  if (!widths.length || widths.length > 2 || widths.some(width => !Number.isFinite(width) || width < 0)) {
    return { rest: fallback, hover: fallback };
  }
  return { rest: widths[0], hover: widths[1] ?? widths[0] };
}

/**
 * The index into `positions` nearest `position`, if it's within
 * `maxDistance`; otherwise -1. Used to find the gridline a tick label
 * stands for, by where they are rather than by their indices, which don't
 * always match (they count from opposite ends on a vertical axis).
 */
export function nearestIndex(positions: readonly number[], position: number, maxDistance: number): number {
  let best = -1;
  let bestDistance = Infinity;
  positions.forEach((candidate, i) => {
    const distance = Math.abs(candidate - position);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return bestDistance <= maxDistance ? best : -1;
}

/**
 * Whether gridlines with this width setting are drawn at all: unless both
 * widths are 0. (There's no separate switch: grid.horizStrokeWidth or
 * grid.vertStrokeWidth '0' turns that direction off; '0 2' draws them, at
 * 0 until hovered.)
 */
export function isGridlineDrawn(setting: string): boolean {
  const { rest, hover } = parseStrokeWidths(setting);
  return rest > 0 || hover > 0;
}
