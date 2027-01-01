/* ParaCharts: Value Labels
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

// VALUE LABELS: which labels a value axis shows at rest (axis.valueLabels),
// and the longer range that gives it a middle one. Kept apart from the axis
// classes so it can be tested without drawing anything.

import { Decimal } from 'decimal.js';
import { type AxisRangeInfo } from '../../chart_types/plane_chart';

/** axis.valueLabels: which labels a value axis shows at rest */
export type ValueLabels = 'all' | 'endsAndMiddle' | 'ends';

/** The labels that a value axis shows at rest */
export interface RestingLabels {
  /** Counting from the lowest */
  indices: number[];
  /** Whether one of them is a zero between the two ends */
  isZeroInside: boolean;
}

/** How many labels an axis with this range has */
export function labelCount({ interval, step }: AxisRangeInfo): number {
  return Math.round((interval.end - interval.start) / step) + 1;
}

/** The index of zero's label, counting from the lowest, or -1 if it isn't between the two ends */
export function zeroInsideIndex({ interval, step }: AxisRangeInfo): number {
  return interval.start < 0 && interval.end > 0 ? Math.round(-interval.start / step) : -1;
}

/**
 * The range, one step longer if that's what it takes to have a middle label:
 * 0 to 90 becomes 0 to 100, with 50 in the middle. The step goes on the end
 * away from zero, so that a range of negative values doesn't pass zero. A
 * range with zero inside is unchanged, since zero takes the middle label's
 * place.
 * @param isStartSet - the lowest value is set (minYValue), so don't move it
 * @param isEndSet - the highest value is set (maxYValue), so don't move it
 */
export function extendForMiddleLabel(
  range: AxisRangeInfo, isStartSet = false, isEndSet = false
): AxisRangeInfo {
  const count = labelCount(range);
  if (!Number.isFinite(count) || count < 2 || count % 2 === 1 || zeroInsideIndex(range) >= 0) {
    return range;
  }
  const { interval: { start, end }, step } = range;
  const isNegative = end <= 0;
  if (isNegative ? isStartSet : isEndSet) return range;
  // Decimal, so that 0.7 plus 0.1 is 0.8
  return {
    interval: isNegative
      ? { start: new Decimal(start).sub(step).toNumber(), end }
      : { start, end: new Decimal(end).add(step).toNumber() },
    step
  };
}

/**
 * The labels shown at rest, or null for all of them. With an even number of
 * labels there's no middle one, so only the ends show.
 */
export function restingLabels(range: AxisRangeInfo, valueLabels: ValueLabels): RestingLabels | null {
  const count = labelCount(range);
  if (valueLabels === 'all' || !Number.isFinite(count) || count < 1) return null;
  const indices = new Set([0, count - 1]);
  const zero = zeroInsideIndex(range);
  if (zero >= 0) {
    indices.add(zero);
  } else if (valueLabels === 'endsAndMiddle' && count % 2 === 1) {
    indices.add((count - 1) / 2);
  }
  return { indices: [...indices].sort((a, b) => a - b), isZeroInside: zero >= 0 };
}

/** Where a label is along its axis */
export interface LabelSpan {
  index: number;
  start: number;
  end: number;
}

/**
 * The indices of the labels at rest that fit, at least `gap` apart. Some can
 * be too close on a very short axis, or when zero is next to an end. Zero
 * stays, and the end goes; a middle label goes, and the ends stay.
 */
export function labelsThatFit(spans: readonly LabelSpan[], gap: number, isZeroInside: boolean): number[] {
  const inOrder = [...spans].sort((a, b) => a.index - b.index);
  const ends = inOrder.length > 1 ? [inOrder[0], inOrder.at(-1)!] : inOrder;
  const between = inOrder.slice(1, -1);
  const kept: LabelSpan[] = [];
  for (const span of isZeroInside ? [...between, ...ends] : [...ends, ...between]) {
    if (kept.every(other => Math.round(Math.max(span.start - other.end, other.start - span.end)) >= gap)) {
      kept.push(span);
    }
  }
  return kept.map(span => span.index).sort((a, b) => a - b);
}

/**
 * The index of the label at tick position `position`. Ticks and labels can
 * count from opposite ends of the axis.
 */
export function labelIndexAtTick(position: number, count: number, isSameDirection: boolean): number {
  return isSameDirection ? position : count - 1 - position;
}
