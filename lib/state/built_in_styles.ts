// THE BUILT-IN STYLES: Standard, Minimal, and the ones in a table here
// (STYLE_TABLE), which are only a list of values. The style in effect's
// values are the config's basis layer, under everything the author sets
// (ParaState._buildAuthoredConfig()).
//
// TO ADD A STYLE that only needs settings: its key in BASE_STYLES and in
// chart.styleBasis's type (lib/config/chart/index.json), its values in
// STYLE_TABLE, and its name in the locale files
// (cpanel.tabs.chart.style_<key>).
//
// The reader's changes to a style in the table are saved with their changes
// to authors' styles (UserPreferenceManager.styleEdits()), under a name of
// its own (styleEditsKey()). Minimal's are its own settings instead
// (ui.minimal.*, minimal_mode.ts).

import { minimalTargets, MINIMAL_PATHS } from './minimal_mode';
import type { ConfigGroup, ConfigSetting } from '../config/config_types';

/** The built-in styles, in the Style dropdown's order. Frozen once released. */
export const BASE_STYLES = ['standard', 'minimal', 'sketchbook'] as const;

/** A built-in style, which a chart style can be based on */
export type BaseStyle = typeof BASE_STYLES[number];

/** A built-in style whose values are in STYLE_TABLE */
export type TableStyle = Exclude<BaseStyle, 'standard' | 'minimal'>;

/** The built-in styles' names in exports, which aren't translated */
export const BASE_STYLE_NAMES: Readonly<Record<BaseStyle, string>> = {
  standard: 'Standard',
  minimal: 'Minimal',
  sketchbook: 'Sketchbook',
};

/** The values each style sets, by setting path. Every one is the style's own: a change to it, under the style, is the reader's change to the style. */
const STYLE_TABLE: Readonly<Record<TableStyle, Readonly<Record<string, ConfigSetting>>>> = {
  // Drawn as if by hand (lib/view/sketch/). All of Sketching Options is listed,
  // even where it's the same as the defaults, so that a change there is
  // kept with the style.
  sketchbook: {
    // Handwriting. Dyslexia mode's font wins, and so do one the reader has
    // chosen (readerWinsOver()) and that of a page based on this style.
    'chart.fontFamily': 'Indie Flower',
    'sketching.isSketched': true,
    'sketching.wobble': 1,
    'sketching.bend': 1,
    'sketching.isDoubleStroke': true,
    'sketching.cornerOverdraw': 1.5,
    'sketching.fillStyle': 'hatching',
    'sketching.hatchGap': 6,
    'sketching.hatchWidth': 1.5,
    'sketching.axisWobble': 1,
    'sketching.axisBend': 1,
    'sketching.isAxisDoubleStroke': true,
    // Thinner than Standard's, since each line is drawn twice
    'type.line.lineWidth': 2,
    'chart.symbolStrokeWidth': 1,
    // Pies and donuts: every label outside, where hatching isn't behind it,
    // and with no line to it. These are the chart's own settings
    // (isPerChartSetting()), so an author's stay, and a reader's change to
    // one isn't saved.
    ...Object.fromEntries(['pie', 'donut'].flatMap(type => [
      [`type.${type}.insideLabels.contents`, ''],
      [`type.${type}.outsideLabels.contents`, 'category:percentage'],
      [`type.${type}.outsideLabels.leaderStyle`, 'none'],
    ])),
  },
};

// Each style's paths, made once: they're asked for on every rebuild
const TABLE_PATHS: ReadonlyMap<BaseStyle, ReadonlySet<string>> = new Map(
  (Object.keys(STYLE_TABLE) as TableStyle[]).map(style => [style, new Set(Object.keys(STYLE_TABLE[style]))]));

/** Whether `value` is a built-in style */
export function isBaseStyle(value: unknown): value is BaseStyle {
  return (BASE_STYLES as readonly unknown[]).includes(value);
}

/** Whether `value` is a built-in style whose values are in the table */
export function isTableStyle(value: unknown): value is TableStyle {
  return isBaseStyle(value) && value in STYLE_TABLE;
}

/**
 * The values a built-in style sets, by path (none for Standard). `config` is
 * the config without a basis, which Minimal's own settings are read from.
 */
export function baseStyleValues(style: BaseStyle, config: ConfigGroup): Record<string, ConfigSetting> {
  if (style === 'minimal') return Object.fromEntries(minimalTargets(config));
  return isTableStyle(style) ? { ...STYLE_TABLE[style] } : {};
}

/**
 * The settings that are a built-in style's own: a change to one, under a
 * style based on it, is the reader's change to that style. (Not Minimal's
 * palettes: see MINIMAL_PATHS.)
 */
export function baseStylePaths(style: BaseStyle): ReadonlySet<string> {
  if (style === 'minimal') return MINIMAL_PATHS;
  return TABLE_PATHS.get(style) ?? new Set();
}

/**
 * Whether the reader's saved preference for `path` shows under a style based
 * on `style`, in place of that style's value, where their other preferences
 * wait for Standard: their font does, since they may need it to read. Not
 * under Minimal, which has a font setting of its own.
 */
export function readerWinsOver(style: BaseStyle, path: string): boolean {
  return isTableStyle(style) && path === 'chart.fontFamily';
}

const EDITS_PREFIX = 'built-in:';

/** The name the reader's changes to a style in the table are saved under, beside authors' styles */
export function styleEditsKey(style: TableStyle): string {
  return `${EDITS_PREFIX}${style}`;
}

/** The style in the table whose changes are saved under `name`, if it's one of those */
export function styleOfEditsKey(name: string): TableStyle | undefined {
  const style = name.startsWith(EDITS_PREFIX) ? name.slice(EDITS_PREFIX.length) : undefined;
  return isTableStyle(style) ? style : undefined;
}
