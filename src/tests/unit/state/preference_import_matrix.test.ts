// Every saved preference through import: alone, over another chosen value,
// back to its default, and all together (in full and with only some changes
// chosen), each time alongside other saved preferences (a theme, a contrast
// mode, panel colors, a palette and Dyslexia mode) like a real user's file.
// Built from the same lists the manager saves from, so a preference added
// later is covered without editing this file.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';
import {
  UserPreferenceManager, SAVED_SETTING_PATHS, PATH_PREFS, PANEL_COLOR_PREFS, DISPLAY_FIELD_PATHS,
} from '../../../../lib/state/preference_manager';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { configMetadata } from '../../../../lib/config/config_metadata';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import { chartTypeDefault } from '../../../../lib/state/settings_defaults';
import type { ConfigGroup } from '../../../../lib/config/config_types';

/** One saved preference: where it's stored, its setting, and two non-default values (or one, for a boolean) */
interface Entry {
  key: string;
  path: string;
  values: unknown[];
  /** Other stored fields it only applies with */
  requires?: Record<string, unknown>;
}

// The parts of a setting's metadata (config_metadata.ts) used to pick values
type Meta = { type?: string; control?: string; controlOptions?: { options?: unknown[]; values?: unknown[]; buttons?: Record<string, unknown>; min?: number; max?: number } };

// A setting's metadata; settings under a chart type can come from a template
// group (type.pastry for type.pie, …)
function settingMeta(path: string): Meta | undefined {
  const segs = path.split('.');
  const name = segs.at(-1)!;
  const groups = configMetadata as unknown as Record<string, { settings?: Record<string, Meta> }>;
  const direct = groups[segs.slice(0, -1).join('.')]?.settings?.[name];
  if (direct || segs[0] !== 'type') return direct;
  const rest = segs.slice(2, -1).join('.');
  for (const [group, meta] of Object.entries(groups)) {
    const gs = group.split('.');
    if (gs[0] === 'type' && gs.slice(2).join('.') === rest && meta?.settings?.[name]) return meta.settings[name];
  }
  return undefined;
}

// The chart these tests make: a ParaState with no manifest is a line chart
// (checked in beforeEach)
const CHART_TYPE = 'line';

// A setting's default, the value "not saved" stands for: the chart type's
// own where it has one (a line chart's vertical gridlines, '0'), as
// re-applying preferences resets to, else the library-wide one
const defaultOf = (path: string) => chartTypeDefault(CHART_TYPE, path)
  ?? SettingsManager.get(path, defaultConfig as unknown as ConfigGroup);

// Values a user could choose: from the control's options or the type's
// literals, within a slider's range; never the default
function valuesFor(path: string): unknown[] {
  const meta = settingMeta(path);
  const d = defaultOf(path);
  // Up to two candidates that aren't the default
  const others = (list: unknown[]) => list.filter(v => v !== d).slice(0, 2);
  // A boolean has only one other value
  if (typeof d === 'boolean') return [!d];
  // A type written as a union of literals ("'a' | 'b'" or "1 | 2"): split
  // it, unquoting strings and converting numbers
  const literals = meta?.type?.match(/^\s*(?:'[^']*'|\d+)(?:\s*\|\s*(?:'[^']*'|\d+))*\s*$/)
    ? meta.type.split('|').map(s => s.trim()).map(s => s.startsWith("'") ? s.slice(1, -1) : Number(s))
    : undefined;
  // Otherwise a dropdown's values or options, or a button group's keys
  const buttons = meta?.controlOptions?.buttons;
  const options = meta?.controlOptions?.values ?? meta?.controlOptions?.options
    ?? (buttons ? Object.keys(buttons) : undefined);
  if (literals) return others(literals);
  if (options) return others(options);
  // The palette's choices aren't in its metadata, so name some real ones
  if (path === 'color.colorPalette') return others(['warm', 'cold', 'rainbow']);
  if (typeof d === 'number') {
    const { min, max } = meta?.controlOptions ?? {};
    // A slider: its ends and a point a quarter of the way along
    if (min !== undefined && max !== undefined) {
      return others([min, max, Math.round((min + (max - min) / 4) * 100) / 100]);
    }
    return [d + 1, d + 2];
  }
  // Colors, recognized by control, value or name
  if (meta?.control === 'colorPicker' || /^#/.test(String(d)) || /color/i.test(path)) {
    return others(['#123456', '#654321']);
  }
  // Free text
  if (meta?.control === 'textfield' || meta?.control === undefined) return others(['alpha', 'beta']);
  // A new kind of control: fail loudly, so the test gets a case for it
  throw new Error(`no test values for '${path}' (${meta?.control}, ${meta?.type})`);
}

