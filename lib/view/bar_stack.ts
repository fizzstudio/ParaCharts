/* ParaCharts: Stacked Bars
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

/** Where a bar is, in pixels from the baseline outward: up or right if it's
 * positive, and down or left if it's negative */
export interface BarSpan {
  start: number;
  length: number;
}

/**
 * Lay out one of the bars in a stack. Positive values are stacked up from the
 * baseline, and negative ones down from it, so that neither covers the other.
 * @param lengths - All of the stack's values, in order from the baseline
 * @param index - Which of them to lay out
 * @param gap - The gap between bars, in pixels. It's taken from their lengths,
 * so that the stack ends at its total.
 * @param progress - How much is revealed, from 0 to 1
 */
export function barSpan(
  lengths: readonly number[], index: number, pxPerUnit: number, gap: number, progress = 1
): BarSpan {
  const isNegative = lengths[index] < 0;
  const isSameSide = (length: number) => (length < 0) === isNegative;
  const count = lengths.filter(isSameSide).length;
  const inner = lengths.slice(0, index).filter(isSameSide);
  const cut = (count - 1) * gap / count;
  return {
    start: inner.reduce((sum, length) => sum + Math.abs(length) * pxPerUnit - cut, 0) * progress
      + inner.length * gap,
    length: progress === 0 ? 0 : Math.max(1, Math.abs(lengths[index]) * pxPerUnit * progress - cut),
  };
}
