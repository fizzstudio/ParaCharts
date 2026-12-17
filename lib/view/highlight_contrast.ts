// HIGHLIGHT CONTRAST: how well the visited point's highlight stands out
// from the chart's background. Highlight Options (highlight_dialog.ts) shows
// a small warning, "May be hard to see", under a control whose highlight is
// under 3:1, WCAG's minimum for graphics, and nothing otherwise: these are
// the reader's own preferences, not every reader needs the same contrast,
// and WCAG's rules are for authors' styles, so the dialog only points it out.

import { wcagContrastRatio, cssColorToHex } from '../common/contrast';

/** WCAG's minimum contrast for graphics (non-text, 1.4.11), as a reference */
export const NON_TEXT_MINIMUM = 3;

// '#rrggbb' as [r, g, b], 0–255
function rgb(hex: string): number[] {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
}

/**
 * `color` drawn at `opacity` over `background`, as the one opaque color it
 * looks like: mixed per channel in sRGB, as the browser composites it. All
 * '#rrggbb'.
 */
export function blendOver(color: string, background: string, opacity: number): string {
  const bg = rgb(background);
  return '#' + rgb(color)
    .map((c, i) => Math.round(opacity * c + (1 - opacity) * bg[i]).toString(16).padStart(2, '0'))
    .join('');
}

/**
 * The contrast ratio of a CSS color against a CSS background (WCAG), or
 * null if either can't be read as a color.
 */
export function contrastAgainst(color: string, background: string): number | null {
  const fg = cssColorToHex(color);
  const bg = cssColorToHex(background);
  return fg && bg ? wcagContrastRatio(fg, bg) : null;
}

/**
 * The series color whose halo, at `opacity`, has the least contrast with
 * the background, and that contrast; null if there are no colors or the
 * background can't be read. `colors` are CSS colors with their names.
 */
export function weakestHalo(
  colors: { name: string, value: string }[],
  background: string,
  opacity: number,
): { name: string, ratio: number } | null {
  const bg = cssColorToHex(background);
  if (!bg) return null;
  let weakest: { name: string, ratio: number } | null = null;
  for (const { name, value } of colors) {
    const hex = cssColorToHex(value);
    if (!hex) continue;
    const ratio = wcagContrastRatio(blendOver(hex, bg, opacity), bg);
    if (!weakest || ratio < weakest.ratio) weakest = { name, ratio };
  }
  return weakest;
}
