// CSS SETTINGS: chart settings set in CSS, as custom properties on the
// chart (or inherited from a container), read from the chart's computed
// style. One property per setting, named from its path:
// `chart.fontFamily` is `--para-chart-font-family`, `type.line.lineWidth`
// is `--para-type-line-line-width`. Because computed style is real CSS,
// selectors, inheritance, media queries, inline `style`, and style sheets
// from other origins (an organization's, for example) all work, and the
// page's CSS decides between them as CSS always does.
//
// Pure functions: the caller passes in how to read a property
// (`getValue`), so all of this is unit-tested with a plain map. ParaChart
// reads the chart's computed style with them; ParaState puts the result
// below the manifest's settings in the cascade (config_cascade.ts). See
// _ignore/ai/claude/chart-style-dialog-plan.md, step 3.

import { SettingsManager } from './settings_manager';
import { defaultConfig } from '../config/config_defaults';
import { configMetadata } from '../config/config_metadata';
import type { ConfigGroup, ConfigSetting, SettingsInput } from '../config/config_types';
import type { Palette } from '../common/colors';
import type { DataSymbolFillType, DataSymbolShape, DataSymbolType } from '../view/symbol';
import { PAGE_ONLY } from './page_only';

/** The prefix every ParaCharts custom property has */
export const CSS_PREFIX = '--para-';

// One word of a path in kebab case: fontFamily -> font-family,
// isMDRAnnotationsVisible -> is-mdr-annotations-visible. A run of capitals
// is one word, ending before a capital that starts a lowercase word.
function kebab(word: string): string {
  return word.replace(/[A-Z0-9]+(?![a-z])|[A-Z]/g,
    (match, offset) => (offset ? '-' : '') + match.toLowerCase());
}

/** The custom property for a setting: `chart.fontFamily` -> `--para-chart-font-family` */
export function cssPropertyName(path: string): string {
  return CSS_PREFIX + path.split('.').map(kebab).join('-');
}

/**
 * Settings CSS can't set, as with an author's manifest: hiding the focus
 * ring is safe only under the conditions Minimal mode guarantees
 * (readAuthorSettings() in config_cascade.ts); and the chart style, which
 * is the reader's choice (CSS chooses the author's basis with
 * --para-chart-style-basis); and the edition's branding (chart.isFizzBranded,
 * edition_theme.ts), which authors can't change; and the settings only the
 * page itself may set (PAGE_ONLY, page_only.ts), since CSS can come from
 * anywhere a site pulls style sheets. The docs leave these out of the CSS
 * property names they list.
 */
export const CSS_FORBIDDEN: readonly string[] = ['ui.isHideSystemFocusRing', 'chart.style', 'chart.isFizzBranded',
  ...PAGE_ONLY];

/** Why a CSS setting was ignored */
export type CssSettingProblemReason =
  /** Not a number, or not true or false, where the setting needs one */
  | 'type'
  /** A number with a unit other than px */
  | 'unit'
  /** Not one of the setting's choices */
  | 'choice'
  /** A setting CSS can't set (hiding the focus ring) */
  | 'forbidden'
  /** A series symbol whose shape or fill isn't one ParaCharts draws */
  | 'symbol';

/** A CSS setting that was ignored, for warnings an author can act on */
export interface CssSettingProblem {
  /** The custom property, as written: `--para-chart-font-size` */
  property: string;
  /** The value, as the browser gives it */
  value: string;
  reason: CssSettingProblemReason;
}

/** What readCssSettings() returns: the settings CSS set, and the values ignored */
export interface CssSettings {
  /** The settings CSS set, by path, each a value of the setting's kind */
  settings: SettingsInput;
  /** The ones ignored, and why */
  problems: CssSettingProblem[];
}

// A setting's type, as its metadata gives it ("number", "boolean",
// "'auto' | 'light' | 'dark'", "number | 'unset'", or a named type such as
// "Color"): in its group, or in the template the group refers to (type.pie's
// ring settings are in type.pastry, through "ref")
function settingType(path: string): string | undefined {
  const parts = path.split('.');
  const name = parts.pop()!;
  let group = configMetadata[parts.join('.')] as
    { settings?: Record<string, { type?: string } | undefined>; ref?: string } | undefined;
  for (let hops = 0; group && hops < 5; hops++) {
    const setting = group.settings?.[name];
    if (setting) return setting.type;
    group = group.ref ? configMetadata[group.ref] as typeof group : undefined;
  }
  return undefined;
}

// The literal choices in a type such as "'auto' | 'light' | 'dark'" or
// "number | 'unset'"; none for a plain or named type
function literalChoices(type: string): string[] {
  return [...type.matchAll(/'([^']*)'/g)].map(match => match[1]);
}

