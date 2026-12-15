import { Logger, getLogger } from '@fizz/logger';
import { type ParaState } from './parastate';
import {
  ConfigSetting, type ColorPrefSource, type ConfigGroup, type SettingsInput,
} from '../config/config_types';
import { defaultConfig } from '../config/config_defaults';
import { SettingsManager } from './settings_manager';
// A setting's default for this chart type, for the reset before re-applying
import { chartTypeDefault } from './settings_defaults';
import { configMetadata } from '../config/config_metadata';
import { hexToOklch, formatOklch } from '../common/color_space';
import { USER_PALETTE_PREFIX } from '../common/colors';
import { actionMap } from './action_map';
import { type KeyBinding, type KeymapOverlay } from './keymap_manager';
import { normalizeKeyId, formatKeyId } from './key_combo';
import { KEYMAP_PRESETS, presetOverlay, type KeymapPreset } from './keymap_presets';
import {
  cssColorToHex, checkContrast,
  type ContrastWarning, type ContrastRole, type ChartColorUse,
} from '../common/contrast';

// ---------------------------------------------------------------------------
// PreferenceManager — generic localStorage helper for any preference category
// ---------------------------------------------------------------------------

/**
 * Thin wrapper around localStorage for a single versioned preference key.
 * T is the shape of the stored object. Only explicit user preferences should
 * be written here; derived/resolved state must never be persisted.
 */
export class PreferenceManager<T extends object> {
  constructor(private readonly _key: string) {}

  load(): Partial<T> {
    try {
      const raw = localStorage.getItem(this._key);
      return raw ? (JSON.parse(raw) as Partial<T>) : {};
    } catch {
      return {};
    }
  }

  save(partial: Partial<T>): void {
    try {
      const existing = this.load();
      localStorage.setItem(this._key, JSON.stringify({ ...existing, ...partial }));
    } catch {
      // localStorage unavailable (SSR, private browsing, storage full)
    }
  }

