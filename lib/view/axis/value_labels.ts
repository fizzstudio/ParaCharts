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
// and the range and step that let it show them. Kept apart from the axis
// classes so it can be tested without drawing anything.

import { Decimal } from 'decimal.js';
import { type AxisRangeInfo } from '../../chart_types/plane_chart';
import { type AxisConfig } from '../../config/config_types';

/** axis.valueLabels: which labels a value axis shows at rest */
export type ValueLabels = AxisConfig['valueLabels'];

/**
 * How many equal parts the labels divide the axis into, in order of
 * preference. 'sparseOptimal' takes whichever needs the shorter extension,
 * and the middle if they need the same.
 */
const PARTS: Record<ValueLabels, readonly number[]> = {
  all: [],
  ends: [],
  endsAndMiddle: [2],
  endsAndThirds: [3],
  endsAndQuarters: [4],
  sparseOptimal: [2, 3],
};

/** The labels that a value axis shows at rest */
export interface RestingLabels {
  /** Counting from the lowest */
  indices: number[];
  /** The index of a zero between the two ends, or -1 */
  zeroIndex: number;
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
 * How many equal parts labels can divide this range into, of the numbers
 * that `valueLabels` allows, or 0 if none: each division needs a label, and a
 * zero inside must be at one of them.
 */
function partsThatFit(range: AxisRangeInfo, valueLabels: ValueLabels): number {
  const steps = labelCount(range) - 1;
  const zero = zeroInsideIndex(range);
  return PARTS[valueLabels].find(parts =>
    steps % parts === 0 && (zero < 0 || zero % (steps / parts) === 0)) ?? 0;
}

export interface FitOptions {
  /** axis.isExtendedForLabels: whether the range can get longer */
  isExtended?: boolean;
  /** The lowest value is set (minYValue), so don't move it */
  isStartFixed?: boolean;
  /** The highest value is set (maxYValue), so don't move it */
  isEndFixed?: boolean;
}

/**
 * The range and step that let an axis show the labels `valueLabels` asks for.
 * It's extended by as few steps as that takes: for a middle label, 0 to 90
 * becomes 0 to 100. For quarters, the step is halved if that helps: 0 to 100
 * in tens goes by fives, so that it has 25 and 75, and isn't extended to 120.
 *
 * The added steps go on the end away from zero, so that a range of negative
 * values doesn't pass zero. A range with zero inside isn't extended: if zero
 * isn't at one of the divisions, only it and the ends show.
 */
export function fitToLabels(range: AxisRangeInfo, valueLabels: ValueLabels,
  { isExtended = true, isStartFixed = false, isEndFixed = false }: FitOptions = {}
): AxisRangeInfo {
  const parts = PARTS[valueLabels];
  const count = labelCount(range);
  if (!parts.length || !Number.isFinite(count) || count < 2) return range;
  const { interval: { start, end }, step } = range;
  const isNegative = end <= 0;
  const isExtendable = isExtended && zeroInsideIndex(range) < 0 && !(isNegative ? isStartFixed : isEndFixed);
  // Quarters need up to 1 more step, with halves, and the others up to 2
  for (let added = 0; added <= (isExtendable ? 2 : 0); added++) {
    // Decimal, so that 0.7 plus 0.1 is 0.8
    const more = new Decimal(step).mul(added);
    const extended = {
      interval: isNegative
        ? { start: new Decimal(start).sub(more).toNumber(), end }
        : { start, end: new Decimal(end).add(more).toNumber() },
      step
    };
    if (partsThatFit(extended, valueLabels)) return extended;
    if (parts.includes(4)) {
      const halved = { ...extended, step: new Decimal(step).div(2).toNumber() };
      if (partsThatFit(halved, valueLabels)) return halved;
    }
  }
  return range;
}

/**
 * The labels shown at rest, or null for all of them. If the range can't be
 * divided as `valueLabels` asks (fitToLabels()), only the ends show, and a
 * zero inside.
 */
export function restingLabels(range: AxisRangeInfo, valueLabels: ValueLabels): RestingLabels | null {
  const count = labelCount(range);
  if (valueLabels === 'all' || !Number.isFinite(count) || count < 1) return null;
  const indices = new Set([0, count - 1]);
  const zeroIndex = zeroInsideIndex(range);
  if (zeroIndex >= 0) indices.add(zeroIndex);
  const parts = partsThatFit(range, valueLabels);
  for (let i = 1; i < parts; i++) {
    indices.add(i * (count - 1) / parts);
  }
  return { indices: [...indices].sort((a, b) => a - b), zeroIndex };
}

/** Where a label is along its axis */
export interface LabelSpan {
  index: number;
  start: number;
  end: number;
}

/** Whether two labels are at least `gap` apart */
export function isApart(span: LabelSpan, other: LabelSpan, gap: number): boolean {
  return Math.round(Math.max(span.start - other.end, other.start - span.end)) >= gap;
}

/**
 * The indices of the labels at rest that fit, at least `gap` apart. Some can
 * be too close on a very short axis, or when zero is next to an end. Zero
 * always stays, then the ends. The others stay only if they all fit, so that
 * the labels are evenly spaced; if they don't, the middle one may.
 */
export function labelsThatFit(spans: readonly LabelSpan[], gap: number, zeroIndex: number): number[] {
  const fits = (span: LabelSpan, others: readonly LabelSpan[]) =>
    others.every(other => other === span || isApart(span, other, gap));
  const inOrder = [...spans].sort((a, b) => a.index - b.index);
  const kept = inOrder.filter(span => span.index === zeroIndex);
  for (const end of new Set([inOrder[0], inOrder.at(-1)])) {
    if (end && !kept.includes(end) && fits(end, kept)) kept.push(end);
  }
  const between = inOrder.slice(1, -1).filter(span => span.index !== zeroIndex);
  if (between.every(span => fits(span, [...kept, ...between]))) {
    kept.push(...between);
  } else if (between.length % 2 === 1) {
    const middle = between[(between.length - 1) / 2];
    if (fits(middle, kept)) kept.push(middle);
  }
  return kept.map(span => span.index).sort((a, b) => a - b);
}

/** Whether two labels, by index, are too close to show together */
export type IsTooClose = (index: number, other: number) => boolean;

/**
 * Whether a label is hidden for now. One that isn't shown at rest is, unless
 * it's hovered or near a datapoint (labelsNear()). Any of them makes way for a
 * hovered one that's too close to it.
 */
export function isLabelHidden(index: number, resting: readonly number[], hovered: readonly number[],
  near: ReadonlyMap<number, number>, isTooClose: IsTooClose): boolean {
  if (hovered.includes(index)) return false;
  return !(resting.includes(index) || near.has(index)) || hovered.some(other => isTooClose(index, other));
}

export interface NearOptions {
  /** The labels shown at rest, which always stay */
  resting: readonly number[];
  isTooClose: IsTooClose;
  /** How faint the further label can get: 1 for no fading */
  minOpacity: number;
}

/**
 * The hidden labels to show near these values, by index, and how opaque each
 * is: for the lowest and the highest value, the labels just below and above,
 * or the one label that it's exactly at. Two, since the nearer one alone could
 * be mistaken for the value.
 *
 * The nearer one is solid, and the further one fades with its distance, from
 * solid when the value is halfway between them to `minOpacity`. When labels
 * are crowded, they're chosen from every second or third, and so on.
 */
export function labelsNear(values: readonly number[], range: AxisRangeInfo,
  { resting, isTooClose, minOpacity }: NearOptions): Map<number, number> {
  const count = labelCount(range);
  const indices = Array.from({ length: count }, (_, i) => i);
  // How far apart labels have to be, in steps, so that none are crowded
  let spacing = 1;
  while (spacing < count && indices.slice(spacing).some(i => isTooClose(i - spacing, i))) spacing++;

  const opacities = new Map<number, number>();
  const add = (index: number, opacity: number) =>
    opacities.set(index, Math.max(opacity, opacities.get(index) ?? 0));
  for (const value of values.length ? new Set([Math.min(...values), Math.max(...values)]) : []) {
    const place = (value - range.interval.start) / range.step;
    const nearest = Math.round(place);
    if (Math.abs(place - nearest) < 1e-6) {
      if (nearest >= 0 && nearest < count) add(nearest, 1);
      continue;
    }
    if (place < 0 || place > count - 1) continue;
    const below = Math.floor(place / spacing) * spacing;
    const above = Math.min(below + spacing, count - 1);
    for (const index of [below, above]) {
      // From 0, at the value, to 1, at the other label
      const distance = Math.abs(place - index) / (above - below);
      add(index, 1 - (1 - minOpacity) * Math.max(0, distance - 0.5) * 2);
    }
  }

  const near = new Map<number, number>();
  for (const [index, opacity] of [...opacities].sort((a, b) => b[1] - a[1])) {
    if (!resting.includes(index) && ![...resting, ...near.keys()].some(other => isTooClose(index, other))) {
      near.set(index, opacity);
    }
  }
  return near;
}

/**
 * Whether a pointer is over an axis's labels and tick marks, the `depth` of
 * the axis that's nearest the plot, rather than its title. All are measured
 * across the axis: from the left for a vertical one, and the top for a
 * horizontal one.
 */
export function isOverLabels(pointer: number, axisStart: number, axisSize: number, depth: number,
  plotStart: number): boolean {
  const start = axisStart < plotStart ? axisStart + axisSize - depth : axisStart;
  return pointer >= start && pointer <= start + depth;
}

/**
 * The tick position nearest `along`, a place on an axis of this length, or -1
 * if it's more than half a tick interval past either end.
 */
export function nearestTick(along: number, length: number, count: number, isFromEnd: boolean): number {
  const interval = length / (count - 1);
  const position = Math.round((isFromEnd ? length - along : along) / interval);
  // (Adding 0 makes -0, from rounding, a plain 0)
  return position >= 0 && position < count ? position + 0 : -1;
}

/**
 * The index of the label at tick position `position`, or the reverse. Ticks
 * and labels can count from opposite ends of the axis.
 */
export function labelIndexAtTick(position: number, count: number, isSameDirection: boolean): number {
  return isSameDirection ? position : count - 1 - position;
}
