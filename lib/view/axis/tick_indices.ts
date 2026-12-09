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
  /** Ticks fall between categories (bar and column charts), so there's one more */
  isXIntertick: boolean;
  /** Ticks are offset half an interval onto the categories (ticks.isOnDatapoint) */
  isOnDatapoint: boolean;
  /** The vertical axis is on the east side, so index 0 is the right edge */
  isOrthoEast: boolean;
  /** grid.isDrawVertAxisOppositeLine */
  isDrawOppositeLine: boolean;
}

/**
 * The tick positions (0 is the vertical axis's side) that get a tick mark.
 * The tick at the origin is always drawn, as on the vertical axis: when the
 * vertical axis line is drawn, it covers the tick (same 2px width, drawn
 * after the tick strip); when it isn't, the origin isn't left bare. The
 * first position is left out only when ticks are offset onto the
 * categories, where position 0 falls half an interval outside the plot.
 */
export function horizTickIndices(options: HorizTickIndexOptions): number[] {
  let indices = mapn(options.tickCount + (options.isXIntertick ? 1 : 0), i => i)
    .filter(i => i % options.tickStep === 0);
  // KNOWN ISSUE (unchanged here): with the vertical axis on the west, this
  // drops a tick from the axis side, not the far side the "opposite line"
  // would cover. The setting defaults to true, so this doesn't normally run.
  if (!options.isDrawOppositeLine) {
    indices = options.isOrthoEast
      ? indices.slice(0, -1)
      : indices.slice(1);
  }
  if (options.isOnDatapoint && options.isXIntertick) {
    indices = indices.slice(1);
  }
  return indices;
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