// Every saved preference, from the manager's own lists: prefs.settings
// paths, fields saved by path, panel colors, and fields saved by name
const ENTRIES: Entry[] = [
  ...SAVED_SETTING_PATHS.map(path => ({ key: `settings.${path}`, path, values: valuesFor(path) })),
  ...Object.entries(PATH_PREFS).map(([path, field]) => ({ key: `display.${field}`, path, values: valuesFor(path) })),
  ...Object.entries(PANEL_COLOR_PREFS).map(([setting, field]) => ({
    key: `display.${field}`, path: `controlPanel.${setting}`, values: ['#007d80', '#8e6306'],
  })),
  ...Object.entries(DISPLAY_FIELD_PATHS).map(([field, path]) => ({
    key: `display.${field}`, path, values: valuesFor(path),
    // The contrast level only applies to the custom contrast mode
    ...(field === 'contrastLevel' ? { requires: { 'display.contrast': 'custom' } } : {}),
  })),
];

// What a real user's file also holds: kept the same in every file, so the
// import's reset changes them and puts them back
const BACKGROUND: Record<string, unknown> = {
  'display.theme': 'light',
  'display.contrast': 'higher',
  'display.panelThemeColorLight': '#f8c2ff',
  'settings.color.colorPalette': 'warm',
  'display.dyslexiaMode': true,
};

/** An export-shaped file from flattened keys */
function fileOf(values: Record<string, unknown>) {
  const display: Record<string, unknown> = {};
  const settings: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    const [section, ...rest] = key.split('.');
    if (section === 'settings') settings[rest.join('.')] = value;
    else display[rest.join('.')] = value;
  }
  if (Object.keys(settings).length) display.settings = settings;
  return { format: 'paracharts-preferences', version: 1, display, voices: {} };
}

/** Background, then this entry's requirements, then the given values */
function fileWith(values: Record<string, unknown>, entries: Entry[] = []) {
  const all: Record<string, unknown> = { ...BACKGROUND };
  for (const entry of entries) {
    // The entry under test is only in the file when given a value
    delete all[entry.key];
    Object.assign(all, entry.requires);
  }
  return fileOf({ ...all, ...values });
}

// No system preferences: every media query is false and never changes
function stubMatchMedia() {
  return (_query: string) => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}

