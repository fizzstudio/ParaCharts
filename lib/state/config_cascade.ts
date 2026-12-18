// CONFIG CASCADE: the chart's config, built in layers, each over the one
// before, like CSS (the browser's defaults, then the author's style sheet,
// then the reader's). Pure functions on plain objects, so the whole cascade
// is unit-tested without a chart. See _ignore/ai/claude/chart-style-dialog-plan.md
// and chart-styles-design.md for the design.
//
// ParaState builds the author's part of the config with buildConfig()
// (_buildAuthoredConfig()), with the chart style in effect as the `basis`
// layer (Minimal's values; none for Standard). The reader's saved
// preferences are still applied over it afterwards, with announcements
// (UserPreferenceManager's _loadAndApply(), from readerSettings()), not
// passed in as the `reader` layer; the session layer isn't used yet.

import { SettingsManager } from './settings_manager';
import { PAGE_ONLY, isPageOnly } from './page_only';
import { defaultConfig } from '../config/config_defaults';
import type { Config, ConfigGroup, ConfigSetting, SettingsInput } from '../config/config_types';

/** The built-in styles a chart style can be based on. Frozen once released. */
export type BaseStyle = 'standard' | 'minimal';

/**
 * A chart style: a name, the built-in style it's based on, and the values
 * that differ from that basis. Optionally, values for low vision mode to
 * use with this style, over low vision's own.
 */
export interface ChartStyle {
  name: string;
  basedOn: BaseStyle;
  settings: SettingsInput;
  lowVision?: SettingsInput;
}

/**
 * The layers, lowest first. Each is a flat map of setting paths to values;
 * a missing layer is skipped.
 */
export interface ConfigLayers {
  /** 2. This chart type's own defaults (settings_defaults.ts) */
  typeDefaults?: SettingsInput;
  /** 3a. The style's basis: a built-in style's values (none for Standard) */
  basis?: SettingsInput;
  /** 3b. The style's own differences from its basis */
  style?: SettingsInput;
  /**
   * 3c. The author's per-chart settings (size, y-range, data columns,
   * chart-type options): the chart's design, kept whatever style is chosen
   */
  chart?: SettingsInput;
  /** 4. Modes that are on (Dyslexia), in order */
  modes?: readonly SettingsInput[];
  /** 5. The reader's saved preferences; left out for "As authored" */
  reader?: SettingsInput;
  /**
   * 6. Changes that aren't saved but last the page view: Advanced Settings'
   * custom settings, per-legend settings, settings changed through the API
   */
  session?: SettingsInput;
  /** 7. Low vision mode's values while it's on, then the style's own */
  lowVision?: readonly SettingsInput[];
}

/** The layer that set a setting's value, as buildConfig() reports it */
export type ConfigLayerName = 'defaults' | 'typeDefaults' | 'basis' | 'style'
  | 'chart' | 'modes' | 'reader' | 'session' | 'lowVision';

/** What buildConfig() returns: the config, and which layer set each setting */
export interface BuiltConfig {
  config: Config;
  /**
   * For each setting a layer above the general defaults set, by canonical
   * path: the layer whose value won. What a style changes, or "Set by
   * Minimal" markers, can be read from this.
   */
  sources: Record<string, ConfigLayerName>;
}

/**
 * Build the config from `defaults` (layer 1, the general defaults; not
 * changed) and the layers above it, in order. A moved setting's old path is
 * accepted in any layer (SETTING_ALIASES), and a later layer's value for a
 * path replaces an earlier one's, whichever spelling each used.
 */
export function buildConfig(defaults: Config, layers: ConfigLayers): BuiltConfig {
  const config = structuredClone(defaults) as unknown as ConfigGroup;
  const sources: Record<string, ConfigLayerName> = {};
  const apply = (name: ConfigLayerName, values: SettingsInput | undefined) => {
    for (const [path, value] of Object.entries(values ?? {})) {
      SettingsManager.set(path, value, config, true);
      sources[SettingsManager.canonicalPath(path)] = name;
    }
  };
  apply('typeDefaults', layers.typeDefaults);
  apply('basis', layers.basis);
  apply('style', layers.style);
  apply('chart', layers.chart);
  layers.modes?.forEach(mode => apply('modes', mode));
  apply('reader', layers.reader);
  apply('session', layers.session);
  layers.lowVision?.forEach(values => apply('lowVision', values));
  return { config: config as unknown as Config, sources };
}

/**
 * The settings whose values differ between two configs, by path: the ones
 * to announce (settingDidChange) after a rebuild replaces the config.
 */
export function changedSettings(before: Config, after: Config): string[] {
  const a = SettingsManager.getAllSettings(before as unknown as ConfigGroup);
  const b = SettingsManager.getAllSettings(after as unknown as ConfigGroup);
  const paths = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...paths].filter(path => a[path] !== b[path]);
}

