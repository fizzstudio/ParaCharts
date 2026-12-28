// FOCUS RING GUARD: whether the chart's focus ring is hidden
// (ui.isHideSystemFocusRing), by Doug's rules (2026-12-12 and 2026-12-17;
// _ignore/ai/claude/focus-ring-decisions.md):
// - The reader may always hide it. Their choice stands, whatever else is
//   set: not every reader needs a focus ring, and having to turn it off
//   again would be an annoyance.
// - Otherwise only Minimal can hide it (the built-in Minimal, or a style
//   based on it, an author's included), and only while Minimal's conditions
//   hold, since then the visited highlight shows focus inside the chart
//   instead: (1) the other series are dimmed on a visit
//   (chart.isDimOtherSeriesOnVisit), for a whole-series focus; and (2) the
//   visited highlight (the halo, or the color change) stands out from the
//   background at 3:1 or more, WCAG's minimum for graphics. A condition the
//   reader changed themselves counts as holding: it's their choice too.
// - Nothing else can: an author's style, CSS, and the page's config can't
//   set ui.isHideSystemFocusRing (config_cascade.ts, css_settings.ts,
//   ParaState._buildAuthoredConfig()).
// Chart-wide: when a condition fails, the ring shows everywhere, not only
// where focus lacks an indicator, so it doesn't come and go while the
// reader moves. Pure, so it's unit-tested on plain values.

import { NON_TEXT_MINIMUM, contrastAgainst, weakestHalo } from '../view/highlight_contrast';
import { usesVisitedHalo, type VisitedStyle } from '../view/visited_style';

/** What the guard reads, worked out from the chart (focusRingGuardInput()) */
export interface FocusRingGuardInput {
  /** ui.isHideSystemFocusRing */
  hide: boolean;
  /** Whether the reader chose that value themselves */
  isReadersHide: boolean;
  /** Whether the style in effect is Minimal, or based on it */
  isMinimal: boolean;
  /** chart.isDimOtherSeriesOnVisit */
  dimsOtherSeries: boolean;
  /** Whether the reader chose the dimming themselves */
  isReadersDimming: boolean;
  /**
   * The visited highlight's contrast with the background, the weakest
   * where it varies by series (null if the colors can't be read). A
   * function, so it's worked out only when the rule needs it.
   */
  highlightContrast: () => number | null;
  /** Whether the reader chose the highlight's look themselves */
  isReadersHighlight: boolean;
}

/** Whether the chart's focus ring is hidden, by the rules above */
export function isFocusRingHidden(input: FocusRingGuardInput): boolean {
  if (!input.hide) return false;
  if (input.isReadersHide) return true;
  if (!input.isMinimal) return false;
  if (!input.dimsOtherSeries && !input.isReadersDimming) return false;
  if (input.isReadersHighlight) return true;
  // Colors that can't be read aren't taken as weak: nothing to measure
  const contrast = input.highlightContrast();
  return contrast === null || contrast >= NON_TEXT_MINIMUM;
}

/** The settings that make up the visited highlight's look */
export const HIGHLIGHT_PATHS: readonly string[] = [
  'highlight.visitedStyle', 'highlight.visitedColor', 'highlight.haloOpacity',
  'color.colorPalette', 'color.darkPalette', 'color.backgroundColor',
];

/** What focusRingGuardInput() and the highlight contrast read from ParaState */
export interface HighlightState {
  readonly config: {
    highlight: { visitedStyle: VisitedStyle; haloOpacity: number };
    color: { backgroundColor: string };
  };
  readonly type: string;
  readonly model?: { series: readonly unknown[] } | null;
  readonly colors: {
    colorValue(name: string): string;
    colorValueAt(index: number): string;
    readonly numSeriesColors: number;
  };
}

/** The visit color's contrast with the chart's background (the 'color' style) */
export function visitColorContrast(state: HighlightState): number | null {
  return contrastAgainst(state.colors.colorValue('visit'), state.config.color.backgroundColor);
}

/**
 * The weakest halo among the chart's series colors (one per series, at
 * least one before the chart has data), at the halo opacity (the 'halo'
 * style)
 */
export function haloContrast(state: HighlightState): number | null {
  const colors = state.colors;
  const count = Math.max(1, Math.min(state.model?.series.length ?? 1, colors.numSeriesColors));
  const seriesColors = Array.from({ length: count }, (_, i) => ({
    name: String(i),
    value: colors.colorValueAt(i),
  }));
  return weakestHalo(seriesColors, state.config.color.backgroundColor,
    state.config.highlight.haloOpacity)?.ratio ?? null;
}

/**
 * The visited highlight's contrast as this chart draws it: the halo on the
 * chart types that draw one (usesVisitedHalo()), else the color change
 */
export function visitedHighlightContrast(state: HighlightState): number | null {
  return usesVisitedHalo(state.config.highlight.visitedStyle, state.type)
    ? haloContrast(state) : visitColorContrast(state);
}
