// GRIDLINE CHOICE: a gridline width setting (grid.horizStrokeWidth,
// grid.vertStrokeWidth: one width, or two, at rest and while hovered, such
// as '1' or '0 2') as Axes and Grid Options shows it: when the gridlines
// show (hidden, on hover, or always), and how wide. Kept apart from the
// dialog, a Lit component, so it can be tested on plain values.

import { parseStrokeWidths } from '../view/axis/tick_indices';

/** When gridlines show */
export type GridlineShow = 'hidden' | 'hover' | 'always';

/** The width a shown choice starts at when the gridlines were hidden */
export const DEFAULT_GRIDLINE_WIDTH = 1;

/**
 * A width setting as a choice:
 * - '0' (or '0 0'): hidden;
 * - '0 2': shown only on hover, 2px wide;
 * - '1' (or '1 3'): always, 1px wide at rest (a wider hover width is kept by
 *   gridlineSetting(), so the dialog doesn't drop it).
 *
 * `width` is the width the reader sees: the hover width for 'hover', the
 * rest width for 'always', and DEFAULT_GRIDLINE_WIDTH for 'hidden'.
 */
export function gridlineChoice(setting: string): { show: GridlineShow, width: number, hover: number } {
  const { rest, hover } = parseStrokeWidths(setting);
  if (rest === 0 && hover === 0) return { show: 'hidden', width: DEFAULT_GRIDLINE_WIDTH, hover: 0 };
  if (rest === 0) return { show: 'hover', width: hover, hover };
  return { show: 'always', width: rest, hover };
}

/**
 * The width setting for a choice: '0' for hidden; '0 <width>' for on hover;
 * '<width>' for always, or '<width> <hover>' when `hover` (the setting's
 * hover width before) was wider, so a hover emphasis an author set stays.
 */
export function gridlineSetting(show: GridlineShow, width: number, hover = 0): string {
  if (show === 'hidden') return '0';
  if (show === 'hover') return `0 ${width}`;
  return hover > width ? `${width} ${hover}` : `${width}`;
}

/**
 * A width setting in words, as Axes and Grid Options' choice and width show
 * it (Minimal Options' summary): `hidden`, or `on hover` or `always` with
 * the width, such as "on hover, 2px". The words come localized from the
 * caller.
 */
export function gridlineSummary(
  setting: string, words: { hidden: string, hover: string, always: string },
): string {
  const { show, width } = gridlineChoice(setting);
  if (show === 'hidden') return words.hidden;
  return `${show === 'hover' ? words.hover : words.always}, ${width}px`;
}