// HIDING THE FOCUS RING: guarded. An author's style can't set it; only
// Minimal (its basis values) and the reader's own checkbox can, since hiding
// it is safe only under the conditions Minimal guarantees (see
// chart-styles-design.md, revision 2026-12-12).
// chart.style too: it's the reader's choice of style, not the author's.
// And chart.styleBasis: a manifest chooses its basis with style.basedOn,
// so there's one way to say it (readAuthorSettings())
// And chart.isFizzBranded: the edition's branding, which authors can't
// change (edition_theme.ts)
const AUTHOR_STYLE_FORBIDDEN: readonly string[] = ['ui.isHideSystemFocusRing', 'chart.style', 'chart.styleBasis',
  'chart.isFizzBranded'];

// Every setting path the config has: a manifest may set only these. Read
// from the general defaults once, on first use.
let knownPaths: ReadonlySet<string> | undefined;
function isKnownSetting(path: string): boolean {
  knownPaths ??= new Set(Object.keys(
    SettingsManager.getAllSettings(defaultConfig as unknown as ConfigGroup)));
  return knownPaths.has(path);
}

/**
 * Settings as flat dotted paths. A manifest or a page may write settings
 * either way: flat (`{ "chart.isTactileEnabled": true }`) or nested by
 * group (`{ chart: { isTactileEnabled: true } }`), or mix the two. Nested
 * groups are joined into paths here, so both forms reach the cascade the
 * same; a group that isn't a plain object (an array, null) is left as it
 * is, for splitSettings() to drop.
 */
export function flattenSettings(
  settings: Record<string, unknown> | undefined, prefix = '',
): Record<string, unknown> {
  const flat: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(settings ?? {})) {
    const path = prefix + key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(flat, flattenSettings(value as Record<string, unknown>, `${path}.`));
    } else {
      flat[path] = value;
    }
  }
  return flat;
}

/**
 * Split settings into the chart's look and its per-chart settings
 * (`isPerChart`), each by its current path (SETTING_ALIASES). Dropped:
 * settings the config doesn't have (a typo, or a setting since removed) and
 * values that aren't strings, numbers or booleans. A value's type isn't
 * checked against the setting's, since some settings take more than one (a
 * y-range is a number or "unset").
 */
export function splitSettings(
  settings: Record<string, unknown> | undefined,
  isPerChart: (path: string) => boolean,
): { look: SettingsInput; chart: SettingsInput } {
  const look: SettingsInput = {};
  const chart: SettingsInput = {};
  // Nested groups as paths, so a manifest written either way is read
  for (const [path, value] of Object.entries(flattenSettings(settings))) {
    if (!['string', 'number', 'boolean'].includes(typeof value)) continue;
    const canonical = SettingsManager.canonicalPath(path);
    if (!isKnownSetting(canonical)) continue;
    (isPerChart(canonical) ? chart : look)[canonical] = value as ConfigSetting;
  }
  return { look, chart };
}

/**
 * The settings only the page may set (PAGE_ONLY) that these settings, a
 * manifest's, try to set, by their current paths: readAuthorSettings() drops
 * them, and ParaState warns about them once per load.
 */
export function pageOnlySettingsIn(settings: Record<string, unknown> | undefined): string[] {
  return Object.keys(flattenSettings(settings))
    .map(path => SettingsManager.canonicalPath(path))
    .filter(isPageOnly);
}

/** What a manifest's extensions.paracharts holds, as far as styles go */
export interface ParachartsExtension {
  style?: { name?: unknown; basedOn?: unknown };
  settings?: Record<string, unknown>;
}

/** The author's settings from a manifest, split for the cascade */
export interface AuthorSettings {
  /** The author's style, if the manifest names one or sets any appearance setting */
  style?: ChartStyle;
  /** The per-chart settings, kept whatever style is chosen */
  chart: SettingsInput;
}

/**
 * Read the author's style and per-chart settings from a manifest's
 * extensions.paracharts. `isPerChart` tells which settings are the chart's
 * design rather than its look (the preference manager's NOT_SAVED list).
 * Everything else in `settings` is the author's style, as differences from
 * its basis; with no `style` entry, the basis is Standard and the name is
 * empty. A declared style's basis is `chart.styleBasis` in the style's
 * settings (`'minimal'` or `'standard'`). Dropped: what splitSettings()
 * drops, the guarded focus-ring setting, `chart.style` (the reader's
 * choice), `chart.styleBasis` written in `settings` (the basis says
 * it), and the settings only the page may set (PAGE_ONLY); an unknown
 * basis is read as Standard.
 */
export function readAuthorSettings(
  extension: ParachartsExtension | undefined,
  isPerChart: (path: string) => boolean,
): AuthorSettings {
  const { look, chart } = splitSettings(extension?.settings, isPerChart);
  for (const path of AUTHOR_STYLE_FORBIDDEN) delete look[path];
  // Settings only the page itself may set: a manifest is data (page_only.ts)
  for (const path of PAGE_ONLY) { delete look[path]; delete chart[path]; }
  const declared = extension?.style;
  if (!declared && !Object.keys(look).length) return { chart };
  const basedOn: BaseStyle = declared?.basedOn === 'minimal' ? 'minimal' : 'standard';
  const name = typeof declared?.name === 'string' ? declared.name : '';
  // A declared style chooses its basis (chart.styleBasis), over CSS's;
  // with no style entry, CSS or the page's config may choose it
  if (declared) look['chart.styleBasis'] = basedOn;
  return { style: { name, basedOn, settings: look }, chart };
}