  clear(): void {
    try {
      localStorage.removeItem(this._key);
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// UserPreferenceManager — the user's saved preferences
// ---------------------------------------------------------------------------

// This manager's own localStorage store: the display, mode and Control Panel
// preferences (StoredUserPreferences). The color queries demo
// (src/demo/color_queries/demo.js) reads the same key, so keep them in step.
const USER_PREFS_KEY = 'paracharts:preferences:v1';
// The voice choices' store (VoicePrefManager in components/aria_live/voices.ts)
// Export and import read and write it directly, so the key must match the
// one there (it isn't exported from voices.ts).
const VOICE_PREFS_KEY = 'paracharts:voicePreferences:v1';

// The exported preferences file
// Written on export only. Import doesn't check either, so a hand-made or
// bare file is still accepted (see importPreferences()).
const PREFERENCES_FORMAT: PreferencesFile['format'] = 'paracharts-preferences';
const PREFERENCES_VERSION = 1;

/**
 * An exported preferences file. Versioned so later versions can add
 * sections (language preferences and keyboard shortcuts are planned).
 * @public
 */
export interface PreferencesFile {
  /** Always 'paracharts-preferences' */
  format: 'paracharts-preferences';
  /** The file format's version, currently 1 */
  version: number;
  /** When it was exported (ISO 8601) */
  exported: string;
  /** Display, mode and Control Panel preferences */
  display: object;
  /** Voice choices */
  voices: object;
}

/**
 * What an import did. `applied` counts the preferences recognized and kept;
 * `skipped` those that weren't recognized (unknown names, perhaps from
 * another version) or had the wrong kind of value.
 * @public
 */
export interface PreferencesImportResult {
  /** True if anything was recognized and applied */
  ok: boolean;
  /** Preferences recognized and applied */
  applied: number;
  /** Entries skipped: unknown names or the wrong kind of value */
  skipped: number;
}

/**
 * One preference an import would change: its current saved value and the
 * imported one (`undefined` means the default).
 * @public
 */
export interface PreferenceChange {
  /** Identifies the change, for importPreferences()' `only` option */
  key: string;
  /** What it is, for people (localized where a label exists) */
  label: string;
  /** The setting path it corresponds to, if any */
  path?: string;
  /** The current saved value; undefined when it's at its default */
  from: unknown;
  /** The imported value; undefined when it goes back to its default */
  to: unknown;
  /** The setting's default value, when known */
  defaultValue?: unknown;
}

/**
 * What an import would do: the result it would report, and every
 * preference it would change.
 * @public
 */
export interface PreferencesImportPreview extends PreferencesImportResult {
  changes: PreferenceChange[];
}

/**
 * Options for importPreferences().
 * @public
 */
export interface PreferencesImportOptions {
  /**
   * Apply only these changes (keys from previewImport()); every other
   * saved preference keeps its current value. Default: replace everything
   * with the file's.
   */
  only?: readonly string[];
}

// A JSON object, as opposed to null, an array or a primitive. Import files
// are untrusted, so every section and nested map is checked with this
// before its entries are read.
const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

// The stored display fields UserPreferenceManager handles by name, with the kind
// of value each takes (the PATH_PREFS and panel color fields are checked
// against their settings' defaults instead)
const DISPLAY_FIELD_TYPES: Record<string, 'string' | 'number' | 'boolean'> = {
  theme: 'string', contrast: 'string', contrastLevel: 'number',
  forcedColors: 'string', invertedColors: 'string',
  backgroundColorLight: 'string', backgroundColorDark: 'string',
  lowVisionThemeDefault: 'string', lowVisionContrastDefault: 'string',
  lowVisionContrastLevel: 'number', lowVisionColorPalette: 'boolean',
  lowVisionFontScale: 'number', lowVisionIsVertGridlines: 'boolean',
  lowVisionDisableAnimations: 'boolean', lowVisionIsFullscreen: 'boolean',
};

// The setting path each stored display field corresponds to, for labels
// It's also the list of named fields the import's reset puts back to their
// defaults (reapplySavedPreferences()), so a field stored by name must be
// listed here as well as in DISPLAY_FIELD_TYPES.
/** @internal Exported for the import tests */
export const DISPLAY_FIELD_PATHS: Record<string, string> = {
  theme: 'color.themeMode', contrast: 'color.contrastMode', contrastLevel: 'color.contrastLevel',
  forcedColors: 'color.forcedColorsMode', invertedColors: 'color.invertedColorsMode',
  backgroundColorLight: 'color.backgroundColorLight', backgroundColorDark: 'color.backgroundColorDark',
  lowVisionThemeDefault: 'color.lowVisionThemeDefault', lowVisionContrastDefault: 'color.lowVisionContrastDefault',
  lowVisionContrastLevel: 'color.lowVisionContrastLevel', lowVisionColorPalette: 'color.lowVisionColorPalette',
  lowVisionFontScale: 'ui.lowVisionFontScale', lowVisionIsVertGridlines: 'ui.lowVisionIsVertGridlines',
  lowVisionDisableAnimations: 'ui.lowVisionDisableAnimations', lowVisionIsFullscreen: 'ui.lowVisionIsFullscreen',
};

// The voice store's fields, and the strings that name them
// The four map fields hold one entry per language ({ 'en-US': … }); each
// entry counts as its own preference. System and downloaded voices share
// the same two labels, since the dialog calls both "voice" and "voice
// language".
const VOICE_MAP_FIELDS = ['voiceURIByLang', 'localeByLang', 'hostedVoiceURIByLang', 'hostedLocaleByLang'];
const VOICE_FIELD_LABELS: Record<string, string> = {
  voiceURIByLang: 'cpanel.tabs.audio.voices_dialog.voice',
  localeByLang: 'cpanel.tabs.audio.voices_dialog.voice_language',
  hostedVoiceURIByLang: 'cpanel.tabs.audio.voices_dialog.voice',
  hostedLocaleByLang: 'cpanel.tabs.audio.voices_dialog.voice_language',
  useHostedVoices: 'cpanel.tabs.audio.voices_dialog.voice_use_hosted',
};

/** The stores flattened to one entry per preference, keyed as in PreferenceChange */
// Keys are 'settings.<setting path>' for prefs.settings, 'display.<field>'
// for the other display fields, 'voices.<field>.<lang>' for the voice maps
// and 'voices.<field>' otherwise. One flat map per side lets previewImport()
// compare the current and imported stores entry by entry, and lets
// importPreferences() take just the chosen keys (setFlatPref() undoes it).
function flattenPrefs(display: Record<string, unknown>, voices: Record<string, unknown>): Map<string, unknown> {
  const out = new Map<string, unknown>();
  for (const [field, value] of Object.entries(display)) {
    if (field === 'settings' && isPlainObject(value)) {
      for (const [path, v] of Object.entries(value)) out.set(`settings.${path}`, v);
    } else if (field === 'keymap' && isPlainObject(value)) {
      // Each action's keys are one preference, so the import preview lists
      // (and the user can choose) them action by action
      for (const [action, v] of Object.entries(value)) out.set(`keymap.${action}`, v);
    } else if (field === 'palettes' && isPlainObject(value)) {
      // As for keys: each palette is one preference in the import preview
      for (const [key, v] of Object.entries(value)) out.set(`palettes.${key}`, v);
    } else if (field === 'styleEdits' && isPlainObject(value)) {
      // Each style's changes are one preference, by the style's name
      for (const [name, v] of Object.entries(value)) out.set(`styleEdits.${name}`, v);
    } else if (field === 'styles' && isPlainObject(value)) {
      // Each of the reader's styles is one preference, as palettes are
      for (const [key, v] of Object.entries(value)) out.set(`styles.${key}`, v);
    } else if (field === 'keymapPreset') {
      // Which preset the keys came from: not a change of its own

    } else {
      out.set(`display.${field}`, value);
    }
  }
  for (const [field, value] of Object.entries(voices)) {
    if (VOICE_MAP_FIELDS.includes(field) && isPlainObject(value)) {
      for (const [lang, v] of Object.entries(value)) out.set(`voices.${field}.${lang}`, v);
    } else {
      out.set(`voices.${field}`, value);
    }
  }
  return out;
}

/** Set (or, for undefined, remove) one flattened entry in the stores */
// The reverse of flattenPrefs(), for one key. Removing an entry is how a
// chosen change goes back to its default. The settings and voice maps are
// copied before they're changed, so a map shared with another store object
// is never edited in place.
function setFlatPref(display: Record<string, unknown>, voices: Record<string, unknown>, key: string, value: unknown) {
  // Only the first segment is the section; setting paths keep their dots
  const [section, ...rest] = key.split('.');
  const put = (obj: Record<string, unknown>, k: string) => {
    if (value === undefined) delete obj[k]; else obj[k] = value;
  };
  if (section === 'settings') {
    const settings = isPlainObject(display.settings) ? { ...display.settings } : {};
    put(settings, rest.join('.'));
    display.settings = settings;
  } else if (section === 'keymap') {
    // One action's keys (keymap.<action>). An empty keymap is dropped, so
    // "no key changes" is always stored as no keymap field.
    const keymap = isPlainObject(display.keymap) ? { ...display.keymap } : {};
    put(keymap, rest.join('.'));
    if (Object.keys(keymap).length) display.keymap = keymap; else delete display.keymap;
  } else if (section === 'palettes') {
    // The reverse of flattenPrefs(): one palette back into the palettes
    // object, dropping the object when the last one is removed
    const palettes = isPlainObject(display.palettes) ? { ...display.palettes } : {};
    put(palettes, rest.join('.'));
    if (Object.keys(palettes).length) display.palettes = palettes; else delete display.palettes;
  } else if (section === 'styleEdits') {
    // One style's changes, by its name (which may hold dots)
    const edits = isPlainObject(display.styleEdits) ? { ...display.styleEdits } : {};
    put(edits, rest.join('.'));
    if (Object.keys(edits).length) display.styleEdits = edits; else delete display.styleEdits;
  } else if (section === 'styles') {
    // One of the reader's styles, by its key
    const styles = isPlainObject(display.styles) ? { ...display.styles } : {};
    put(styles, rest.join('.'));
    if (Object.keys(styles).length) display.styles = styles; else delete display.styles;
  } else if (section === 'display') {
    put(display, rest.join('.'));
  } else if (section === 'voices' && rest.length > 1 && VOICE_MAP_FIELDS.includes(rest[0])) {
    // 'voices.<map field>.<lang>': one language's entry in a voice map
    const map = isPlainObject(voices[rest[0]]) ? { ...(voices[rest[0]] as object) } as Record<string, unknown> : {};
    put(map, rest.slice(1).join('.'));
    voices[rest[0]] = map;
  } else if (section === 'voices') {
    put(voices, rest.join('.'));
  }
}

// A list of key bindings in one standard form: key IDs normalized, sorted,
// arguments kept. Unreadable keys are dropped.
function normalizeBindings(list: readonly KeyBinding[]): { keyID: string; args?: Record<string, unknown> }[] {
  return list.flatMap(binding => {
    const written = typeof binding === 'string' ? binding : binding.keyID;
    const keyID = normalizeKeyId(written);
    if (!keyID) return [];
    const args = typeof binding === 'string' ? undefined : binding.args;
    return [args && Object.keys(args).length ? { keyID, args } : { keyID }];
    // Sorted, so the same keys in another order compare as equal
  }).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

// Key bindings as stored: the standard form, with plain key IDs where there
// are no arguments
function toStoredBindings(list: readonly KeyBinding[]): KeyBinding[] {
  return normalizeBindings(list)
    .map(b => b.args ? { keyID: b.keyID, args: b.args as Record<string, string | number | boolean> } : b.keyID);
}

// Whether two lists of key bindings are the same keys
function sameBindings(a: readonly KeyBinding[], b: readonly KeyBinding[]): boolean {
  return JSON.stringify(normalizeBindings(a)) === JSON.stringify(normalizeBindings(b));
}

// Whether two overlays change the same actions to the same keys
function sameOverlays(a: Record<string, readonly KeyBinding[] | undefined>, b: Record<string, readonly KeyBinding[] | undefined>) {
  const actions = new Set([...Object.keys(a), ...Object.keys(b)]);
  // An action changed in only one of them is a difference
  return [...actions].every(action => a[action] && b[action] && sameBindings(a[action]!, b[action]!));
}

// The bindings in an imported or stored keymap that can be used: for actions
// that exist, keys that can be read, arguments that are plain values. Each
// action counts as one preference.
function sanitizeKeymap(input: unknown) {
  const keymap: Record<string, KeyBinding[]> = {};
  let applied = 0, skipped = 0;
  // A keymap that isn't an object is one skipped preference (none if absent)
  if (!isPlainObject(input)) return { keymap, applied, skipped: input === undefined ? 0 : 1 };
  for (const [action, list] of Object.entries(input)) {
    // Own names only: `in` would also accept names every object inherits
    // ("constructor", "__proto__")
    if (!Object.hasOwn(actionMap, action) || !Array.isArray(list)) {
      skipped++;
      continue;
    }
    const bindings: KeyBinding[] = [];
    // Each unreadable key is skipped on its own; the action's readable keys
    // are still used
    for (const binding of list) {
      const written = typeof binding === 'string' ? binding
        : isPlainObject(binding) && typeof binding.keyID === 'string' ? binding.keyID : undefined;
      const keyID = written === undefined ? null : normalizeKeyId(written);
      if (!keyID) {
        skipped++;
        continue;
      }
      const args = isPlainObject(binding) && isPlainObject(binding.args)
        && Object.values(binding.args).every(v => ['string', 'number', 'boolean'].includes(typeof v))
        ? binding.args as Record<string, string | number | boolean> : undefined;
      bindings.push(args ? { keyID, args } : keyID);
    }
    // Keys given, but none readable: leave the action as it is rather than
    // with no key (each key was counted as skipped above). An empty list
    // given as such is kept: it's an action the user left without a key.
    if (list.length && !bindings.length) continue;
    keymap[action] = toStoredBindings(bindings);
    applied++;
  }
  return { keymap, applied, skipped };
}

/** The default value of a setting path, or undefined if there's no such setting */
// SettingsManager.get() throws for an unknown path (or a group), which an
// import file can name; undefined lets callers count it as skipped. The
// callers compare `typeof` against this default to check a value's kind.
function settingDefault(path: string): ConfigSetting | undefined {
  try {
    return SettingsManager.get(path, defaultConfig as unknown as ConfigGroup);
  } catch {
    return undefined;
  }
}

/** A palette the user made in the Custom Palette dialog, as saved */
export interface StoredPalette {
  /** Its name: the first 12 characters are shown on its card, all of it in
      the card's tooltip and the import list */
  name: string;
  /** Its colors, in order, each with a name (used where a series' color is named) */
  colors: { name: string; value: string }[];
}

// Saved palettes' keys start with USER_PALETTE_PREFIX, so they can't clash
// with built-in ones

// The palettes in an imported or stored set that can be used: keys with the
// user prefix, a name and at least one color, each color a
// name and a CSS color string. Each palette counts as one preference.
function sanitizePalettes(input: unknown) {
  const palettes: Record<string, StoredPalette> = {};
  let applied = 0, skipped = 0;
  // No palettes at all is fine; anything else that isn't an object is one
  // bad preference
  if (!isPlainObject(input)) return { palettes, applied, skipped: input === undefined ? 0 : 1 };
  for (const [key, value] of Object.entries(input)) {
    // Bad colors are dropped one by one; the palette is kept if any are
    // left. The prefix check keeps imports from replacing built-in palettes.
    const colors = isPlainObject(value) && Array.isArray(value.colors)
      ? value.colors.filter((c): c is { name: string; value: string } =>
        isPlainObject(c) && typeof c.name === 'string' && typeof c.value === 'string' && !!c.value)
      : [];
    if (key.startsWith(USER_PALETTE_PREFIX) && isPlainObject(value)
      && typeof value.name === 'string' && colors.length) {
      palettes[key] = {
        name: value.name,
        colors: colors.map(c => ({ name: c.name, value: c.value })),
      };
      applied++;
    } else {
      skipped++;
    }
  }
  return { palettes, applied, skipped };
}

// The reader's changes to authors' styles (styleEdits) in an imported or
// stored set that can be used: each style's settings that exist, with a
// value of the setting's kind, and not the style choice itself. Each
// style's changes count as one preference, kept if any of its settings are.
function sanitizeStyleEdits(input: unknown) {
  const styleEdits: Record<string, Record<string, ConfigSetting>> = {};
  let applied = 0, skipped = 0;
  if (!isPlainObject(input)) return { styleEdits, applied, skipped: input === undefined ? 0 : 1 };
  for (const [name, edits] of Object.entries(input)) {
    const kept: Record<string, ConfigSetting> = {};
    if (isPlainObject(edits)) {
      for (const [rawPath, value] of Object.entries(edits)) {
        const path = SettingsManager.canonicalPath(rawPath);
        const fallback = settingDefault(path);
        if (fallback !== undefined && typeof value === typeof fallback
          && !['chart.style', 'chart.styleBasis'].includes(path)) {
          kept[path] = value as ConfigSetting;
        }
      }
    }
    if (Object.keys(kept).length) {
      styleEdits[name] = kept;
      applied++;
    } else {
      skipped++;
    }
  }
  return { styleEdits, applied, skipped };
}

/** A chart style the reader made (New in the Chart Style dialog), as saved */
export interface StoredStyle {
  /** Its name, shown in the Style dropdown */
  name: string;
  /** The built-in style it's based on, under its settings */
  basis: 'standard' | 'minimal';
  /** Its settings, by setting path: where it differs from its basis */
  settings: Record<string, ConfigSetting>;
}

/** The keys of the reader's own styles (chart.style) start with this, as their palettes' do */
export const USER_STYLE_PREFIX = 'user-style-';

// A style's settings that can be used: settings that exist, with a value of
// the setting's kind, and not the style choice itself (as for styleEdits)
function sanitizeStyleSettings(input: unknown): Record<string, ConfigSetting> {
  const kept: Record<string, ConfigSetting> = {};
  if (!isPlainObject(input)) return kept;
  for (const [rawPath, value] of Object.entries(input)) {
    const path = SettingsManager.canonicalPath(rawPath);
    const fallback = settingDefault(path);
    if (fallback !== undefined && typeof value === typeof fallback
      && !['chart.style', 'chart.styleBasis'].includes(path)) {
      kept[path] = value as ConfigSetting;
    }
  }
  return kept;
}

// The reader's own styles in an imported or stored set that can be used:
// keys with the user prefix (so an import can't replace a built-in style),
// a name, and a basis of Standard or Minimal. Each style counts as one
// preference.
function sanitizeStyles(input: unknown) {
  const styles: Record<string, StoredStyle> = {};
  let applied = 0, skipped = 0;
  if (!isPlainObject(input)) return { styles, applied, skipped: input === undefined ? 0 : 1 };
  for (const [key, value] of Object.entries(input)) {
    if (key.startsWith(USER_STYLE_PREFIX) && isPlainObject(value) && typeof value.name === 'string'
      && (value.basis === 'standard' || value.basis === 'minimal')) {
      styles[key] = { name: value.name, basis: value.basis, settings: sanitizeStyleSettings(value.settings) };
      applied++;
    } else {
      skipped++;
    }
  }
  return { styles, applied, skipped };
}

/** Shape of what is persisted to localStorage. */
export interface StoredUserPreferences {
  theme?: 'auto' | 'light' | 'dark';
  contrast?: ContrastMode;
  /** Stored only when contrast === 'custom'. */
  contrastLevel?: number;
  forcedColors?: 'system' | 'respect';
  invertedColors?: 'system' | 'adapt';
  /** Per-mode explicit background colors. Stored independently so switching themes restores each mode's choice. */
  backgroundColorLight?: string;
  backgroundColorDark?: string;
  /** Low-vision mode default preferences (what gets applied when low-vision mode is enabled). */
  lowVisionThemeDefault?: 'auto' | 'light' | 'dark';
  lowVisionContrastDefault?: ContrastMode;
  lowVisionContrastLevel?: number;
  lowVisionColorPalette?: boolean;
  lowVisionFontScale?: number;
  lowVisionIsVertGridlines?: boolean;
  lowVisionDisableAnimations?: boolean;
  lowVisionIsFullscreen?: boolean;
  // The Control Panel theme colors from the Control Panel Settings pickers
  // (controlPanel.themeColor, themeColorLight, themeContrastColor). Saved
  // only while the user has chosen a color; a color set back to its default
  // is removed, so the page's theme applies again.
  panelThemeColor?: string;
  panelThemeColorLight?: string;
  panelThemeContrastColor?: string;
  // What Dyslexia mode applies to, and the typography it uses (ui.dyslexia.*,
  // set in the Dyslexia Settings dialog). Saved only while different from
  // the default, like the panel colors.
  dyslexiaApplyTo?: 'captions' | 'chart' | 'both';
  dyslexiaFontFamily?: string;
  dyslexiaFontSize?: number;
  dyslexiaLetterSpacing?: number;
  dyslexiaWordSpacing?: number;
  dyslexiaLineHeight?: number;
  // Whether Dyslexia mode shows the crosshair
  dyslexiaCrosshair?: boolean;
  // Whether Dyslexia mode's values win over Minimal's where both set a
  // setting: whichever the reader turned on last
  dyslexiaOverMinimal?: boolean;
  // Whether Dyslexia mode is on, so it stays on for a dyslexic user across
  // visits
  dyslexiaMode?: boolean;
  // The chart style chosen, kept across visits the same way: Standard,
  // Minimal, or one of the reader's own (a key in styles), used on every
  // chart in place of its author's style. Not saved for the default (each
  // chart's author's style) or As authored
  chartStyle?: string;
  // The focus ring colors, saved only while changed from the default: the
  // ones for a ring the page turns on, and low-vision mode's own, from the
  // Low Vision dialog's pickers
  focusRingHaloColor?: string;
  focusRingInnerColor?: string;
  lowVisionFocusRingHaloColor?: string;
  lowVisionFocusRingInnerColor?: string;
  // Every other Control Panel setting the user has changed from its
  // default, by setting path (see SAVED_SETTING_PATHS)
  settings?: Record<string, ConfigSetting>;
  // The Crosshair Settings dialog's choices, saved only while changed from
  // the default
  crosshairIsShown?: boolean;
  crosshairTarget?: 'allDatapoints' | 'closestDatapoint' | 'pointer';
  crosshairLineStyle?: 'dashed' | 'solid';
  crosshairWidth?: number;
  crosshairColor?: string;
  // The user's own keys, by action (an overlay on action_map.json's
  // defaults; see KeymapOverlay). Saved only for actions whose keys differ
  // from their defaults.
  keymap?: Record<string, KeyBinding[]>;
  // The keyboard preset last applied (JAWS and NVDA have the same keys, so
  // the keys alone can't tell which); it's in effect while keymap is
  // exactly that preset
  keymapPreset?: KeymapPreset;
  // The palettes the user made in the Custom Palette dialog, by palette key
  // (USER_PALETTE_PREFIX and a number). Which palette is chosen is saved
  // with the other settings (color.colorPalette).
  palettes?: Record<string, StoredPalette>;
  // The reader's changes to authors' styles, by the style's name ('' for
  // an unnamed one), each by setting path: made while that style is the
  // chart style, to a setting it sets, and applied only where it's the
  // chart style (ParaState's author's-style overlay). Minimal's are its
  // ui.minimal.* settings instead.
  styleEdits?: Record<string, Record<string, ConfigSetting>>;
  // The chart styles the reader made, by key (USER_STYLE_PREFIX and a
  // number), in the order made. Which one is chosen is chartStyle.
  styles?: Record<string, StoredStyle>;
}

// Setting path -> stored field, for the preferences saved while different
// from their defaults and applied by path on load (PATH_PREFS)
const DYSLEXIA_PREFS = {
  'ui.dyslexia.applyTo': 'dyslexiaApplyTo',
  'ui.dyslexia.fontFamily': 'dyslexiaFontFamily',
  'ui.dyslexia.fontSize': 'dyslexiaFontSize',
  'ui.dyslexia.letterSpacing': 'dyslexiaLetterSpacing',
  'ui.dyslexia.wordSpacing': 'dyslexiaWordSpacing',
  'ui.dyslexia.lineHeight': 'dyslexiaLineHeight',
  'ui.dyslexia.isCrosshairShown': 'dyslexiaCrosshair',
} as const;

// The focus ring colors: a ring the page turns on, and low-vision mode's own
// (the Low Vision dialog's pickers)
const FOCUS_RING_PREFS = {
  'ui.focusRingHaloColor': 'focusRingHaloColor',
  'ui.focusRingInnerColor': 'focusRingInnerColor',
  'ui.lowVisionFocusRingHaloColor': 'lowVisionFocusRingHaloColor',
  'ui.lowVisionFocusRingInnerColor': 'lowVisionFocusRingInnerColor',
} as const;

// The Crosshair Settings dialog's settings. Dyslexia mode's own showing of
// the crosshair isn't saved here: ParaView makes that change without saving.
const CROSSHAIR_PREFS = {
  'crosshair.isShown': 'crosshairIsShown',
  'crosshair.target': 'crosshairTarget',
  'crosshair.lineStyle': 'crosshairLineStyle',
  'crosshair.width': 'crosshairWidth',
  'crosshair.color': 'crosshairColor',
} as const;

// Dyslexia mode itself. Last, so on load its typography and the saved
// crosshair options are in place before the mode turns on (it only fills in
// crosshair options still at their defaults).
const MODE_PREFS = {
  // Which of Dyslexia mode and Minimal wins where both set a setting,
  // whichever the reader turned on last (ParaState._restyleIfNeeded())
  'ui.dyslexia.isOverMinimal': 'dyslexiaOverMinimal',
  'ui.isDyslexiaModeEnabled': 'dyslexiaMode',
  // The chart style, saved like Dyslexia mode, "standard" included, so a
  // reader who chooses the plain look keeps it on every chart, authored
  // styles included; the default (the author's style) isn't saved, nor is
  // As authored. Choosing it rebuilds the config
  // (ParaState._restyleIfNeeded()).
  'chart.style': 'chartStyle',
} as const;

// All of the above. The spread keeps their order, which is the order they're
// applied on load, so MODE_PREFS must stay last.
/** @internal Exported for the import tests */
export const PATH_PREFS = { ...DYSLEXIA_PREFS, ...FOCUS_RING_PREFS, ...CROSSHAIR_PREFS, ...MODE_PREFS };

// Settings with a Control Panel control that are NOT saved as the user's
// preference:
// - ones that belong to a particular chart's design or data (its size and
//   y-range, which data columns it plots, and every chart type's own
//   options: a pie's ring thickness, a line's width, histogram bins, and so
//   on), which would otherwise follow the user to every chart;
// - per-legend settings (stored per legend instance);
// - momentary states (fullscreen, Tour Guide running or paused);
// - the low-vision and tactile mode switches themselves (their settings are
//   saved, but the modes aren't turned on by a saved preference; Dyslexia
//   mode is, see MODE_PREFS);
// - ones UserPreferenceManager already saves or derives in its own way (theme,
//   contrast, dark mode, the panel colors and the PATH_PREFS above).
// The first two kinds of NOT_SAVED (a chart's design and data, and its
// legends), which isPerChartSetting() also uses
const PER_CHART: RegExp[] = [
  // The chart's size
  /^chart\.(width|height)$/,
  // Its y-range, under any chart type (type.line.minYValue, …)
  /\.(min|max)YValue$/,
  // Which data columns it plots (xFacet, yFacet, labelFacet, groupingFacet,
  // bubbleFacet)
  /Facet$/,
  /^type\.histogram\.bins$/,
  // Every chart type's own options (type.pie.annularThickness,
  // type.scatter.isShowTrendLine, …). They're the chart's design, set by
  // its author, not the user's preference; no mode sets any of them. (They
  // were saved before, so a ring thickness chosen on one pie followed the
  // user to every pie.) The exceptions are in CHART_TYPE_PREFS below.
  /^type\./,
  /^legend\./,
];

const NOT_SAVED: RegExp[] = [
  ...PER_CHART,
  /^ui\.(isFullscreenEnabled|isTourGuideEnabled|isTourGuidePaused)$/,
  /^ui\.isLowVisionModeEnabled$/,
  /^chart\.isTactileEnabled$/,
  // Saved as the stored theme, contrast and contrastLevel fields instead;
  // isDarkModeEnabled is resolved from the theme, never chosen
  /^color\.(themeMode|contrastMode|contrastLevel|isDarkModeEnabled)$/,
  // Saved as the panelThemeColor… fields (PANEL_COLOR_PREFS)
  /^controlPanel\.(themeColor|themeColorLight|themeContrastColor)$/,
];

// Chart type options that ARE the user's preference, though NOT_SAVED and
// Chart Type Options would otherwise leave them out: how thick lines are
// and whether datapoint symbols show are about how easily the user can
// see the chart, not about any one chart's design.
// (The label lines' width too, like the line width: how thick lines are)
const CHART_TYPE_PREFS: readonly string[] = ['type.line.lineWidth', 'type.line.leaderLineWidth',
  'chart.isDrawSymbols'];

/**
 * Whether the setting at `path` belongs to a particular chart's design or
 * data (its size, y-range, data columns, chart-type options, and legends)
 * rather than to how it looks. An author's per-chart settings stay when the
 * reader switches the author's style off (config_cascade.ts,
 * readAuthorSettings()). The CHART_TYPE_PREFS are the reader's, so they're
 * not per-chart.
 */
export function isPerChartSetting(path: string): boolean {
  return !CHART_TYPE_PREFS.includes(path) && PER_CHART.some(re => re.test(path));
}

/**
 * Every setting the Control Panel offers (it has a `control` in its
 * metadata) that's saved as a user preference, by setting path. Includes
 * self-voicing and sonification on/off, color vision and the color palette
 * (Dyslexia mode is in MODE_PREFS; low-vision and tactile mode are
 * deliberately not saved). Built from the metadata, so a setting added to
 * the Control Panel later is saved too. Only paths that exist in the config:
 * some metadata groups are chart-family templates (type.pastry, type.plane)
 * whose settings exist under each chart type that uses them (type.pie,
 * type.donut, …), so those are expanded to the real paths.
 */
export const SAVED_SETTING_PATHS: readonly string[] = (() => {
  // Every real setting path in the default config. Runs once, at module load.
  const existing = Object.keys(SettingsManager.getAllSettings(defaultConfig as unknown as ConfigGroup));
  const paths = new Set<string>();
  for (const [group, meta] of Object.entries(configMetadata)) {
    for (const [name, setting] of Object.entries(meta?.settings ?? {})) {
      // No control: not something the user can change in the panel
      if (!(setting as { control?: string }).control) continue;
      const path = group ? `${group}.${name}` : name;
      // Shown in Chart Type Options: this chart type's own options, the
      // chart's design rather than the user's preference, like the type.*
      // settings in NOT_SAVED, unless it's one of CHART_TYPE_PREFS. (The
      // view's name is CHART_TYPE_VIEW in chart_type_dialog.ts; written out
      // here to keep state code from importing the Control Panel.)
      if ((setting as { parentView?: string }).parentView === 'controlPanel.tabs.chart.chart'
        && !CHART_TYPE_PREFS.includes(path)) continue;
      if (existing.includes(path)) {
        paths.add(path);
      } else if (path.startsWith('type.')) {
        // A template path (type.pastry.<rest>): add <rest> under every chart
        // type that has it (type.pie.<rest>, type.donut.<rest>, …). This
        // matches by the path's tail only, so it relies on chart types not
        // reusing a template's setting names for something else.
        const rest = path.split('.').slice(2).join('.');
        for (const real of existing) {
          if (/^type\.[^.]+\./.test(real) && real.split('.').slice(2).join('.') === rest) {
            paths.add(real);
          }
        }
      }
    }
  }
  // Leave out the PATH_PREFS (saved under their own fields) and NOT_SAVED,
  // but keep CHART_TYPE_PREFS, which NOT_SAVED's type.* rule would catch
  return [...paths].filter(path => !(path in PATH_PREFS)
    && (CHART_TYPE_PREFS.includes(path) || !NOT_SAVED.some(re => re.test(path))));
})();

// RESET ALL: the keys of its entries that aren't settings (previewReset(),
// resetSelected())
/** The user's own palettes */
export const RESET_PALETTES = 'store:palettes';
/** The user's key changes */
export const RESET_KEYS = 'store:keymap';
/** The user's voice choices (the voice preferences store) */
export const RESET_VOICES = 'store:voices';
/** The reader's changes to authors' styles (styleEdits) */
export const RESET_STYLE_EDITS = 'store:styleEdits';
/** The reader's own styles */
export const RESET_STYLES = 'store:styles';
const STORE_RESETS: readonly string[] = [RESET_PALETTES, RESET_KEYS, RESET_VOICES, RESET_STYLE_EDITS, RESET_STYLES];
// Values the manager or the system works out, never the user's choice, so
// Reset all doesn't list them
/** @internal Also left out of the Chart Style dialog's list (ParaState.styleSettings()) */
export const RESOLVED_PATHS = ['color.isDarkModeEnabled', 'color.backgroundColor',
  'color.themeSource', 'color.contrastSource'];

// Control Panel theme color setting key -> stored field
/** @internal Exported for the import tests */
export const PANEL_COLOR_PREFS = {
  themeColor: 'panelThemeColor',
  themeColorLight: 'panelThemeColorLight',
  themeContrastColor: 'panelThemeContrastColor',
} as const;

/**
 * The reader's saved preferences as settings, by setting path: the reader's
 * layer of the config cascade (config_cascade.ts). Pure, so what a set of
 * saved preferences does to the config is unit-tested without a chart.
 * In four groups, applied on load in this order (_loadAndApply()):
 * - `byName`: the fields stored by name (theme, contrast, the background
 *   colors, the low-vision defaults), with where the theme and contrast came
 *   from (themeSource, contrastSource);
 * - `byPath`: the PATH_PREFS, in their order (the modes last);
 * - `panelColors`: the Control Panel theme colors;
 * - `settings`: every other saved setting, by its current path
 *   (SETTING_ALIASES), kept only if it's still saved (SAVED_SETTING_PATHS)
 *   and its value is of the default's kind, as an import checks.
 * The palettes and keys aren't settings, so aren't here.
 */
export interface ReaderSettings {
  byName: SettingsInput;
  byPath: SettingsInput;
  panelColors: SettingsInput;
  settings: SettingsInput;
}

export function readerSettings(prefs: Partial<StoredUserPreferences>): ReaderSettings {
  const byName: SettingsInput = {};
  if (prefs.theme !== undefined) {
    byName['color.themeMode'] = prefs.theme;
    byName['color.themeSource'] = prefs.theme === 'auto' ? 'system' : 'user';
  }
  if (prefs.contrast !== undefined) {
    byName['color.contrastMode'] = prefs.contrast;
    byName['color.contrastSource'] = prefs.contrast === 'system' ? 'system' : 'user';
    // Custom contrast without a saved level (saved before levels were) gets
    // the default level, not whatever was in effect. A level is used only
    // with custom contrast; the named ones have their own.
    if (prefs.contrast === 'custom') {
      byName['color.contrastLevel'] = prefs.contrastLevel ?? defaultConfig.color.contrastLevel;
    }
  }
  // The other fields stored by name, each straight to its setting
  for (const [field, path] of Object.entries(DISPLAY_FIELD_PATHS)) {
    if (['theme', 'contrast', 'contrastLevel'].includes(field)) continue;
    const value = (prefs as Record<string, unknown>)[field];
    if (value !== undefined) byName[path] = value as ConfigSetting;
  }
  const byPath: SettingsInput = {};
  for (const [path, field] of Object.entries(PATH_PREFS)) {
    if (prefs[field] === undefined) continue;
    // A chosen style of the reader's that's gone (deleted, or not in an
    // import of some changes only): the default, each chart's author's
    // style. Not saved, so the choice comes back if the style does.
    if (path === 'chart.style' && String(prefs[field]).startsWith(USER_STYLE_PREFIX)
      && !sanitizeStyles(prefs.styles).styles[String(prefs[field])]) continue;
    byPath[path] = prefs[field]!;
  }
  const panelColors: SettingsInput = {};
  for (const [setting, field] of Object.entries(PANEL_COLOR_PREFS)) {
    if (prefs[field] !== undefined) panelColors[`controlPanel.${setting}`] = prefs[field]!;
  }
  const settings: SettingsInput = {};
  for (const [stored, value] of Object.entries(prefs.settings ?? {})) {
    const path = SettingsManager.canonicalPath(stored);
    if (SAVED_SETTING_PATHS.includes(path) && typeof value === typeof settingDefault(path)) {
      settings[path] = value;
    }
  }
  return { byName, byPath, panelColors, settings };
}

/**
 * The reader's layer of the config cascade, as one map: readerSettings()'s
 * groups in the order they're applied
 */
export function readerLayer(prefs: Partial<StoredUserPreferences>): SettingsInput {
  const { byName, byPath, panelColors, settings } = readerSettings(prefs);
  return { ...byName, ...byPath, ...panelColors, ...settings };
}

/** Live system media-query state (never persisted). */
export interface SystemColorState {
  prefersDark: boolean;
  prefersMore: boolean;
  prefersLess: boolean;
  forcedColorsActive: boolean;
  invertedColorsActive: boolean;
}

type ContrastMode = 'system' | 'lower' | 'normal' | 'higher' | 'custom';
type ThemeMode = 'auto' | 'light' | 'dark';

// Numeric contrastLevel values for each named mode.
const CONTRAST_VALUES: Record<'lower' | 'normal' | 'higher', number> = {
  lower:  0.3,
  normal: 0.6,
  higher: 1.0,
};

/**
 * Manages the user's saved preferences for a single chart instance: the
 * color accessibility preferences (described below), and every other
 * Control Panel preference the user changes (display and reading modes,
 * dialog settings, SAVED_SETTING_PATHS), which it saves on the device,
 * restores on load, and exports and imports.
 *
 * Responsibilities:
 *  - Own the five matchMedia listeners (color-scheme, contrast×2, forced-colors,
 *    inverted-colors) and tear them down when the chart disconnects.
 *  - Load stored user preferences from localStorage on init.
 *  - Resolve the final rendered values (isDarkModeEnabled, contrastLevel,
 *    backgroundColor) by walking the precedence chain and writing them into
 *    paraState via updateConfig.
 *  - Observe config changes to themeMode, contrastMode, and backgroundColor:
 *    persist user-initiated changes to localStorage and update source fields.
 *  - Expose setModeDefault / clearModeDefault for mode-driven changes (skipped
 *    when themeSource === 'user', so explicit user intent is never overwritten).
 *
 * Source tracking:
 *  - A _programmaticUpdate flag distinguishes internal manager updates (mode
 *    defaults, loading from localStorage) from user-initiated changes via the
 *    control panel or API. Only user-initiated changes are persisted.
 *  - _hasUserBackgroundColor tracks whether the user explicitly chose a
 *    background color; when false, _resolve() computes and stores the
 *    theme-appropriate default so the color picker always shows a real color.
 */
export class UserPreferenceManager extends PreferenceManager<StoredUserPreferences> {
  private readonly _paraState: ParaState;
  private readonly _mql = new Map<string, MediaQueryList>();
  private readonly _mqlHandlers = new Map<string, (e: MediaQueryListEvent) => void>();
  private readonly _settingObservers: Array<{ path: string; fn: (o: ConfigSetting, n: ConfigSetting) => void }> = [];
  private _unregisterConfigReset?: () => void;
  private readonly _log: Logger = getLogger('UserPreferenceManager');

  /** True while the manager itself is updating config — suppresses localStorage writes in observers. */
  private _programmaticUpdate = false;

  /**
   * Whether a change now under way is made by code (a mode applying its
   * values, or saved preferences being applied), not by the user
   */
  get isProgrammaticUpdate(): boolean {
    return this._programmaticUpdate;
  }


  constructor(paraState: ParaState) {
    super(USER_PREFS_KEY);
    this._paraState = paraState;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  init(): void {
    // The chart's state reads the saved preferences (and the reader's
    // changes to an author's style) from here while they're applied below,
    // so it has this first
    this._paraState.preferences = this;
    this._setupListeners();
    this._registerSettingObservers();
    this._unregisterConfigReset = this._paraState.onConfigReset(() => this._loadAndApply());
    this._loadAndApply();
  }

  destroy(): void {
    this._unregisterConfigReset?.();
    for (const [key, mql] of this._mql.entries()) {
      const handler = this._mqlHandlers.get(key)!;
      mql.removeEventListener('change', handler);
    }
    this._mql.clear();
    this._mqlHandlers.clear();

    for (const { path, fn } of this._settingObservers) {
      this._paraState.unobserveSetting(path, fn);
    }
    this._settingObservers.length = 0;
  }

  // -------------------------------------------------------------------------
  // Mode-driven default changes (no-op when user has explicitly chosen)
  // -------------------------------------------------------------------------

  /**
   * Run a settings change made by a mode (e.g. Dyslexia mode applying its
   * typography) without saving it as the user's preference, the same guard
   * the manager uses for its own mode defaults. The mode restores the
   * previous values when it turns off.
   */
  /**
   * The reader's saved preferences as settings: the cascade's reader layer
   * (readerLayer()). ParaState puts them back over a rebuild that keeps
   * changes, since a saved choice that matches the author's value doesn't
   * show up as a change.
   */
  savedSettings(): SettingsInput {
    return readerLayer(this.load());
  }

  withoutSaving(change: () => void): void {
    // Restores the previous guard state rather than switching it off, since
    // a mode can turn on (and call this) while saved preferences are being
    // applied
    const previous = this._programmaticUpdate;
    this._programmaticUpdate = true;
    try {
      change();
    } finally {
      this._programmaticUpdate = previous;
    }
  }

  /**
   * Set an action's keys (the user's choice), or go back to its defaults
   * with undefined. Saved, and in effect at once. A list equal to the
   * defaults is saved as no change.
   */
  setActionKeys(action: string, bindings: readonly KeyBinding[] | undefined): void {
    const keymap = { ...(this.load().keymap ?? {}) };
    // The defaults as KeyBindings, to compare in the same form: keys put
    // back by hand are then stored as no change. The saved preset name is
    // left as it is; activeKeymapPreset checks whether it still matches.
    const defaults = this._paraState.keymapManager.defaultKeysForAction(action)
      .map(b => b.args ? { keyID: b.keyId, args: b.args } : b.keyId);
    if (bindings === undefined || sameBindings(bindings, defaults)) {
      delete keymap[action];
    } else {
      keymap[action] = toStoredBindings(bindings);
    }
    this.save({ keymap: Object.keys(keymap).length ? keymap : undefined });
    this._paraState.keymapManager.setOverlay(keymap);
  }

  /**
   * The reader's changes to the author's style named `name` ('' for an
   * unnamed one), by setting path: applied only while it's the chart style
   */
  styleEdits(name: string): Record<string, ConfigSetting> {
    return sanitizeStyleEdits(this.load().styleEdits).styleEdits[name] ?? {};
  }

  /**
   * Save a change the reader made to the author's style named `name`;
   * `undefined` forgets it (the author's value again)
   */
  saveStyleEdit(name: string, path: string, value: ConfigSetting | undefined): void {
    const all = sanitizeStyleEdits(this.load().styleEdits).styleEdits;
    const edits = { ...all[name] };
    if (value === undefined) delete edits[path]; else edits[path] = value;
    if (Object.keys(edits).length) all[name] = edits; else delete all[name];
    // undefined removes the field, so no empty object is saved
    this.save({ styleEdits: Object.keys(all).length ? all : undefined });
  }

  /** Forget every change the reader made to the author's style named `name` */
  clearStyleEdits(name: string): void {
    const all = sanitizeStyleEdits(this.load().styleEdits).styleEdits;
    if (!(name in all)) return;
    delete all[name];
    this.save({ styleEdits: Object.keys(all).length ? all : undefined });
  }

  /** The chart styles the reader has made, by key, in the order made */
  get customStyles(): Record<string, StoredStyle> {
    return sanitizeStyles(this.load().styles).styles;
  }

  /**
   * Save a new style the reader made. Returns its key (for chart.style):
   * the lowest free number, as for palettes.
   */
  addCustomStyle(style: StoredStyle): string {
    const styles = this.customStyles;
    let n = 1;
    while (`${USER_STYLE_PREFIX}${n}` in styles) n++;
    const key = `${USER_STYLE_PREFIX}${n}`;
    styles[key] = style;
    this.save({ styles });
    return key;
  }

  /** Rename one of the reader's styles */
  renameCustomStyle(key: string, name: string): void {
    const styles = this.customStyles;
    if (!(key in styles)) return;
    styles[key] = { ...styles[key], name };
    this.save({ styles });
  }

  /**
   * Set one setting of one of the reader's styles; `undefined` takes it
   * out (its basis's value again)
   */
  setCustomStyleSetting(key: string, path: string, value: ConfigSetting | undefined): void {
    const styles = this.customStyles;
    if (!(key in styles)) return;
    const settings = { ...styles[key].settings };
    if (value === undefined) delete settings[path]; else settings[path] = value;
    styles[key] = { ...styles[key], settings };
    this.save({ styles });
  }

  /** Take every setting out of one of the reader's styles, back to its basis */
  clearCustomStyle(key: string): void {
    const styles = this.customStyles;
    if (!(key in styles)) return;
    styles[key] = { ...styles[key], settings: {} };
    this.save({ styles });
  }

  /**
   * Delete one of the reader's styles. If it's the chart style, the chart
   * goes back to the default, its author's style (which forgets the saved
   * choice).
   */
  deleteCustomStyle(key: string): void {
    const styles = this.customStyles;
    if (!(key in styles)) return;
    delete styles[key];
    this.save({ styles: Object.keys(styles).length ? styles : undefined });
    if (this._paraState.config.chart.style === key) {
      this._paraState.updateConfig(draft => { draft.chart.style = 'author'; });
    } else if (this.load().chartStyle === key) {
      this.save({ chartStyle: undefined });
    }
  }

  /** The palettes the user has made, by palette key, in the order made */
  get userPalettes(): Record<string, StoredPalette> {
    return sanitizePalettes(this.load().palettes).palettes;
  }

  /**
   * Save a new palette the user made, and add it to the chart's palettes.
   * Returns its key (for color.colorPalette).
   */
  addUserPalette(palette: StoredPalette): string {
    const palettes = { ...this.userPalettes };
    // The lowest free number, so a deleted palette's key can be reused.
    // A key like 'user-2' isn't an array index, so a reused key still goes
    // last in the object's order, and the new card comes last.
    let n = 1;
    while (`${USER_PALETTE_PREFIX}${n}` in palettes) n++;
    const key = `${USER_PALETTE_PREFIX}${n}`;
    palettes[key] = palette;
    this.save({ palettes });
    // From what was saved, so the chart has exactly what will load next time
    this._applyPalettes(this.load());
    return key;
  }

  /**
   * Change one of the user's palettes, keeping its key (and its place
   * among the cards). The chart is redrawn if it's the palette in use.
   */
  updateUserPalette(key: string, palette: StoredPalette): void {
    const palettes = this.userPalettes;
    if (!(key in palettes)) return;
    palettes[key] = palette;
    this.save({ palettes });
    this._applyPalettes(this.load());
    // In use as the palette or dark mode's: the setting's value is
    // unchanged, so no observer hears of it
    const color = this._paraState.config.color;
    const inUse = (['colorPalette', 'darkPalette'] as const).filter(name => color[name] === key);
    for (const name of inUse) {
      this._paraState.settingDidChange(`color.${name}`, key, key);
    }
    if (inUse.length) this.refreshContrastWarnings();
  }

  /**
   * Delete one of the user's palettes. If it was in use, the chart goes
   * back to the default palette.
   */
  deleteUserPalette(key: string): void {
    const palettes = this.userPalettes;
    if (!(key in palettes)) return;
    delete palettes[key];
    // undefined removes the field, so no empty palettes object is saved
    this.save({ palettes: Object.keys(palettes).length ? palettes : undefined });
    this._applyPalettes(this.load());
    if (this._paraState.config.color.colorPalette === key) {
      const fallback = settingDefault('color.colorPalette') as string;
      this._paraState.updateConfig(draft => { draft.color.colorPalette = fallback; });
    }
    // As dark mode's palette: back to the same as light ('')
    if (this._paraState.config.color.darkPalette === key) {
      this._paraState.updateConfig(draft => { draft.color.darkPalette = ''; });
    }
  }

  // Give the chart's Colors the stored palettes, checked first (storage can
  // hold anything), replacing any it had
  private _applyPalettes(prefs: Partial<StoredUserPreferences>) {
    this._paraState.colors.setUserPalettes(sanitizePalettes(prefs.palettes).palettes);
  }

  /** Go back to the default keys for every action */
  resetAllKeys(): void {
    this.save({ keymap: undefined, keymapPreset: undefined });
    this._paraState.keymapManager.setOverlay({});
  }

  /**
   * Apply a keyboard preset (see keymap_presets.ts): its key changes
   * replace the user's, saved and in effect at once, as if they'd made them
   */
  applyKeymapPreset(preset: KeymapPreset): void {
    // Ignore a name that isn't a preset (callers outside TypeScript)
    if (!KEYMAP_PRESETS.includes(preset)) return;
    const overlay = presetOverlay(actionMap, preset) as Record<string, KeyBinding[]>;
    const keymap = Object.fromEntries(Object.entries(overlay).map(([action, list]) => [action, toStoredBindings(list)]));
    this.save({ keymap: Object.keys(keymap).length ? keymap : undefined, keymapPreset: preset });
    this._applyKeymap(this.load());
  }

  /**
   * The preset the user's key changes are exactly, if any: the one last
   * applied if they still match it, otherwise the first that matches
   */
  get activeKeymapPreset(): KeymapPreset | undefined {
    const prefs = this.load();
    const saved = prefs.keymap ?? {};
    const matches = (preset: KeymapPreset) =>
      sameOverlays(saved, presetOverlay(actionMap, preset) as Record<string, KeyBinding[]>);
    // JAWS and NVDA give the same keys, so the saved name decides between
    // them; it's trusted only while the keys still match it
    if (prefs.keymapPreset && KEYMAP_PRESETS.includes(prefs.keymapPreset) && matches(prefs.keymapPreset)) {
      return prefs.keymapPreset;
    }
    return KEYMAP_PRESETS.find(matches);
  }

  // The keys in effect: the user's key changes over the defaults
  // (what's stored is cleaned first by sanitizeKeymap, since it may come
  // from an older version or have been edited by hand)
  private _applyKeymap(prefs: Partial<StoredUserPreferences>) {
    this._paraState.keymapManager.setOverlay(sanitizeKeymap(prefs.keymap).keymap as KeymapOverlay);
  }

  /**
   * Everything saved for this user on this device, as one versioned object:
   * the display preferences (this manager's store, including
   * prefs.settings) and the voice choices (the voice preferences store).
   * Future versions are expected to add language preferences and keyboard
   * shortcuts.
   */
  // Static, and read straight from localStorage, because both stores are
  // per device, not per chart: any chart on the page exports the same file.
  // The stores are exported as saved, without checking; import checks them.
  static exportPreferences(): PreferencesFile {
    return {
      format: PREFERENCES_FORMAT,
      version: PREFERENCES_VERSION,
      exported: new Date().toISOString(),
      display: new PreferenceManager<StoredUserPreferences>(USER_PREFS_KEY).load(),
      voices: new PreferenceManager<object>(VOICE_PREFS_KEY).load(),
    };
  }

  /**
   * Replace everything saved with the recognized contents of an exported
   * file, then reapply. Tolerant: any JSON object is accepted (format and
   * version aren't required), every preference that's recognized and has
   * the right kind of value is kept, and the rest are skipped and counted.
   * Settings that were renamed are found under their new names
   * (SettingsManager.canonicalPath). A file without display or voices
   * sections is read as a bare display store. Changes nothing if nothing in
   * it was recognized.
   */
  importPreferences(file: unknown, options: PreferencesImportOptions = {}): PreferencesImportResult {
    // Not an object at all: nothing to count
    const parsed = this._parseImport(file);
    if (!parsed) return { ok: false, applied: 0, skipped: 0 };
    const { display, voices, applied, skipped } = parsed;
    // Nothing recognized: refuse, rather than replace everything with nothing
    if (!applied) return { ok: false, applied, skipped };
    // Without `only`, the file's recognized contents become the new stores
    let newDisplay = display;
    let newVoices = voices;
    if (options.only) {
      // An empty choice is a cancel, not "replace with nothing"
      if (!options.only.length) return { ok: false, applied: 0, skipped };
      // Start from what's saved now, and take only the chosen changes
      // A chosen key the file doesn't have (imported.get() is undefined)
      // removes that entry: the preview listed it as going back to its
      // default. The copies keep this.load()'s object from being edited.
      const current = this._savedStores();
      newDisplay = structuredClone(current.display);
      newVoices = structuredClone(current.voices);
      const imported = flattenPrefs(display, voices);
      for (const key of options.only) {
        setFlatPref(newDisplay, newVoices, key, imported.get(key));
      }
    }
    // Write both stores directly (not through save(), which merges), then
    // apply them as a reload would. Storage can throw (private browsing,
    // quota). Both are written or neither: if the second write throws, the
    // first store is put back as it was, so what's saved still matches
    // what's in effect.
    try {
      const oldDisplay = localStorage.getItem(USER_PREFS_KEY);
      localStorage.setItem(USER_PREFS_KEY, JSON.stringify(newDisplay));
      try {
        localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify(newVoices));
      } catch (e) {
        try {
          if (oldDisplay === null) localStorage.removeItem(USER_PREFS_KEY);
          else localStorage.setItem(USER_PREFS_KEY, oldDisplay);
        } catch {
          // Can't put it back either; nothing more to do
        }
        throw e;
      }
    } catch {
      return { ok: false, applied: 0, skipped };
    }
    this.reapplySavedPreferences();
    // With `only`, `applied` is the number of changes chosen
    return { ok: true, applied: options.only ? options.only.length : applied, skipped };
  }

  /**
   * What importing this file would do, without doing it: the result it
   * would report, and every saved preference it would change, compared
   * with what's saved now. Since an import replaces, preferences the file
   * doesn't mention but that are saved now are listed as going back to
   * their defaults.
   */
  previewImport(file: unknown): PreferencesImportPreview {
    const parsed = this._parseImport(file);
    if (!parsed) return { ok: false, applied: 0, skipped: 0, changes: [] };
    const { display, voices, applied, skipped } = parsed;
    if (!applied) return { ok: false, applied, skipped, changes: [] };
    // The current stores go through the same checks as the file, so both
    // sides use canonical setting paths and drop entries that no longer
    // count (a setting no longer saved, say)
    const current = this._savedStores();
    const before = flattenPrefs(
      this._sanitizeDisplay(current.display).prefs, this._sanitizeVoices(current.voices).prefs);
    const after = flattenPrefs(display, voices);
    const changes: PreferenceChange[] = [];
    // Every key on either side: only before means back to its default, only
    // after means new, both means changed (or the same, and not listed)
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const from = before.get(key);
      const to = after.get(key);
      // Values are primitives; stringify also treats undefined === undefined
      if (JSON.stringify(from) === JSON.stringify(to)) continue;
      changes.push(this._describeChange(key, from, to));
    }
    // Sorted by label, the order the Import Preferences dialog lists them
    changes.sort((a, b) => a.label.localeCompare(b.label));
    return { ok: true, applied, skipped, changes };
  }

  // The recognized contents of an import file, or null if it isn't an object
  private _parseImport(file: unknown) {
    if (!isPlainObject(file)) return null;
    // An exported file has display and voices sections. Without either, the
    // whole object is read as a display store (the localStorage value pasted
    // into a file, for instance), and there are no voice choices.
    const hasSections = 'display' in file || 'voices' in file;
    const display = this._sanitizeDisplay(hasSections ? file.display : file);
    const voices = this._sanitizeVoices(hasSections ? file.voices : undefined);
    return {
      display: display.prefs, voices: voices.prefs,
      applied: display.applied + voices.applied, skipped: display.skipped + voices.skipped,
    };
  }

  // What's saved now, in both stores
  private _savedStores() {
    return {
      display: this.load() as Record<string, unknown>,
      voices: new PreferenceManager<Record<string, unknown>>(VOICE_PREFS_KEY).load(),
    };
  }

  // A change's label, setting path and default, for people
  // The key's section decides where the label comes from: a setting's
  // metadata for settings and display fields with a setting path, the
  // voices dialog's strings for voice choices (with the language in
  // parentheses for a per-language entry), or the raw field name otherwise.
  private _describeChange(key: string, from: unknown, to: unknown): PreferenceChange {
    const [section, ...rest] = key.split('.');
    // Stored field -> setting path, for the fields saved by path; the same
    // map as in _sanitizeDisplay()
    const pathToField = new Map<string, string>([
      ...Object.entries(PATH_PREFS).map(([path, field]) => [field, path] as [string, string]),
      ...Object.entries(PANEL_COLOR_PREFS).map(([k, field]) => [field, `controlPanel.${k}`] as [string, string]),
    ]);
    let path: string | undefined;
    let label: string;
    if (section === 'settings') {
      path = rest.join('.');
      label = this._settingLabel(path);
    } else if (section === 'palettes') {
      // A palette: labeled with its name (the new one's, if it changes)
      const named = (to ?? from) as StoredPalette | undefined;
      const name = named?.name ?? rest.join('.');
      const template = this._localize('cpanel.tabs.colors.custom_palette_dialog.import_label');
      // _localize() returns the path itself when there's no string
      label = template.startsWith('cpanel.') ? `Palette: ${name}` : template.replace('{name}', name);
      // A palette's value is shown as its color names
      const describe = (p: unknown) => p === undefined ? undefined
        : (p as StoredPalette).colors.map(c => c.name).join(', ');
      return { key, label, from: describe(from), to: describe(to) };
    } else if (section === 'styleEdits') {
      // A style's changes: labeled with its name, shown as the settings
      // they change
      const name = rest.join('.');
      label = this._localize('cpanel.tabs.chart.style_dialog.import_label')
        .replace('{name}', name || this._localize('cpanel.tabs.chart.style_author'));
      const describe = (edits: unknown) => edits === undefined ? undefined
        : Object.keys(edits as object).map(p => this._settingLabel(p)).join(', ');
      return { key, label, from: describe(from), to: describe(to) };
    } else if (section === 'styles') {
      // One of the reader's styles: labeled with its name (the new one's,
      // if it changes), shown as the settings it changes
      const named = (to ?? from) as StoredStyle | undefined;
      label = this._localize('cpanel.tabs.chart.style_dialog.import_style_label')
        .replace('{name}', named?.name ?? rest.join('.'));
      const describe = (style: unknown) => style === undefined ? undefined
        : Object.keys((style as StoredStyle).settings ?? {}).map(p => this._settingLabel(p)).join(', ');
      return { key, label, from: describe(from), to: describe(to) };
    } else if (section === 'display') {
      path = DISPLAY_FIELD_PATHS[rest[0]] ?? pathToField.get(rest[0]);
      label = path ? this._settingLabel(path) : rest[0];
    } else if (section === 'keymap') {
      // Keys for an action: labeled with the action, the keys spelled out
      const action = rest.join('.');
      const actionLabel = this._localize(`cpanel.tabs.controls.keys_dialog.actions.${action}`);
      // _localize returns the path itself when there's no string; then the
      // action map's English label, or the action's name, is used
      label = this._localize('cpanel.tabs.controls.keys_dialog.import_label')
        .replace('{action}', actionLabel.startsWith('cpanel.')
          ? actionMap[action as keyof typeof actionMap]?.label ?? action : actionLabel);
      const defaults = this._paraState.keymapManager.defaultKeysForAction(action)
        .map(b => b.args ? { keyID: b.keyId, args: b.args } : b.keyId);
      return {
        key, label,
        from: from === undefined ? undefined : this._formatBindings(from),
        to: to === undefined ? undefined : this._formatBindings(to),
        defaultValue: this._formatBindings(defaults),
      };
    } else {
      const field = rest[0];
      const name = this._localize(VOICE_FIELD_LABELS[field] ?? field);
      label = rest.length > 1 ? `${name} (${rest.slice(1).join('.')})` : name;
    }
    const defaultValue = path ? settingDefault(path) : undefined;
    return { key, label, path, from, to, defaultValue };
  }

  // Key bindings for people, e.g. "Shift+[, End"; "none" for an empty list
  private _formatBindings(list: unknown): string {
    if (!Array.isArray(list)) return String(list);
    const lookup = (name: string) => {
      const text = this._localize(`keys.${name}`);
      return text === `keys.${name}` ? undefined : text;
    };
    const keys = normalizeBindings(list as KeyBinding[]).map(b => formatKeyId(b.keyID, lookup));
    // A key bound more than once (with different arguments) is listed once
    return keys.length ? [...new Set(keys)].join(', ')
      : this._localize('cpanel.tabs.controls.keys_dialog.none');
  }

  // A setting's label from its metadata, or its path if it has none
  private _settingLabel(path: string): string {
    // The metadata group is the path without its last segment. A chart
    // type's setting that comes from a template (type.pie.x, defined in
    // type.pastry) isn't in its own type's group, so its path is shown.
    const segs = path.split('.');
    const meta = configMetadata[segs.slice(0, -1).join('.') as keyof typeof configMetadata];
    const labelKey = (meta?.settings as Record<string, { label?: string }> | undefined)?.[segs.at(-1)!]?.label;
    return labelKey ? this._localize(labelKey) : path;
  }

  // A localized string, or the key itself if there's no such string (some
  // setting labels are plain text rather than string keys)
  private _localize(key: string): string {
    try {
      const text = this._paraState.globalState.l10n.localize(key);
      return typeof text === 'string' ? text : key;
    } catch {
      return key;
    }
  }

  // Keep the display preferences that are recognized and of the right kind
  // Three kinds of entry, each checked its own way: prefs.settings, by
  // setting path (only SAVED_SETTING_PATHS, under their current names);
  // fields saved by path (PATH_PREFS, panel colors), against their
  // setting's default; and the fields handled by name, against
  // DISPLAY_FIELD_TYPES. "Right kind" means the same typeof; values within
  // that kind (an unknown palette name, say) aren't checked here.
  // Every entry counts once: applied if kept, skipped if not.
  private _sanitizeDisplay(input: unknown) {
    const prefs: Record<string, unknown> = {};
    let applied = 0, skipped = 0;
    if (!isPlainObject(input)) return { prefs, applied, skipped };
    const fieldToPath = new Map<string, string>([
      ...Object.entries(PATH_PREFS).map(([path, field]) => [field, path] as [string, string]),
      ...Object.entries(PANEL_COLOR_PREFS).map(([key, field]) => [field, `controlPanel.${key}`] as [string, string]),
    ]);
    for (const [field, value] of Object.entries(input)) {
      if (field === 'settings' && isPlainObject(value)) {
        const settings: Record<string, ConfigSetting> = {};
        for (const [rawPath, v] of Object.entries(value)) {
          const path = SettingsManager.canonicalPath(rawPath);
          const fallback = settingDefault(path);
          if (SAVED_SETTING_PATHS.includes(path) && fallback !== undefined && typeof v === typeof fallback) {
            settings[path] = v as ConfigSetting;
            applied++;
          } else {
            skipped++;
          }
        }
        prefs.settings = settings;
      } else if (field === 'keymapPreset' && KEYMAP_PRESETS.includes(value as KeymapPreset)) {
        // Which preset the keys came from; not counted as a preference
        prefs.keymapPreset = value;
      } else if (field === 'keymap') {
        // Each usable action counts as one applied preference; each unknown
        // action or unreadable key as one skipped
        const { keymap, applied: a, skipped: k } = sanitizeKeymap(value);
        if (Object.keys(keymap).length) prefs.keymap = keymap;
        applied += a;
        skipped += k;
      } else if (field === 'palettes') {
        // Checked as on loading; each good palette counts as applied, each
        // bad one as skipped
        const { palettes, applied: a, skipped: k } = sanitizePalettes(value);
        if (Object.keys(palettes).length) prefs.palettes = palettes;
        applied += a;
        skipped += k;
      } else if (field === 'styleEdits') {
        const { styleEdits, applied: a, skipped: k } = sanitizeStyleEdits(value);
        if (Object.keys(styleEdits).length) prefs.styleEdits = styleEdits;
        applied += a;
        skipped += k;
      } else if (field === 'styles') {
        const { styles, applied: a, skipped: k } = sanitizeStyles(value);
        if (Object.keys(styles).length) prefs.styles = styles;
        applied += a;
        skipped += k;
      } else if (fieldToPath.has(field)) {
        const fallback = settingDefault(fieldToPath.get(field)!);
        if (fallback !== undefined && typeof value === typeof fallback) {
          prefs[field] = value;
          applied++;
        } else {
          skipped++;
        }
      } else if (DISPLAY_FIELD_TYPES[field] && typeof value === DISPLAY_FIELD_TYPES[field]) {
        prefs[field] = value;
        applied++;
      } else {
        skipped++;
      }
    }
    return { prefs, applied, skipped };
  }

  // Keep the voice choices that are recognized and of the right kind
  // Each language's entry in a voice map counts on its own, so one bad
  // entry doesn't drop the others.
  private _sanitizeVoices(input: unknown) {
    const prefs: Record<string, unknown> = {};
    let applied = 0, skipped = 0;
    if (!isPlainObject(input)) return { prefs, applied, skipped };
    for (const [field, value] of Object.entries(input)) {
      if (VOICE_MAP_FIELDS.includes(field) && isPlainObject(value)) {
        const map: Record<string, string> = {};
        for (const [lang, v] of Object.entries(value)) {
          if (typeof v === 'string') {
            map[lang] = v;
            applied++;
          } else {
            skipped++;
          }
        }
        prefs[field] = map;
      } else if (field === 'useHostedVoices' && typeof value === 'boolean') {
        prefs[field] = value;
        applied++;
      } else {
        skipped++;
      }
    }
    return { prefs, applied, skipped };
  }

  // Every path any saved preference can set, plus the theme and contrast
  // sources (which say whether the user chose them); a Set, since some
  // lists overlap. Moved out of reapplySavedPreferences() for resetAll().
  private _savedPaths(): string[] {
    return [...new Set([
      ...SAVED_SETTING_PATHS,
      ...Object.keys(PATH_PREFS),
      ...Object.keys(PANEL_COLOR_PREFS).map(key => `controlPanel.${key}`),
      ...Object.values(DISPLAY_FIELD_PATHS),
      'color.themeSource', 'color.contrastSource',
    ])];
  }

  /**
   * Reset all (Advanced Settings dialog): a clean slate. Low-vision,
   * Dyslexia and Minimal modes turn off first, putting back their own values, as in
   * reapplySavedPreferences(). Then everything saved on this device is
   * forgotten (the display and voice stores, so also custom palettes and
   * key changes), every saved setting and every one in `paths` (the
   * Control Panel's controls, and any set with Custom setting) goes back to
   * `valueOf(path)`, its value as the chart's author made it (so a mode the
   * author started the chart in turns back on), and the now-empty saved
   * preferences are applied as on a first load (default palettes and keys,
   * theme and contrast following the system).
   */
  resetAll(paths: string[], valueOf: (path: string) => ConfigSetting): void {
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.ui.isLowVisionModeEnabled = false;
        draft.ui.isDyslexiaModeEnabled = false;
      });
    });
    this.clear();
    new PreferenceManager<object>(VOICE_PREFS_KEY).clear();
    const all = [...new Set([...this._savedPaths(), ...paths])];
    // Without saving: the store is empty, and should stay so
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        for (const path of all) {
          SettingsManager.set(path, valueOf(path), draft as unknown as ConfigGroup);
        }
      });
    });
    this._loadAndApply();
  }

  /**
   * What Reset all would change, for its confirmation dialog: one entry per
   * setting among the saved ones and `paths` that isn't at its default
   * (`valueOf`), shown as "current → default"; then the user's own palettes,
   * key changes and voice choices, if any are saved. Left out:
   * - `exclude`, the settings a mode has changed for now (ParaView's
   *   modeHeldPaths): turning the mode off puts those back, so their current
   *   values aren't the user's own;
   * - values resolved rather than chosen (dark mode, the background color,
   *   where the theme and contrast came from);
   * - fields the manager stores by name (theme, contrast, the background
   *   colors, the low-vision defaults) unless the user saved one: the
   *   manager fills these in from the system, so differing from the default
   *   isn't a choice to undo.
   * Each entry's key is its setting path, or RESET_PALETTES, RESET_KEYS or
   * RESET_VOICES.
   */
  previewReset(paths: string[], valueOf: (path: string) => ConfigSetting,
    exclude: readonly string[] = []): PreferenceChange[] {
    const config = this._paraState.config as unknown as ConfigGroup;
    const prefs = this.load();
    const skip = new Set<string>([...exclude, ...RESOLVED_PATHS]);
    const fieldOfPath = new Map(Object.entries(DISPLAY_FIELD_PATHS).map(([field, path]) => [path, field]));
    const changes: PreferenceChange[] = [];
    for (const path of new Set([...this._savedPaths(), ...paths])) {
      if (skip.has(path)) continue;
      const field = fieldOfPath.get(path);
      if (field && (prefs as Record<string, unknown>)[field] === undefined) continue;
      let current: ConfigSetting;
      try {
        current = SettingsManager.get(path, config);
      } catch {
        // A path for another chart type, or one that no longer exists
        continue;
      }
      const defaultValue = valueOf(path);
      if (current === defaultValue && !field) continue;
      // `to` undefined: the dialog shows "default (value)"
      changes.push({ key: path, label: this._settingLabel(path), path, from: current, to: undefined, defaultValue });
    }
    const none = this._localize('cpanel.tabs.controls.reset_dialog.none');
    const palettes = Object.keys(this.userPalettes).length;
    if (palettes) {
      changes.push({ key: RESET_PALETTES, label: this._localize('cpanel.tabs.controls.reset_dialog.palettes'),
        from: palettes, to: none });
    }
    const keys = Object.keys(prefs.keymap ?? {}).length;
    if (keys) {
      changes.push({ key: RESET_KEYS, label: this._localize('cpanel.tabs.controls.reset_dialog.keys'),
        from: keys, to: none });
    }
    const edited = Object.keys(this.load().styleEdits ?? {}).length;
    if (edited) {
      changes.push({ key: RESET_STYLE_EDITS, label: this._localize('cpanel.tabs.controls.reset_dialog.style_edits'),
        from: edited, to: none });
    }
    const styles = Object.keys(this.customStyles).length;
    if (styles) {
      changes.push({ key: RESET_STYLES, label: this._localize('cpanel.tabs.controls.reset_dialog.styles'),
        from: styles, to: none });
    }
    if (Object.keys(new PreferenceManager<object>(VOICE_PREFS_KEY).load()).length) {
      changes.push({ key: RESET_VOICES, label: this._localize('cpanel.tabs.controls.reset_dialog.voices'),
        from: this._localize('cpanel.tabs.controls.reset_dialog.saved'), to: none });
    }
    return changes;
  }

  /**
   * Reset only some of what previewReset() listed: `keys` are its entries'
   * keys. As in reapplySavedPreferences(), the modes step aside first
   * (without saving), so each puts back its own values; then the chosen
   * settings go to `valueOf(path)` and are dropped from what's saved, the
   * chosen palettes, keys and voices are forgotten, and what's still saved
   * is applied (which turns Dyslexia mode back on if it's still saved).
   * Low-vision mode, which isn't saved, goes back on unless it was chosen,
   * and so do Dyslexia and Minimal mode when the author started the chart
   * in them. A chosen setting goes to its author's value (`valueOf`).
   */
  resetSelected(keys: readonly string[], valueOf: (path: string) => ConfigSetting): void {
    // Low vision steps aside quietly unless it's one of the chosen
    // (ParaState.lowVisionStepsAside); chosen, it turns off for real
    const quiet = this._paraState.config.ui.isLowVisionModeEnabled
      && !keys.includes('ui.isLowVisionModeEnabled');
    this._paraState.whileLowVisionStepsAside(quiet, () => this._resetSelected(keys, valueOf));
  }

  private _resetSelected(keys: readonly string[], valueOf: (path: string) => ConfigSetting): void {
    const chosen = new Set(keys);
    const wasLowVision = this._paraState.config.ui.isLowVisionModeEnabled;
    // The modes that were on, to turn back on below unless chosen
    const wasOn = {
      isDyslexiaModeEnabled: this._paraState.config.ui.isDyslexiaModeEnabled,
    };
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.ui.isLowVisionModeEnabled = false;
        draft.ui.isDyslexiaModeEnabled = false;
      });
    });
    const paths = keys.filter(key => !STORE_RESETS.includes(key));
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        for (const path of paths) {
          SettingsManager.set(path, valueOf(path), draft as unknown as ConfigGroup);
        }
        // The theme and contrast back to following the system
        if (chosen.has('color.themeMode')) draft.color.themeSource = defaultConfig.color.themeSource;
        if (chosen.has('color.contrastMode')) draft.color.contrastSource = defaultConfig.color.contrastSource;
      });
    });
    // Drop the chosen settings from what's saved, wherever each is kept
    const prefs = this.load() as Record<string, unknown>;
    const settings = { ...(prefs.settings as Record<string, unknown> | undefined ?? {}) };
    const fieldOfPath: Record<string, string> = {
      ...PATH_PREFS,
      ...Object.fromEntries(Object.entries(DISPLAY_FIELD_PATHS).map(([field, path]) => [path, field])),
      ...Object.fromEntries(Object.entries(PANEL_COLOR_PREFS).map(([key, field]) => [`controlPanel.${key}`, field])),
    };
    for (const path of paths) {
      delete settings[path];
      if (fieldOfPath[path]) delete prefs[fieldOfPath[path]];
    }
    prefs.settings = Object.keys(settings).length ? settings : undefined;
    this.clear();
    this.save(prefs as Partial<StoredUserPreferences>);
    if (chosen.has(RESET_PALETTES)) {
      // One by one, so a palette in use falls back to the default palette
      for (const key of Object.keys(this.userPalettes)) this.deleteUserPalette(key);
    }
    if (chosen.has(RESET_KEYS)) this.resetAllKeys();
    if (chosen.has(RESET_VOICES)) new PreferenceManager<object>(VOICE_PREFS_KEY).clear();
    if (chosen.has(RESET_STYLE_EDITS)) this.save({ styleEdits: undefined });
    if (chosen.has(RESET_STYLES)) {
      // One by one, so a style in use goes back to the author's
      for (const key of Object.keys(this.customStyles)) this.deleteCustomStyle(key);
    }
    this._loadAndApply();
    if (wasLowVision && !chosen.has('ui.isLowVisionModeEnabled')) {
      this.withoutSaving(() => {
        this._paraState.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
      });
    }
    // Dyslexia mode, if it was on and wasn't chosen, back on. The saved
    // preferences turn on a mode the reader saved (above), but not one the
    // author started the chart in, which isn't saved. A chosen mode went to
    // the author's value with the other chosen settings. (The chart style
    // isn't turned off first: it's a setting, not a mode, and Minimal's
    // values are part of the authored config.)
    for (const mode of ['isDyslexiaModeEnabled'] as const) {
      if (wasOn[mode] && !chosen.has(`ui.${mode}`) && !this._paraState.config.ui[mode]) {
        this.withoutSaving(() => {
          this._paraState.updateConfig(draft => { draft.ui[mode] = true; });
        });
      }
    }
  }

  /**
   * Put every saved setting back to its default, then apply what's saved
   * now. Used after an import, so settings the file doesn't mention go back
   * to their defaults (import replaces). This includes every field stored by
   * name (theme, contrast, forced and inverted colors, the background
   * colors, the low-vision defaults), and where the theme and contrast came
   * from, so the result matches a reload.
   */
  // Low-vision, Dyslexia and Minimal modes keep the values they replaced
  // (in ParaView) and put them back when they turn off. Reset underneath
  // them, those saved values would come back later on top of the import, or
  // mix with the defaults partway through. So the modes are turned off
  // first, each putting back its own values cleanly; then the reset and the
  // import apply to the user's own settings; then low-vision mode, which
  // isn't saved, goes back on if it was on. Dyslexia and Minimal modes are
  // saved, so the import decides them (_loadAndApply()).
  reapplySavedPreferences(): void {
    // Low vision steps aside quietly (ParaState.lowVisionStepsAside)
    this._paraState.whileLowVisionStepsAside(this._paraState.config.ui.isLowVisionModeEnabled,
      () => this._reapplySavedPreferences());
  }

  private _reapplySavedPreferences(): void {
    const wasLowVision = this._paraState.config.ui.isLowVisionModeEnabled;
    // Without saving: the modes are turned off to step aside, not by the
    // user. Settings observers run synchronously, so each mode has put
    // its values back before the reset below.
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.ui.isLowVisionModeEnabled = false;
        draft.ui.isDyslexiaModeEnabled = false;
      });
    });
    const paths = this._savedPaths();
    // One update, without saving: the defaults are a reset, not the user's
    // choice, and saving them would erase what was just imported. Each goes
    // back to its value as the author made it (ParaState.authoredValue():
    // the general defaults, the chart type's, then the manifest's and the
    // page's settings), so the import replaces the reader's preferences
    // only; before a config has been built, the chart type's default where
    // it has one, else the library-wide one. A mode the author starts in is
    // turned back on here, and the import can then turn it off or on.
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        for (const path of paths) {
          SettingsManager.set(path,
            this._paraState.authoredValue(path)
              ?? chartTypeDefault(this._paraState.type, path)
              ?? SettingsManager.get(path, defaultConfig as unknown as ConfigGroup),
            draft as unknown as ConfigGroup);
        }
      });
    });
    // The same code that applies the saved preferences on load
    this._loadAndApply();
    // Low-vision mode back on, over the imported settings, so turning it off
    // later restores those
    if (wasLowVision) {
      this.withoutSaving(() => {
        this._paraState.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
      });
    }
  }

  /**
   * Apply a mode default (e.g. low-vision dark default).
   * No-op if the user has already made an explicit choice (source === 'user'),
   * unless force=true (used by low-vision mode, which has its own user-configured default).
   */
  setModeDefault(field: 'themeMode', value: 'dark' | 'light', force = false): void {
    if (!force && this._paraState.config.color.themeSource === 'user') return;
    // A mode's default isn't the user's choice, so it isn't saved. This and
    // the five methods below use withoutSaving(), not a guard set and
    // cleared by hand, so that called during an import's reset (or another
    // withoutSaving()) they leave the guard on for the rest of that update.
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        if (field === 'themeMode') {
          draft.color.themeMode = value;
          draft.color.themeSource = 'modeDefault';
        }
      });
    });
    this._resolve();
  }

  /**
   * Clear a mode default, restoring to system/default behaviour.
   * No-op if the user has made an explicit choice, or no mode default is active.
   */
  clearModeDefault(field: 'themeMode'): void {
    if (this._paraState.config.color.themeSource === 'user') return;
    if (this._paraState.config.color.themeSource !== 'modeDefault') return;
    // Without saving, as in setModeDefault()
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        if (field === 'themeMode') {
          draft.color.themeMode = 'auto';
          draft.color.themeSource = 'default';
        }
      });
    });
    this._resolve();
  }

  /** Restore theme to a previously-saved mode+source pair (used by low-vision mode on disable). */
  restoreTheme(mode: ThemeMode, source: ColorPrefSource): void {
    // Without saving, as in setModeDefault()
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.color.themeMode   = mode;
        draft.color.themeSource = source;
      });
    });
    this._resolve();
  }

  /**
   * Apply a contrast mode default (e.g. low-vision higher-contrast default).
   * No-op if the user has already made an explicit contrast choice (source === 'user'),
   * unless force=true (used by low-vision mode, which has its own user-configured default).
   */
  setContrastModeDefault(mode: ContrastMode, level?: number, force = false): void {
    if (!force && this._paraState.config.color.contrastSource === 'user') return;
    // Without saving, as in setModeDefault()
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.color.contrastMode = mode;
        draft.color.contrastSource = 'modeDefault' as ColorPrefSource;
        if (mode === 'custom' && level !== undefined) {
          draft.color.contrastLevel = level;
        }
      });
    });
    this._resolve();
  }

  /**
   * Clear the contrast mode default, restoring to system/default behaviour.
   * No-op if the user has an explicit choice, or no mode default is active.
   */
  clearContrastModeDefault(): void {
    if (this._paraState.config.color.contrastSource === 'user') return;
    if (this._paraState.config.color.contrastSource !== 'modeDefault') return;
    // Without saving, as in setModeDefault()
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.color.contrastMode = 'system';
        draft.color.contrastSource = 'default' as ColorPrefSource;
      });
    });
    this._resolve();
  }

  /** Restore contrast to a previously-saved mode+source pair (used by low-vision mode on disable). */
  restoreContrast(mode: ContrastMode, level: number, source: ColorPrefSource): void {
    // Without saving, as in setModeDefault()
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.color.contrastMode   = mode;
        draft.color.contrastLevel  = level;
        draft.color.contrastSource = source;
      });
    });
    this._resolve();
  }

  // -------------------------------------------------------------------------
  // System state query (used by _rootClasses in paraview)
  // -------------------------------------------------------------------------

  getSystemState(): SystemColorState {
    return {
      prefersDark:          this._mql.get('dark')?.matches            ?? false,
      prefersMore:          this._mql.get('contrast-more')?.matches   ?? false,
      prefersLess:          this._mql.get('contrast-less')?.matches   ?? false,
      forcedColorsActive:   this._mql.get('forced-colors')?.matches   ?? false,
      invertedColorsActive: this._mql.get('inverted-colors')?.matches ?? false,
    };
  }

  /**
   * Re-run the contrast check without re-resolving preferences. Call when the
   * colors the chart draws may have changed: data loaded, chart type changed,
   * clustering finished, palette changed.
   */
  refreshContrastWarnings(): void {
    this._paraState.updateContrastWarnings(this._checkContrast());
  }

  // -------------------------------------------------------------------------
  // Private — matchMedia setup
  // -------------------------------------------------------------------------

  private _setupListeners(): void {
    const queries: [string, string][] = [
      ['dark',            '(prefers-color-scheme: dark)'],
      ['contrast-more',   '(prefers-contrast: more)'],
      ['contrast-less',   '(prefers-contrast: less)'],
      ['forced-colors',   '(forced-colors: active)'],
      ['inverted-colors', '(inverted-colors: inverted)'],
    ];
    for (const [key, query] of queries) {
      const mql = matchMedia(query);
      this._mql.set(key, mql);
      const handler = () => this._onSystemChange();
      this._mqlHandlers.set(key, handler);
      mql.addEventListener('change', handler);
    }
  }

  private _onSystemChange(): void {
    // Charts using 'system' settings update live.
    // Charts with explicit user preferences are unaffected because
    // _resolve reads themeMode/contrastMode from config, not system state directly.
    this._resolve();
  }

  // -------------------------------------------------------------------------
  // Private — setting observers (persist user changes, update source tracking)
  // -------------------------------------------------------------------------

  /**
   * Whether the reader's new value for `path` can be forgotten rather than
   * saved: only when it's both ParaCharts' default and this chart's value as
   * its author made it (ParaState.authoredValue(): the chart type's default,
   * the manifest's and the page's settings), so nothing differs without it.
   * A value at ParaCharts' default is still saved on a chart whose author
   * (or chart type) chose otherwise, so the reader's choice beats the
   * author's on the next load; and one at the author's value is saved where
   * it isn't the default, so it follows the reader to other charts.
   * Forgetting at the default keeps a later change to ParaCharts' default
   * reaching readers who never chose otherwise.
   */
  private _isUnchosen(path: string, value: ConfigSetting): boolean {
    const fallback = SettingsManager.get(path, defaultConfig as unknown as ConfigGroup);
    return value === fallback && value === (this._paraState.authoredValue(path) ?? fallback);
  }

  private _registerSettingObservers(): void {
    const themeFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      if (this._programmaticUpdate) {
        this._resolve();
        return;
      }
      // User-initiated change (control panel or API) — persist and mark source.
      this.save({ theme: newVal as ThemeMode });
      // Recording where the theme came from is bookkeeping, not a choice
      this.withoutSaving(() => {
        this._paraState.updateConfig(draft => {
          draft.color.themeSource = (newVal === 'auto' ? 'system' : 'user') as ColorPrefSource;
        });
      });
      this._resolve();
    };

    const contrastFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      if (this._programmaticUpdate) {
        this._resolve();
        return;
      }
      // Custom contrast keeps the slider's level, so save the level in
      // effect when it's chosen (the slider saves later changes). Any other
      // mode clears the saved level (undefined removes it), since it applies
      // only to custom contrast and would otherwise linger in exports and
      // the import preview. Choosing custom again saves the level then in
      // effect, as above.
      this.save(newVal === 'custom'
        ? { contrast: 'custom', contrastLevel: this._paraState.config.color.contrastLevel }
        : { contrast: newVal as ContrastMode, contrastLevel: undefined });
      // Recording where the contrast came from is bookkeeping, not a choice
      this.withoutSaving(() => {
        this._paraState.updateConfig(draft => {
          draft.color.contrastSource = (newVal === 'system' ? 'system' : 'user') as ColorPrefSource;
        });
      });
      this._resolve();
    };

    // The custom contrast slider. Other contrast modes set the level
    // themselves (in _resolve(), without saving).
    const contrastLevelFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      // _resolve() writes contrastLevel on every resolution, under the guard
      if (this._programmaticUpdate) return;
      if (this._paraState.config.color.contrastMode !== 'custom') return;
      this.save({ contrastLevel: newVal as number });
    };

    const bgLightFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      if (this._programmaticUpdate) return;
      this.save({ backgroundColorLight: newVal as string });
      this._resolve();
    };

    const bgDarkFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      if (this._programmaticUpdate) return;
      this.save({ backgroundColorDark: newVal as string });
      this._resolve();
    };

    const lvThemeFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      if (this._programmaticUpdate) return;
      this.save({ lowVisionThemeDefault: newVal as ThemeMode });
      if (this._paraState.config.ui.isLowVisionModeEnabled) {
        if (newVal !== 'auto') {
          this.setModeDefault('themeMode', newVal as 'dark' | 'light', true);
        } else {
          this.clearModeDefault('themeMode');
        }
      }
    };

    const lvContrastFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      if (this._programmaticUpdate) return;
      this.save({ lowVisionContrastDefault: newVal as ContrastMode });
      if (this._paraState.config.ui.isLowVisionModeEnabled) {
        this.setContrastModeDefault(
          newVal as ContrastMode,
          this._paraState.config.color.lowVisionContrastLevel as number,
          true,
        );
      }
    };

    const lvContrastLevelFn = (_old: ConfigSetting, newVal: ConfigSetting) => {
      if (this._programmaticUpdate) return;
      this.save({ lowVisionContrastLevel: newVal as number });
      if (this._paraState.config.ui.isLowVisionModeEnabled
        && this._paraState.config.color.lowVisionContrastDefault === 'custom') {
        this.setContrastModeDefault('custom', newVal as number);
      }
    };

    const lvColorPaletteFn = (_old: ConfigSetting, newVal: ConfigSetting) => { if (!this._programmaticUpdate) this.save({ lowVisionColorPalette:    newVal as boolean }); };
    const lvFontScaleFn    = (_old: ConfigSetting, newVal: ConfigSetting) => { if (!this._programmaticUpdate) this.save({ lowVisionFontScale:        newVal as number  }); };
    const lvVertGridFn     = (_old: ConfigSetting, newVal: ConfigSetting) => { if (!this._programmaticUpdate) this.save({ lowVisionIsVertGridlines:  newVal as boolean }); };
    const lvAnimFn         = (_old: ConfigSetting, newVal: ConfigSetting) => { if (!this._programmaticUpdate) this.save({ lowVisionDisableAnimations: newVal as boolean }); };
    const lvFullscreenFn   = (_old: ConfigSetting, newVal: ConfigSetting) => { if (!this._programmaticUpdate) this.save({ lowVisionIsFullscreen:     newVal as boolean }); };

    // These change which data colors are drawn, not the resolved preferences
    const drawnColorsFn = () => this.refreshContrastWarnings();
    const drawnColorPaths = ['color.colorPalette', 'color.darkPalette', 'color.colorVisionMode',
      'type.bar.colorByDatapoint'];
    for (const path of drawnColorPaths) {
      this._paraState.observeSetting(path, drawnColorsFn);
      this._settingObservers.push({ path, fn: drawnColorsFn });
    }

    // A user's panel color choice is saved; a color back at its default
    // (and the author's, _isUnchosen()) is forgotten. undefined removes the
    // field, since save() writes JSON.
    for (const [setting, field] of Object.entries(PANEL_COLOR_PREFS)) {
      const key = setting as keyof typeof PANEL_COLOR_PREFS;
      const path = `controlPanel.${key}`;
      const fn = (_old: ConfigSetting, newVal: ConfigSetting) => {
        if (this._programmaticUpdate) return;
        this.save({ [field]: this._isUnchosen(path, newVal) ? undefined : newVal as string });
      };
      this._paraState.observeSetting(path, fn);
      this._settingObservers.push({ path, fn });
    }

    // The same for the preferences kept by path (PATH_PREFS), except the
    // mode switches (MODE_PREFS), which are always saved, "off" included:
    // the reader's choice to turn a mode off then beats an author who
    // starts the chart in it, on this chart and every other
    for (const [path, field] of Object.entries(PATH_PREFS)) {
      const fn = (_old: ConfigSetting, newVal: ConfigSetting) => {
        if (this._programmaticUpdate) return;
        // Hiding the crosshair while Dyslexia mode shows it turns off the
        // mode's Show crosshair (ParaState.writeBackToOverlay())
        if (this._paraState.writeBackToOverlay(path, newVal)) return;
        // The chart style: As authored is for this page view only, never
        // saved; the author's style is the default, so choosing it forgets
        // a saved Standard or Minimal (on a chart with no author's style,
        // Standard is that default too: ParaState.styleChoices())
        if (path === 'chart.style') {
          if (newVal === 'asAuthored') return;
          if (newVal === 'author') {
            this.save({ [field]: undefined } as Partial<StoredUserPreferences>);
            return;
          }
        }
        const forget = !(path in MODE_PREFS) && this._isUnchosen(path, newVal);
        this.save({ [field]: forget ? undefined : newVal } as Partial<StoredUserPreferences>);
      };
      this._paraState.observeSetting(path, fn);
      this._settingObservers.push({ path, fn });
    }

    // Every other Control Panel setting, saved in prefs.settings when the
    // user changes it, forgotten at its default
    for (const path of SAVED_SETTING_PATHS) {
      const fn = (_old: ConfigSetting, newVal: ConfigSetting) => {
        if (this._programmaticUpdate) return;
        // While Minimal is the chart style or Dyslexia mode is on, a change
        // to a setting it sets is the reader's for that style or mode:
        // written back to its own setting (ui.minimal.*, ui.dyslexia.*),
        // which is saved, instead of saved here
        if (this._paraState.writeBackToOverlay(path, newVal)) return;
        // save() merges only top-level fields, so the whole settings map is
        // rebuilt from what's stored and written back with this one change
        const settings = { ...(this.load().settings ?? {}) };
        // At its default, and the author's, it's removed (_isUnchosen())
        if (this._isUnchosen(path, newVal)) {
          delete settings[path];
        } else {
          settings[path] = newVal;
        }
        this.save({ settings });
      };
      this._paraState.observeSetting(path, fn);
      this._settingObservers.push({ path, fn });
    }

    this._paraState.observeSetting('color.themeMode',                themeFn);
    this._paraState.observeSetting('color.contrastMode',             contrastFn);
    this._paraState.observeSetting('color.contrastLevel',            contrastLevelFn);
    this._paraState.observeSetting('color.backgroundColorLight',     bgLightFn);
    this._paraState.observeSetting('color.backgroundColorDark',      bgDarkFn);
    this._paraState.observeSetting('color.lowVisionThemeDefault',    lvThemeFn);
    this._paraState.observeSetting('color.lowVisionContrastDefault', lvContrastFn);
    this._paraState.observeSetting('color.lowVisionContrastLevel',   lvContrastLevelFn);
    this._paraState.observeSetting('color.lowVisionColorPalette',    lvColorPaletteFn);
    this._paraState.observeSetting('ui.lowVisionFontScale',          lvFontScaleFn);
    this._paraState.observeSetting('ui.lowVisionIsVertGridlines',    lvVertGridFn);
    this._paraState.observeSetting('ui.lowVisionDisableAnimations',  lvAnimFn);
    this._paraState.observeSetting('ui.lowVisionIsFullscreen',       lvFullscreenFn);
    this._settingObservers.push(
      { path: 'color.themeMode',                fn: themeFn },
      { path: 'color.contrastMode',             fn: contrastFn },
      { path: 'color.contrastLevel',            fn: contrastLevelFn },
      { path: 'color.backgroundColorLight',     fn: bgLightFn },
      { path: 'color.backgroundColorDark',      fn: bgDarkFn },
      { path: 'color.lowVisionThemeDefault',    fn: lvThemeFn },
      { path: 'color.lowVisionContrastDefault', fn: lvContrastFn },
      { path: 'color.lowVisionContrastLevel',   fn: lvContrastLevelFn },
      { path: 'color.lowVisionColorPalette',    fn: lvColorPaletteFn },
      { path: 'ui.lowVisionFontScale',          fn: lvFontScaleFn },
      { path: 'ui.lowVisionIsVertGridlines',    fn: lvVertGridFn },
      { path: 'ui.lowVisionDisableAnimations',  fn: lvAnimFn },
      { path: 'ui.lowVisionIsFullscreen',       fn: lvFullscreenFn },
    );
  }

  // -------------------------------------------------------------------------
  // Private — load prefs from localStorage and apply to config
  // -------------------------------------------------------------------------

  private _loadAndApply(): void {
    const prefs = this.load();
    // The user's palettes first, so a saved choice of one (in the settings
    // below) finds it
    this._applyPalettes(prefs);
    // The saved preferences as settings (readerSettings(): the cascade's
    // reader layer), applied in four steps, in this order
    const { byName, byPath, panelColors, settings } = readerSettings(prefs);
    // Set a group's settings in one update, skipping (with a warning) one
    // that can't be set: SettingsManager.set() throws when the setting's
    // group no longer exists, and the rest should still apply
    const apply = (values: SettingsInput, ignoreObservers = false) => {
      if (!Object.keys(values).length) return;
      this._paraState.updateConfig(draft => {
        for (const [path, value] of Object.entries(values)) {
          try {
            SettingsManager.set(path, value, draft as unknown as ConfigGroup);
          } catch (error) {
            this._log.warn(`skipped saved preference '${path}'`, error);
          }
        }
      }, ignoreObservers);
    };

    // The fields stored by name, without announcing (ignoreObservers):
    // loading is not a user action, and observers must not save them again.
    // _resolve() below works out what they mean for the chart.
    apply(byName, true);

    // The preferences kept by path (Dyslexia mode's typography, the focus
    // ring colors, and Dyslexia mode itself) and the panel colors are applied
    // with observers on, unlike the preferences above: the chart applies
    // Dyslexia mode, and recomputes its theme CSS variables, only when a
    // setting change is announced. withoutSaving() keeps the observers
    // above from saving them again. Saved panel colors win over the manifest
    // and the page's CSS.
    this.withoutSaving(() => apply(byPath));
    this.withoutSaving(() => apply(panelColors));

    // The other saved Control Panel settings, applied with observers on (so
    // mode switches turn their modes on), and only for settings that still
    // exist and are still saved (readerSettings() finds renamed settings
    // under their new names, and checks each value is of the default's
    // kind, as an import does). "Observers on" means other code's setting
    // observers still run (so self-voicing or Dyslexia mode reacts as it
    // would to a click); only this manager's saving is off, since these
    // values are already saved.
    // Not the settings Minimal or Dyslexia mode sets now: the saved ones are
    // the reader's for Standard, put back when the style or mode is off
    // (ParaState._rebuildKeepingChanges()); the style's and mode's own
    // values are their ui.minimal.* and ui.dyslexia.* settings
    this.withoutSaving(() => apply(Object.fromEntries(Object.entries(settings)
      .filter(([path]) => !this._paraState.overlayOwns(path)))));
    // The reader's changes to the author's style, if it's the chart style:
    // part of its overlay, so a rebuild puts them in (or takes out ones
    // forgotten by Reset or an import)
    this.withoutSaving(() => this._paraState.applyStyleEdits());

    // A chosen palette of the user's that isn't here (deleted, or the
    // settings came without it, as in an import of some changes only): back
    // to the default palette, so the Colors tab shows the palette the chart
    // draws with. Not saved, so the choice comes back if the palette does.
    // The same for dark mode's own palette, which goes back to the same
    // as light ('')
    const missing = (key: string) => key.startsWith(USER_PALETTE_PREFIX)
      && !this._paraState.colors.palettes.some(p => p.key === key);
    const { colorPalette: chosen, darkPalette: chosenDark } = this._paraState.config.color;
    if (missing(chosen) || missing(chosenDark)) {
      this.withoutSaving(() => {
        this._paraState.updateConfig(draft => {
          if (missing(chosen)) draft.color.colorPalette = settingDefault('color.colorPalette') as string;
          if (missing(chosenDark)) draft.color.darkPalette = '';
        });
      });
    }

    // The user's key changes over the defaults (none saved: the defaults)
    this._applyKeymap(prefs);

    this._resolve();
  }

  // -------------------------------------------------------------------------
  // Private — resolve preference chain → rendered config values
  // -------------------------------------------------------------------------

  private _resolve(): void {
    const color = this._paraState.config.color;
    const sys   = this.getSystemState();

    // forced-colors takes absolute priority over theme and contrast choices.
    // When active and the user has not opted out, defer colour decisions to the OS.
    // Rendering changes are handled via the 'forced-colors' root class in
    // paraview._rootClasses(); we only set isDarkModeEnabled = false here so
    // the paraview does not additionally apply its own dark-mode colour overrides.
    if (sys.forcedColorsActive && color.forcedColorsMode === 'system') {
      // Resolved state, never saved. withoutSaving() keeps the guard on if
      // _resolve() runs inside an import's reset.
      this.withoutSaving(() => {
        this._paraState.updateConfig(draft => { draft.color.isDarkModeEnabled = false; });
      });
      this._paraState.updateContrastWarnings([]);
      return;
    }

    // Theme resolution
    let resolvedDark: boolean;
    switch (color.themeMode) {
      case 'dark':   resolvedDark = true;            break;
      case 'light':  resolvedDark = false;           break;
      case 'auto': resolvedDark = sys.prefersDark; break;
    }

    // Contrast resolution
    let resolvedLevel: number;
    switch (color.contrastMode) {
      case 'higher':
      case 'lower':
      case 'normal':
        resolvedLevel = CONTRAST_VALUES[color.contrastMode];
        break;
      case 'custom':
        resolvedLevel = color.contrastLevel; // slider-controlled; leave unchanged
        break;
      case 'system':
        if (sys.prefersMore)      resolvedLevel = CONTRAST_VALUES.higher;
        else if (sys.prefersLess) resolvedLevel = CONTRAST_VALUES.lower;
        else                      resolvedLevel = CONTRAST_VALUES.normal;
        break;
    }

    // Resolved values, never saved. withoutSaving() restores the guard's
    // previous state. Switching it off here, mid-import, would let later
    // settings in the same import save their defaults over imported values.
    this.withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.color.isDarkModeEnabled = resolvedDark!;
        draft.color.contrastLevel     = resolvedLevel!;
        // Pick the user-chosen color for the active mode, falling back to the
        // theme-appropriate computed default. Reading from config lets the API
        // and manifest set these directly, with user prefs loaded on top.
        draft.color.backgroundColor = resolvedDark!
          ? (color.backgroundColorDark  || this._computeBackgroundOklch(true,  resolvedLevel!))
          : (color.backgroundColorLight || 'oklch(1 0 0)');
      });
    });

    this._paraState.updateContrastWarnings(this._checkContrast());
  }

  // -------------------------------------------------------------------------
  // Private — contrast checking
  // -------------------------------------------------------------------------

  /**
   * Check WCAG and APCA contrast for key foreground colors against the resolved
   * background. Returns one ContrastWarning per failing pair.
   *
   * Skips the check when forced-colors is active — the OS manages contrast.
   */
  private _checkContrast(): ContrastWarning[] {
    const color = this._paraState.config.color;

    // Skip entirely under forced-colors (OS controls rendering).
    const sys = this.getSystemState();
    if (sys.forcedColorsActive && color.forcedColorsMode === 'system') return [];

    const bgRaw = color.backgroundColor;
    if (!bgRaw) return [];

    const bgHex = cssColorToHex(bgRaw);
    if (!bgHex) return [];

    // Compute the label/axis color using the same formula as paraview._rootStyle().
    const pct = color.contrastLevel * 50;
    const labelLightness = color.isDarkModeEnabled ? 50 + pct : 50 - pct;
    const labelHsl = `hsl(0,0%,${labelLightness}%)`;

    // Static foreground colors: gridline and visited default.
    const GRIDLINE_COLOR = 'hsl(270,50%,50%)';
    const VISITED_COLOR  = '#ff0000';  // CSS default for --visited-color

    // Collect checks: [role, fg CSS string, wcagTarget, apcaRole]
    const checks: Array<[ContrastRole, string, 'text' | 'non-text', 'body' | 'spot']> = [
      ['label',    labelHsl,        'text',     'body'],
      ['axis',     labelHsl,        'text',     'body'],
      ['gridline', GRIDLINE_COLOR,  'non-text', 'spot'],
      ['visited',  VISITED_COLOR,   'non-text', 'spot'],
    ];

    const warnings: ContrastWarning[] = [];

    for (const [role, fgCss, wcagTarget, apcaRole] of checks) {
      const fgHex = cssColorToHex(fgCss);
      if (!fgHex) continue;

      const result = checkContrast(fgHex, bgHex, wcagTarget, apcaRole);
      if (!result.wcag.AA || !result.apca.pass) {
        warnings.push({ role, fg: fgHex, bg: bgHex, result });
        this._log.warn(
          `Contrast warning [${role}]: fg=${fgCss} bg=${bgRaw} ` +
          `WCAG ${result.wcag.ratio.toFixed(2)}:1 (AA ${result.wcag.AA ? 'pass' : 'FAIL'}) ` +
          `APCA Lc${result.apca.lc.toFixed(1)} (${result.apca.pass ? 'pass' : 'FAIL'})`
        );
      }
    }

    // Check only the data colors the chart actually draws. Before a chart is
    // loaded there are none; refreshContrastWarnings() re-runs this once it is.
    // Several things may share one color (e.g. when the palette wraps), so group
    // by color and check each once.
    const colorUses = new Map<string, { fgCss: string; usedBy: string[]; colorName?: string }>();
    let chartColors: ChartColorUse[] = [];
    try {
      chartColors = this._paraState.chartInfo?.colorsInUse() ?? [];
    } catch (err) {
      // Chart may be mid-load (e.g. series properties not yet reset); a throw
      // here must not abort preference resolution in _resolve()
      this._log.warn('Could not determine chart colors for contrast check', err);
    }
    for (const use of chartColors) {
      const fgHex = cssColorToHex(use.color);
      if (!fgHex) continue;
      const entry = colorUses.get(fgHex);
      if (entry) {
        entry.usedBy.push(use.label);
      } else {
        colorUses.set(fgHex, { fgCss: use.color, usedBy: [use.label], colorName: use.colorName });
      }
    }

    for (const [fgHex, { fgCss, usedBy, colorName }] of colorUses) {
      const result = checkContrast(fgHex, bgHex, 'non-text', 'spot');
      if (!result.wcag.AA || !result.apca.pass) {
        warnings.push({ role: 'series', fg: fgHex, bg: bgHex, result, usedBy, colorName });
        this._log.warn(
          `Contrast warning [series]: fg=${fgCss} bg=${bgRaw} used by ${usedBy.join(', ')} ` +
          `WCAG ${result.wcag.ratio.toFixed(2)}:1 (AA ${result.wcag.AA ? 'pass' : 'FAIL'}) ` +
          `APCA Lc${result.apca.lc.toFixed(1)} (${result.apca.pass ? 'pass' : 'FAIL'})`
        );
      }
    }

    return warnings;
  }

  // Compute the theme-appropriate background as an oklch() CSS string.
  // The dark formula matches the HSL value used in paraview._rootStyle() before
  // backgroundColor was made configurable; converting via hexToOklch preserves
  // the exact shade while storing a perceptually uniform representation.
  private _computeBackgroundOklch(isDark: boolean, contrastLevel: number): string {
    if (!isDark) return 'oklch(1 0 0)';
    const L = Math.max(0, (100 - contrastLevel * 50) / 5 - 10);
    const v = Math.round(L / 100 * 255);
    const hexGray = v.toString(16).padStart(2, '0');
    return formatOklch(hexToOklch(`#${hexGray}${hexGray}${hexGray}`));
  }
}