// A string value with its quotes taken off: "Georgia" or 'Georgia'
function unquote(value: string): string {
  return /^(["']).*\1$/s.test(value) ? value.slice(1, -1) : value;
}

const NUMBER = /^(-?(?:\d+\.?\d*|\.\d+))(px)?$/i;
const NUMBER_WITH_UNIT = /^-?(?:\d+\.?\d*|\.\d+)[a-z%]+$/i;

/**
 * Read a CSS value as a value for the setting at `path`, whose default is
 * `defaultValue`, by the setting's type (its metadata, else its default's):
 * - a number: a plain number, or one in px (`14` or `14px`);
 * - true or false: `true` or `false`;
 * - literal choices ("'auto' | 'light' | 'dark'"): one of them, quoted or
 *   not; with "number | 'unset'", a number or `unset`;
 * - text (a string, or a named type such as a color): as written, without
 *   quotes. A dropdown's list (the chart fonts) isn't a limit: the author
 *   may use any font.
 */
export function parseCssValue(path: string, raw: string, defaultValue: ConfigSetting):
  { ok: true; value: ConfigSetting } | { ok: false; reason: CssSettingProblemReason } {
  const text = raw.trim();
  const plain = unquote(text);
  const type = settingType(path) ?? typeof defaultValue;
  const choices = literalChoices(type);
  const takesNumber = typeof defaultValue === 'number' || /\bnumber\b/.test(type);
  const takesBoolean = typeof defaultValue === 'boolean' || /\bboolean\b/.test(type);
  const takesText = /\bstring\b/.test(type)
    || (typeof defaultValue === 'string' && !choices.length && !takesNumber && !takesBoolean);
  if (choices.includes(plain)) return { ok: true, value: plain };
  if (takesNumber) {
    const match = NUMBER.exec(text);
    if (match) return { ok: true, value: Number(match[1]) };
  }
  if (takesBoolean && (text === 'true' || text === 'false')) return { ok: true, value: text === 'true' };
  if (takesText) return { ok: true, value: plain };
  // Say what's wrong: a unit (2em, 50%), a value not among the choices, or
  // the wrong kind of value
  if (takesNumber && NUMBER_WITH_UNIT.test(text)) return { ok: false, reason: 'unit' };
  if (choices.length && !takesNumber) return { ok: false, reason: 'choice' };
  return { ok: false, reason: 'type' };
}

// Every setting path, read from the general defaults once, on first use
let allPaths: readonly string[] | undefined;
function settingPaths(): readonly string[] {
  allPaths ??= Object.keys(SettingsManager.getAllSettings(defaultConfig as unknown as ConfigGroup));
  return allPaths;
}

/**
 * Read every setting from CSS: for each setting path, the custom property
 * named by cssPropertyName(), through `getValue` (for the chart,
 * `getComputedStyle(chart).getPropertyValue`). An empty value means not
 * set. Each value is checked against its setting (parseCssValue()); one
 * that fails, or that CSS can't set, is left out and listed in `problems`.
 * Only real settings are read, so a misspelled property is simply not
 * found: computed style can't list the custom properties that don't match
 * a setting.
 */
export function readCssSettings(getValue: (property: string) => string,
  paths: readonly string[] = settingPaths()): CssSettings {
  const settings: SettingsInput = {};
  const problems: CssSettingProblem[] = [];
  const defaults = defaultConfig as unknown as ConfigGroup;
  for (const path of paths) {
    const property = cssPropertyName(path);
    const value = getValue(property).trim();
    if (!value) continue;
    if (CSS_FORBIDDEN.includes(path)) {
      problems.push({ property, value, reason: 'forbidden' });
      continue;
    }
    const result = parseCssValue(path, value, SettingsManager.get(path, defaults));
    if (result.ok) {
      settings[path] = result.value;
    } else {
      problems.push({ property, value, reason: result.reason });
    }
  }
  return { settings, problems };
}

/** A warning for an ignored CSS setting, for the console */
export function describeCssProblem({ property, value, reason }: CssSettingProblem): string {
  const why: Record<CssSettingProblemReason, string> = {
    type: 'the value is the wrong kind for this setting (a number, or true or false)',
    unit: 'use a plain number or px (14 or 14px)',
    choice: 'the value is not one of this setting\'s choices',
    forbidden: 'this setting cannot be set from CSS',
    symbol: `use a shape (${SYMBOL_SHAPES.join(', ')}), then optionally a fill (${SYMBOL_FILLS.join(', ')})`,
  };
  return `[ParaCharts] ignored CSS setting ${property}: ${value} (${why[reason]})`;
}

/** Series colors and symbols set in CSS */
export interface CssSeries {
  /**
   * A palette from `--para-series-N-color: <color>, "name"` (N = 0, 1, …),
   * named by `--para-palette: "key", "title"` (a default key and title
   * otherwise)
   */
  palette?: Palette;
  /**
   * Symbols from `--para-series-N-symbol: "shape", "fill"`. A series whose
   * symbol isn't valid has none here, so it gets the default symbol
   * (DataSymbols.symbolAt()).
   */
  symbols?: DataSymbolType[];
  /** The symbols ignored, and why, for warnings as with the settings */
  problems: CssSettingProblem[];
}

// The shapes and fills a series symbol can have. Listed here, not imported
// from the view, so this file stays free of drawing code (the docs build
// imports it); the checks below keep the lists in step with the types.
const SYMBOL_SHAPES = ['circle', 'square', 'triangle_up', 'triangle_down', 'diamond',
  'plus', 'star', 'x'] as const satisfies readonly DataSymbolShape[];
const SYMBOL_FILLS = ['outline', 'solid', 'empty'] as const satisfies readonly DataSymbolFillType[];
// Each is `true` only if no shape or fill is missing from its list
const allShapesListed: [Exclude<DataSymbolShape, typeof SYMBOL_SHAPES[number]>] extends [never] ? true : false = true;
const allFillsListed: [Exclude<DataSymbolFillType, typeof SYMBOL_FILLS[number]>] extends [never] ? true : false = true;
void allShapesListed, allFillsListed;

/**
 * A series symbol from CSS (`"star", "solid"`, or a shape alone), as the
 * chart's symbol type, or undefined if it isn't valid. A shape with no fill
 * is drawn in outline, like the default symbol.
 */
function parseSymbol(items: string[]): DataSymbolType | undefined {
  const [shape, fill = 'outline', ...extra] = items;
  if (extra.length) return undefined;
  if (!(SYMBOL_SHAPES as readonly string[]).includes(shape)) return undefined;
  if (!(SYMBOL_FILLS as readonly string[]).includes(fill)) return undefined;
  return `${shape}.${fill}` as DataSymbolType;
}

/**
 * Read the series colors and symbols, for N = 0, 1, 2, … until neither is
 * set for N. A symbol that isn't valid (parseSymbol()) is left out and
 * listed in `problems`. These aren't settings, so they're kept as they were before
 * computed style (Colors.addPalette(), ParaState.symbols); the palette is
 * chosen through the CSS settings (color.colorPalette), so it takes its
 * place in the cascade.
 */
export function readCssSeries(getValue: (property: string) => string): CssSeries {
  const colors: Palette['colors'] = [];
  const symbols: DataSymbolType[] = [];
  const problems: CssSettingProblem[] = [];
  // A comma-separated list, each item trimmed and unquoted
  const items = (value: string) => value.split(',').map(item => unquote(item.trim()));
  for (let n = 0; ; n++) {
    const color = getValue(`${CSS_PREFIX}series-${n}-color`).trim();
    const symbol = getValue(`${CSS_PREFIX}series-${n}-symbol`).trim();
    if (!color && !symbol) break;
    if (color) {
      // The color first; the name is the last item, since a color such as
      // rgb(1, 2, 3) has commas of its own
      const comma = color.lastIndexOf(',');
      const hasName = comma > color.lastIndexOf(')');
      colors[n] = hasName
        ? { value: color.slice(0, comma).trim(), name: unquote(color.slice(comma + 1).trim()) }
        : { value: color, name: '' };
    }
    if (symbol) {
      const type = parseSymbol(items(symbol));
      if (type) {
        symbols[n] = type;
      } else {
        problems.push({ property: `${CSS_PREFIX}series-${n}-symbol`, value: symbol, reason: 'symbol' });
      }
    }
  }
  const result: CssSeries = { problems };
  if (colors.length) {
    const [key, title] = items(getValue(`${CSS_PREFIX}palette`).trim() || '');
    result.palette = { key: key || 'custom-0', title: title || 'Custom palette', colors };
  }
  if (symbols.length) result.symbols = symbols;
  return result;
}

/** What became of a setting from CSS, for the Preferences dialog */
export type CssSettingStatus =
  /** The chart uses it */
  | 'used'
  /** The chart's own settings (its manifest or the page's config) set another value, and beat CSS */
  | 'author'
  /** Changed since: by the reader in the Control Panel, or by a mode */
  | 'reader';

/** A setting from CSS, with what became of it */
export interface CssSettingReportRow {
  /** The custom property: `--para-chart-font-family` */
  property: string;
  path: string;
  /** The value CSS gave, as read (a number, true or false, or text) */
  value: ConfigSetting;
  status: CssSettingStatus;
}

/** The settings from CSS, as the Preferences dialog's "Settings from CSS" section lists them */
export interface CssSettingsReport {
  /** The settings CSS set, sorted by property, each with what became of it */
  settings: CssSettingReportRow[];
  /** The CSS settings ignored, and why (bad values, and series symbols) */
  ignored: CssSettingProblem[];
}

/**
 * What became of each setting from CSS: used; beaten by the chart's own
 * settings (`authored`, the config as the author made it, CSS included,
 * differs from CSS); or changed since (the config `now` differs from the
 * authored one: the reader, or a mode). Plus the settings ignored.
 */
export function cssSettingsReport(css: SettingsInput, ignored: readonly CssSettingProblem[],
  authored: ConfigGroup, now: ConfigGroup): CssSettingsReport {
  const settings = Object.entries(css).map(([path, value]): CssSettingReportRow => {
    const authoredValue = SettingsManager.get(path, authored);
    const status: CssSettingStatus = authoredValue !== value ? 'author'
      : SettingsManager.get(path, now) !== authoredValue ? 'reader'
      : 'used';
    return { property: cssPropertyName(path), path, value, status };
  }).sort((a, b) => a.property.localeCompare(b.property));
  return { settings, ignored: [...ignored] };
}
