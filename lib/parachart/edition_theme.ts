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
//   fully customizable: the settings, the page's --paracharts-theme-*
//   properties while a setting is at its default, and the page's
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
  /** Its default (the licensed edition's color) */
  defaultValue: string;
  /** Whether the reader chose that value themselves */
  isReaders: boolean;
  /** The page's property for it, without the prefix: 'theme-color' for --paracharts-theme-color */
  pageProperty: string;
}

/**
 * The CSS value for one of the Control Panel's theme colors. Fizz-branded:
 * the reader's own color if they chose one, else the free edition's.
 * Otherwise: the setting, or at its default, the page's property, then the
 * default.
 */
export function themeColorValue(input: ThemeColorInput): string {
  if (input.isFizzBranded) return input.isReaders ? input.value : FIZZ_BRANDED_THEME[input.key];
  return input.value === input.defaultValue
    ? `var(--paracharts-${input.pageProperty}, ${input.defaultValue})`
    : input.value;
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
