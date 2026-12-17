// EDITION THEME: the Control Panel's theme colors and toggle icon for each
// edition (Doug, 2026-12-17; _ignore/ai/claude/chart-style-dialog-plan.md,
// revision 2026-12-17). chart.isFizzBranded chooses the edition, for now
// (a checkbox in Control Panel Options, until the edition is known some
// other way):
// - Fizz-branded (the free edition): the deeper Fizz purple and the Fizz
//   logo on the toggle. Authors can change neither; readers can change the
//   colors (their own panel colors, for contrast), but not the icon.
// - Not branded (the licensed and demo editions): the softer blue (the
//   theme color settings' defaults) and the circle-i on the toggle, both
//   fully customizable: the settings (each with its own CSS property,
//   --para-control-panel-theme-color and so on), and the page's
//   --control-panel-icon for the icon.
// Pure, so it's unit-tested.

/** The free edition's theme colors, fixed for authors */
export const FIZZ_BRANDED_THEME = {
  themeColor: '#6f358d',
  themeColorLight: '#ead9f2',
  themeContrastColor: '#fbf8fd',
} as const;

/** One of the Control Panel's three theme color settings (controlPanel.*) */
export type ThemeColorKey = keyof typeof FIZZ_BRANDED_THEME;

/** What themeColorValue() needs to know about one theme color setting */
export interface ThemeColorInput {
  key: ThemeColorKey;
  isFizzBranded: boolean;
  /** The setting's value in the config */
  value: string;
  /** Whether the reader chose that value themselves */
  isReaders: boolean;
}

/**
 * The CSS value for one of the Control Panel's theme colors. Fizz-branded:
 * the reader's own color if they chose one, else the free edition's.
 * Otherwise the setting (an author sets it like any other, in CSS with its
 * own property).
 */
export function themeColorValue(input: ThemeColorInput): string {
  if (input.isFizzBranded) return input.isReaders ? input.value : FIZZ_BRANDED_THEME[input.key];
  return input.value;
}

/**
 * The CSS value for the Control Panel toggle's icon: the Fizz logo when
 * Fizz-branded, whatever the page says; otherwise the page's
 * --control-panel-icon, else the circle-i. The icons are URLs (imported
 * assets).
 */
export function toggleIconValue(isFizzBranded: boolean, fizzLogoUrl: string, infoIconUrl: string): string {
  return isFizzBranded
    ? `url(${fizzLogoUrl})`
    : `var(--control-panel-icon, url(${infoIconUrl}))`;
}
