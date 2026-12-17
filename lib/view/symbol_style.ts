// SYMBOL STYLE: the size and fill of data symbols, from chart.symbolRadius
// and chart.symbolFill (Symbol Options, Minimal mode, or a page). Kept apart
// from DataSymbol so it can be tested; the datapoint views use it to draw
// their symbols.

import { AREA } from './symbol_geometry';

/** chart.symbolFill: 'series' keeps each series' own fill */
export type SymbolFill = 'series' | 'solid' | 'outline' | 'empty';

/**
 * The symbol scale (DataSymbol's baseSize, a multiple of AREA) that gives
 * a circle of this radius in pixels, or another shape of the same area.
 * Scale 1 is a circle of about 5.6px radius.
 */
export function symbolScaleForRadius(radius: number): number {
  return Math.PI * radius * radius / AREA;
}

/**
 * A symbol type ('circle.outline', …) with its fill replaced by `fill`,
 * unless `fill` is 'series', which keeps it.
 */
export function symbolTypeWithFill<T extends string>(type: T, fill: SymbolFill): T {
  if (fill === 'series') return type;
  return `${type.split('.')[0]}.${fill}` as T;
}