describe('every saved preference through import', () => {
  let state: ParaState;
  let manager: UserPreferenceManager;

  // Mismatches between what should be in effect and what is: in the config
  // and in the saved copy (undefined there means "not saved", i.e. default)
  function mismatches(expected: Map<Entry, unknown>): string[] {
    const saved = manager.load() as Record<string, unknown> & { settings?: Record<string, unknown> };
    const out: string[] = [];
    // The settings Minimal or Dyslexia mode sets show their values (from
    // ui.minimal.* and ui.dyslexia.*, checked as entries of their own); a
    // saved value for one of them is the reader's for Standard. The files
    // here keep Dyslexia mode on (BACKGROUND).
    const overlay = (state as unknown as { _overlayValues: Map<string, unknown> })._overlayValues;
    for (const [entry, value] of expected) {
      const inConfig = SettingsManager.get(entry.path, state.config as unknown as ConfigGroup);
      // Not saved: the value as authored, which is the default here unless
      // Minimal is the chart style, whose values sit under the reader's
      // (ParaState._buildAuthoredConfig())
      const want = overlay.has(entry.path) ? overlay.get(entry.path)
        : value === undefined ? state.authoredValue(entry.path) ?? defaultOf(entry.path) : value;
      // The live contrast level is the saved one only for custom contrast;
      // other contrast modes set it themselves
      const resolved = entry.path === 'color.contrastLevel' && state.config.color.contrastMode !== 'custom';
      if (inConfig !== want && !resolved) out.push(`${entry.key}: config ${JSON.stringify(inConfig)}, expected ${JSON.stringify(want)}`);
      const [section, ...rest] = entry.key.split('.');
      const stored = section === 'settings' ? saved.settings?.[rest.join('.')] : saved[rest.join('.')];
      if (stored !== value) out.push(`${entry.key}: saved ${JSON.stringify(stored)}, expected ${JSON.stringify(value)}`);
    }
    return out;
  }

  // The background entries, as they should be after any import here
  function backgroundExpected(except: Entry[] = []): Map<Entry, unknown> {
    const expected = new Map<Entry, unknown>();
    const values: Record<string, unknown> = { ...BACKGROUND };
    for (const entry of except) Object.assign(values, entry.requires);
    for (const [key, value] of Object.entries(values)) {
      const entry = ENTRIES.find(e => e.key === key)!;
      if (!except.includes(entry)) expected.set(entry, value);
    }
    return expected;
  }

  // The dialog's path: preview the file, then import every listed change
  const importChosen = (file: object) => {
    const keys = manager.previewImport(file).changes.map(change => change.key);
    return { keys, result: manager.importPreferences(file, { only: keys }) };
  };

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', stubMatchMedia());
    state = new ParaState(new GlobalState({}), {});
    expect(state.type).toBe(CHART_TYPE);
    manager = new UserPreferenceManager(state);
    manager.init();
    // As ParaView does: a rebuild for a new chart style asks the preference
    // manager which settings are the reader's (ParaState.
    // _rebuildKeepingChanges()), so a chosen value isn't replaced by the
    // style's
    state.preferences = manager;
  });

  afterEach(() => {
    manager.destroy();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  // Not an import, but it needs the same real manager: a change under
  // Minimal is the reader's for Minimal (ParaState.writeBackToMinimal())
  it('saves a change made under Minimal as Minimal\'s, not as Standard\'s', () => {
    state.updateConfig(draft => { draft.chart.style = 'minimal'; });
    state.updateConfig(draft => { draft.chart.fontFamily = 'Georgia'; });
    const saved = manager.load() as { settings?: Record<string, unknown> };
    expect(saved.settings?.['ui.minimal.fontFamily']).toBe('Georgia');
    expect(saved.settings?.['chart.fontFamily']).toBeUndefined();
    expect(state.config.chart.fontFamily).toBe('Georgia');
    // Standard keeps its own font; Minimal gets the reader's back
    state.updateConfig(draft => { draft.chart.style = 'standard'; });
    expect(state.config.chart.fontFamily).toBe(defaultOf('chart.fontFamily'));
    state.updateConfig(draft => { draft.chart.style = 'minimal'; });
    expect(state.config.chart.fontFamily).toBe('Georgia');
  });

  // The same for Dyslexia mode, with the order of it and Minimal saved
  it('saves a change made in Dyslexia mode as the mode\'s, and which of it and Minimal was last', () => {
    state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = true; });
    state.updateConfig(draft => { draft.chart.fontSize = 24; });
    let saved = manager.load() as { settings?: Record<string, unknown>; dyslexiaFontSize?: number; dyslexiaOverMinimal?: boolean };
    expect(saved.dyslexiaFontSize).toBe(24);
    expect(saved.settings?.['chart.fontSize']).toBeUndefined();
    state.updateConfig(draft => { draft.chart.style = 'minimal'; });
    saved = manager.load() as typeof saved;
    expect(saved.dyslexiaOverMinimal).toBe(false);
    expect(state.config.chart.fontSize).toBe(defaultConfig.ui.minimal.fontSize);
    state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = false; });
    state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = true; });
    saved = manager.load() as typeof saved;
    expect(saved.dyslexiaOverMinimal).toBe(true);
    expect(state.config.chart.fontSize).toBe(24);
  });

  // As authored, with the real manager: nothing saved changes, and leaving
  // it puts the reader's preferences and modes back
  it('shows the chart as authored without touching what\'s saved, and puts it all back', () => {
    state.updateConfig(draft => {
      draft.color.colorPalette = 'cold';
      draft.ui.isDyslexiaModeEnabled = true;
    });
    const before = manager.load();
    state.updateConfig(draft => { draft.chart.style = 'asAuthored'; });
    expect(state.config.color.colorPalette).toBe(defaultOf('color.colorPalette'));
    expect(state.config.ui.isDyslexiaModeEnabled).toBe(false);
    expect(manager.load()).toEqual(before);
    state.updateConfig(draft => { draft.chart.style = 'author'; });
    expect(state.config.color.colorPalette).toBe('cold');
    expect(state.config.ui.isDyslexiaModeEnabled).toBe(true);
    expect(state.config.chart.fontSize).toBe(defaultConfig.ui.dyslexia.fontSize);
    expect(manager.load()).toEqual(before);
  });

  it('covers every saved preference, each with a value to choose', () => {
    // A floor, so a broken list (none found) can't pass. It was 100 when
    // every chart type's options (type.*) were saved too; they're the
    // chart's design now, not preferences, and there are 100 left.
    expect(ENTRIES.length).toBeGreaterThan(80);
    expect(ENTRIES.filter(entry => !entry.values.length).map(entry => entry.key)).toEqual([]);
    expect(new Set(ENTRIES.map(entry => entry.key)).size).toBe(ENTRIES.length);
  });

  it.each(ENTRIES.map(entry => [entry.key, entry] as const))('%s', (_key, entry) => {
    const [a, b] = entry.values;
    // This entry at `value`, and the background entries as they should be
    const check = (value: unknown, step: string) => {
      const expected = backgroundExpected([entry]);
      expected.set(entry, value);
      expect(mismatches(expected), step).toEqual([]);
    };

    // From its default, with the whole file
    expect(manager.importPreferences(fileWith({ [entry.key]: a }, [entry])).ok).toBe(true);
    check(a, 'default → a');

    if (b !== undefined) {
      // Over a chosen value, choosing the listed changes (the dialog's path):
      // only this preference is listed
      const { keys, result } = importChosen(fileWith({ [entry.key]: b }, [entry]));
      expect(keys, 'listed changes').toEqual([entry.key]);
      expect(result.ok).toBe(true);
      check(b, 'a → b, chosen');
      // And back, with the whole file
      manager.importPreferences(fileWith({ [entry.key]: a }, [entry]));
      check(a, 'b → a, whole file');
    }

    // A file without it puts it back to its default
    manager.importPreferences(fileWith({}, [entry]));
    check(undefined, 'a → default');
  });

  describe('all together', () => {
    const valueA = (entry: Entry) => entry.values[0];
    // The second value, or the default for a preference with only one
    const valueB = (entry: Entry) => entry.values[1];
    // The contrast level needs custom contrast, so these keep it in effect
    const contrast = ENTRIES.find(entry => entry.key === 'display.contrast')!;
    // Every entry at the value `pick` gives it (left out when undefined)
    const together = (pick: (entry: Entry) => unknown) => {
      const values: Record<string, unknown> = {};
      for (const entry of ENTRIES) {
        const value = entry === contrast ? 'custom' : pick(entry);
        if (value !== undefined) values[entry.key] = value;
      }
      return values;
    };
    // Every entry's expected saved value; missing means its default
    const expectedFrom = (values: Record<string, unknown>) =>
      new Map(ENTRIES.map(entry => [entry, values[entry.key]]));

    it('applies a whole file of chosen values, then another over it', () => {
      const a = together(valueA);
      expect(manager.importPreferences(fileOf(a)).ok).toBe(true);
      expect(mismatches(expectedFrom(a)), 'defaults → all a').toEqual([]);

      const b = together(valueB);
      importChosen(fileOf(b));
      expect(mismatches(expectedFrom(b)), 'all a → all b, chosen').toEqual([]);

      // A file with nothing recognized is refused, so the last step keeps
      // one preference (a light theme) and drops the rest
      const nearlyEmpty = { 'display.theme': 'light' };
      expect(manager.importPreferences(fileOf(nearlyEmpty)).ok).toBe(true);
      expect(mismatches(expectedFrom(nearlyEmpty)), 'all b → defaults').toEqual([]);
    });

    it.each([1, 2, 3, 4, 5])('applies only some of the listed changes (seed %i)', seed => {
      const a = together(valueA);
      const b = together(valueB);
      manager.importPreferences(fileOf(a));

      // A repeatable choice of about half the listed changes
      // A seeded linear congruential generator (the classic C library
      // constants), so each seed picks the same changes on every run
      let n = seed * 7919;
      const random = () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;
      const listed = manager.previewImport(fileOf(b)).changes.map(change => change.key);
      const chosen = listed.filter(() => random() < 0.5);
      // An empty choice is refused (ok: false) and changes nothing
      expect(manager.importPreferences(fileOf(b), { only: chosen }).ok).toBe(chosen.length > 0);

      // Expected: b where chosen, a everywhere else
      const result: Record<string, unknown> = {};
      for (const entry of ENTRIES) {
        const value = chosen.includes(entry.key) ? b[entry.key] : a[entry.key];
        if (value !== undefined) result[entry.key] = value;
      }
      expect(mismatches(expectedFrom(result))).toEqual([]);
    });
  });
});
