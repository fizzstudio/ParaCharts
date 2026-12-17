// GRIDLINE WIDTHS: a gridline width setting (grid.horizStrokeWidth,
// grid.vertStrokeWidth: one width, or two, at rest and while hovered, such
// as '1', '0', '1 3', or '0 3') as Axes and Grid Options shows it: two
// widths, at rest and on hover, where 0 is hidden. So '1' is always 1px;
// '0' is never shown; '1 3' is 1px, 3px on hover; '0 3' is hidden, 3px on
// hover. Kept apart from the dialog, a Lit component, so it can be tested
// on plain values.

import { parseStrokeWidths } from '../view/axis/tick_indices';

/** A width setting as its two widths: at rest, and on hover (0: hidden) */
export function gridlineWidths(setting: string): { width: number, hover: number } {
  const { rest, hover } = parseStrokeWidths(setting);
  return { width: rest, hover };
}

/**
 * The width setting for two widths: one width where they're the same
 * ('1', '0'), else both ('1 3', '0 3')
 */
export function gridlineSetting(width: number, hover: number): string {
  return width === hover ? `${width}` : `${width} ${hover}`;
}

/**
 * A width setting in words, for the Chart Style dialog's list: `hidden`;
 * one width ("1px"); or the width at rest (or `hidden`) and the hover width
 * ("1px, 3px on hover", "hidden, 3px on hover"). The words come localized
 * from the caller.
 */
export function gridlineSummary(setting: string, words: { hidden: string, hover: string }): string {
  const { width, hover } = gridlineWidths(setting);
  const rest = width === 0 ? words.hidden : `${width}px`;
  if (width === hover) return rest;
  return `${rest}, ${hover === 0 ? words.hidden : `${hover}px`} ${words.hover}`;
}
