import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';
import {
  PreferenceManager, UserPreferenceManager, SAVED_SETTING_PATHS, readerSettings, readerLayer,
} from '../../../../lib/state/preference_manager';
import { buildConfig } from '../../../../lib/state/config_cascade';
import type { SettingsInput } from '../../../../lib/config/config_types';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import { chartTypeDefaults } from '../../../../lib/state/settings_defaults';
import { resetAll } from '../../../../lib/control_panel/dialogs/dialog_reset';
import { hostedVoices } from '../../../../lib/speech/hosted_voice';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeState(overrides: SettingsInput = {}): ParaState {
  const globalState = new GlobalState({});
  return new ParaState(globalState, overrides);
}

/** Build a minimal matchMedia stub. All queries default to not-matching. */
function stubMatchMedia(matches: Partial<Record<string, boolean>> = {}) {
  const listeners = new Map<string, Set<() => void>>();
  const mqls = new Map<string, { matches: boolean }>();

  const impl = (query: string) => {
    const key = query;
    if (!mqls.has(key)) {
      mqls.set(key, { matches: matches[key] ?? false });
      listeners.set(key, new Set());
    }
    const mql = mqls.get(key)!;
    return {
      get matches() { return mql.matches; },
      addEventListener: (_event: string, fn: () => void) => { listeners.get(key)!.add(fn); },
      removeEventListener: (_event: string, fn: () => void) => { listeners.get(key)!.delete(fn); },
    };
  };

  const fire = (query: string, newMatches: boolean) => {
    const mql = mqls.get(query);
    if (mql) {
      mql.matches = newMatches;
      listeners.get(query)?.forEach(fn => fn());
    }
  };

  return { impl, fire };
}

// ---------------------------------------------------------------------------
// PreferenceManager
// ---------------------------------------------------------------------------

describe('PreferenceManager', () => {
  const KEY = 'test:prefs:v1';
  let manager: PreferenceManager<{ theme: string; level: number }>;

  beforeEach(() => {
    localStorage.clear();
    manager = new PreferenceManager(KEY);
  });

  it('returns empty object when nothing is stored', () => {
    expect(manager.load()).toEqual({});
  });

  it('saves and loads a partial preference', () => {
    manager.save({ theme: 'dark' });
    expect(manager.load()).toEqual({ theme: 'dark' });
  });

  it('merges subsequent saves', () => {
    manager.save({ theme: 'dark' });
    manager.save({ level: 2 });
    expect(manager.load()).toEqual({ theme: 'dark', level: 2 });
  });

  it('later save wins for the same key', () => {
    manager.save({ theme: 'dark' });
    manager.save({ theme: 'light' });
    expect(manager.load().theme).toBe('light');
  });

  it('clear removes all stored data', () => {
    manager.save({ theme: 'dark' });
    manager.clear();
    expect(manager.load()).toEqual({});
  });

  it('does not throw when localStorage is unavailable', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    expect(() => manager.save({ theme: 'dark' })).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// UserPreferenceManager
// ---------------------------------------------------------------------------

describe('UserPreferenceManager', () => {
  let state: ParaState;
  let manager: UserPreferenceManager;
  let mqlStub: ReturnType<typeof stubMatchMedia>;

  beforeEach(() => {
    localStorage.clear();
    mqlStub = stubMatchMedia();
    vi.stubGlobal('matchMedia', mqlStub.impl);
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
  });

  afterEach(() => {
    manager.destroy();
    vi.unstubAllGlobals();
  });

  // -------------------------------------------------------------------------
  // Default resolution
  // -------------------------------------------------------------------------

  it('defaults to light theme when system prefers light', () => {
    expect(state.config.color.isDarkModeEnabled).toBe(false);
  });

  it('resolves dark when system prefers dark and themeMode is auto', () => {
    manager.destroy();
    mqlStub = stubMatchMedia({ '(prefers-color-scheme: dark)': true });
    vi.stubGlobal('matchMedia', mqlStub.impl);
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
    expect(state.config.color.isDarkModeEnabled).toBe(true);
  });

  // -------------------------------------------------------------------------
  // Theme resolution: explicit overrides system
  // -------------------------------------------------------------------------

  it('uses dark when themeMode is dark, regardless of system', () => {
    state.updateConfig(draft => { draft.color.themeMode = 'dark'; });
    expect(state.config.color.isDarkModeEnabled).toBe(true);
  });

  it('uses light when themeMode is light, even if system is dark', () => {
    manager.destroy();
    mqlStub = stubMatchMedia({ '(prefers-color-scheme: dark)': true });
    vi.stubGlobal('matchMedia', mqlStub.impl);
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
    // User picks light
    state.updateConfig(draft => { draft.color.themeMode = 'light'; });
    expect(state.config.color.isDarkModeEnabled).toBe(false);
  });

  // -------------------------------------------------------------------------
  // Source tracking via setting observer
  // -------------------------------------------------------------------------

  it('marks themeSource as user when themeMode changes to a non-system value', () => {
    state.updateConfig(draft => { draft.color.themeMode = 'dark'; });
    expect(state.config.color.themeSource).toBe('user');
  });

  it('marks themeSource as system when themeMode is set to auto', () => {
    state.updateConfig(draft => { draft.color.themeMode = 'dark'; });
    state.updateConfig(draft => { draft.color.themeMode = 'auto'; });
    expect(state.config.color.themeSource).toBe('system');
  });

  it('persists theme to localStorage when themeMode changes', () => {
    state.updateConfig(draft => { draft.color.themeMode = 'dark'; });
    const stored = JSON.parse(localStorage.getItem('paracharts:preferences:v1')!);
    expect(stored.theme).toBe('dark');
  });

  // -------------------------------------------------------------------------
  // Contrast resolution
  // -------------------------------------------------------------------------

  it('uses normal contrast (0.6) by default', () => {
    expect(state.config.color.contrastLevel).toBeCloseTo(0.6);
  });

  it('maps higher contrastMode to contrastLevel 1.0', () => {
    state.updateConfig(draft => { draft.color.contrastMode = 'higher'; });
    expect(state.config.color.contrastLevel).toBeCloseTo(1.0);
  });

  it('maps lower contrastMode to contrastLevel 0.3', () => {
    state.updateConfig(draft => { draft.color.contrastMode = 'lower'; });
    expect(state.config.color.contrastLevel).toBeCloseTo(0.3);
  });

  it('maps normal contrastMode to contrastLevel 0.6', () => {
    state.updateConfig(draft => { draft.color.contrastMode = 'normal'; });
    expect(state.config.color.contrastLevel).toBeCloseTo(0.6);
  });

  it('saves the level with custom contrast, and clears it for any other mode', () => {
    state.updateConfig(draft => { draft.color.contrastMode = 'custom'; });
    expect(manager.load().contrastLevel).toBeDefined();
    state.updateConfig(draft => { draft.color.contrastMode = 'higher'; });
    expect(manager.load().contrast).toBe('higher');
    expect(manager.load().contrastLevel).toBeUndefined();
  });

  it('resolves contrast from system when contrastMode is system and system prefers more', () => {
    manager.destroy();
    mqlStub = stubMatchMedia({ '(prefers-contrast: more)': true });
    vi.stubGlobal('matchMedia', mqlStub.impl);
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
    expect(state.config.color.contrastLevel).toBeCloseTo(1.0);
  });

  it('resolves contrast from system when contrastMode is system and system prefers less', () => {
    manager.destroy();
    mqlStub = stubMatchMedia({ '(prefers-contrast: less)': true });
    vi.stubGlobal('matchMedia', mqlStub.impl);
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
    expect(state.config.color.contrastLevel).toBeCloseTo(0.3);
  });

  // -------------------------------------------------------------------------
  // Low vision mode's theme (ParaState's overlay, low_vision_mode.ts)
  // -------------------------------------------------------------------------

  it('low vision mode applies its dark theme as a mode default, without saving it', () => {
    state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
    expect(state.config.color.isDarkModeEnabled).toBe(true);
    expect(state.config.color.themeSource).toBe('modeDefault');
    expect(manager.load().theme).toBeUndefined();
  });

  it('low vision mode\'s theme goes over the reader\'s, which is back when it turns off', () => {
    state.updateConfig(draft => { draft.color.themeMode = 'light'; });
    state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
    expect(state.config.color.isDarkModeEnabled).toBe(true);
    state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = false; });
    expect(state.config.color.themeMode).toBe('light');
    expect(state.config.color.themeSource).toBe('user');
    expect(state.config.color.isDarkModeEnabled).toBe(false);
  });

  it('low vision mode\'s theme is gone when it turns off, with no theme of the reader\'s', () => {
    state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
    state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = false; });
    expect(state.config.color.themeMode).toBe(defaultConfig.color.themeMode);
    expect(state.config.color.themeSource).toBe(defaultConfig.color.themeSource);
  });

  // -------------------------------------------------------------------------
  // Live system preference updates
  // -------------------------------------------------------------------------

  it('updates isDarkModeEnabled when system color-scheme changes and themeMode is auto', () => {
    expect(state.config.color.isDarkModeEnabled).toBe(false);
    mqlStub.fire('(prefers-color-scheme: dark)', true);
    expect(state.config.color.isDarkModeEnabled).toBe(true);
  });

  it('ignores system color-scheme change when themeMode is explicit', () => {
    state.updateConfig(draft => { draft.color.themeMode = 'light'; });
    mqlStub.fire('(prefers-color-scheme: dark)', true);
    expect(state.config.color.isDarkModeEnabled).toBe(false);
  });

  // -------------------------------------------------------------------------
  // Persistence and reload
  // -------------------------------------------------------------------------

  it('restores stored user preferences on init', () => {
    // Simulate a stored preference from a previous session
    localStorage.setItem(
      'paracharts:preferences:v1',
      JSON.stringify({ theme: 'dark', contrast: 'higher' })
    );
    manager.destroy();
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();

    expect(state.config.color.themeMode).toBe('dark');
    expect(state.config.color.themeSource).toBe('user');
    expect(state.config.color.isDarkModeEnabled).toBe(true);
    expect(state.config.color.contrastMode).toBe('higher');
    expect(state.config.color.contrastLevel).toBeCloseTo(1.0);
  });

  it('does not save resolved state to localStorage', () => {
    // isDarkModeEnabled resolves; it must not appear in localStorage
    mqlStub.fire('(prefers-color-scheme: dark)', true);
    const stored = localStorage.getItem('paracharts:preferences:v1');
    expect(stored).toBeNull();
  });

  // The page's settings (ParaChart's config, ParaHeadless's loadManifest()
  // options) are the author's: applied, but never saved as the reader's, so
  // they don't follow the reader to the next chart
  it('applies the page\'s settings without saving them as preferences', () => {
    expect(state.setPageSettings({ 'chart.tactileLabelMode': 'None' })).toBe(true);
    expect(state.config.chart.tactileLabelMode).toBe('None');
    expect(manager.savedSettings()['chart.tactileLabelMode']).toBeUndefined();
    expect(localStorage.getItem('paracharts:preferences:v1') ?? '').not.toContain('tactileLabelMode');
  });

  it('reads nested page settings, and does nothing for the same ones again', () => {
    expect(state.setPageSettings({ chart: { tactileLabelMode: 'Latin' } } as unknown as SettingsInput)).toBe(true);
    expect(state.config.chart.tactileLabelMode).toBe('Latin');
    expect(state.setPageSettings({ chart: { tactileLabelMode: 'Latin' } } as unknown as SettingsInput)).toBe(false);
  });

  it('keeps the reader\'s own choice over the page\'s settings', () => {
    state.updateConfig(draft => { draft.chart.tactileLabelMode = 'Both'; });
    expect(manager.savedSettings()['chart.tactileLabelMode']).toBe('Both');
    state.setPageSettings({ 'chart.tactileLabelMode': 'None' });
    expect(state.config.chart.tactileLabelMode).toBe('Both');
  });
});

// ---------------------------------------------------------------------------
// UserPreferenceManager — contrast warnings
// ---------------------------------------------------------------------------

describe('UserPreferenceManager contrast warnings', () => {
  let state: ReturnType<typeof makeState>;
  let manager: UserPreferenceManager;
  let mqlStub: ReturnType<typeof stubMatchMedia>;

  beforeEach(() => {
    mqlStub = stubMatchMedia();
    vi.stubGlobal('matchMedia', mqlStub.impl);
    localStorage.clear();
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
  });

  afterEach(() => {
    manager.destroy();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('no label or axis warnings with default colors (white bg, light mode)', () => {
    // The default diva palette has one light series color that warns against white —
    // that is correct behaviour. What must NOT warn is text/axis (critical roles).
    const critical = state.colorContrastWarnings.filter(
      w => w.role === 'label' || w.role === 'axis',
    );
    expect(critical).toHaveLength(0);
  });

  it('warns about labels/axes when a very dark background is set in light mode', () => {
    // Near-black background in light mode: labels will be ~#333, low contrast
    state.updateConfig(draft => {
      draft.color.backgroundColorLight = 'oklch(0.1 0 0)';
    });
    mqlStub.fire('(prefers-color-scheme: dark)', false);

    const roles = state.colorContrastWarnings.map(w => w.role);
    expect(roles).toContain('label');
  });

  it('clears all warnings when forced-colors is active', () => {
    // Set a bad background first so we have warnings to clear
    state.updateConfig(draft => {
      draft.color.backgroundColorLight = 'oklch(0.1 0 0)';
    });
    mqlStub.fire('(prefers-color-scheme: dark)', false);
    expect(state.colorContrastWarnings.length).toBeGreaterThan(0);

    // Activate forced-colors — checker must clear all warnings
    mqlStub.fire('(forced-colors: active)', true);
    expect(state.colorContrastWarnings).toHaveLength(0);
  });

  it('clears label/axis warnings when background is reset to white', () => {
    // Set a bad background to generate label/axis warnings
    state.updateConfig(draft => {
      draft.color.backgroundColorLight = 'oklch(0.1 0 0)';
    });
    mqlStub.fire('(prefers-color-scheme: dark)', false);
    const criticalBefore = state.colorContrastWarnings.filter(
      w => w.role === 'label' || w.role === 'axis',
    );
    expect(criticalBefore.length).toBeGreaterThan(0);

    // Reset to white — label/axis warnings must clear
    state.updateConfig(draft => {
      draft.color.backgroundColorLight = 'oklch(1 0 0)';
    });
    mqlStub.fire('(prefers-color-scheme: dark)', false);
    const criticalAfter = state.colorContrastWarnings.filter(
      w => w.role === 'label' || w.role === 'axis',
    );
    expect(criticalAfter).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Saved preferences: export and tolerant import
// ---------------------------------------------------------------------------

// Each test starts from an empty store; importPreferences() and
// previewImport() are called directly, as the Import Preferences dialog and
// the API do
describe('UserPreferenceManager preferences import', () => {
  let state: ParaState;
  let manager: UserPreferenceManager;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', stubMatchMedia().impl);
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
  });

  afterEach(() => {
    manager.destroy();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  // Letting the page's styles into the caption is the author's choice
  // (caption.ts, the caption seal), off by default; it has no control
  it('doesn\'t save whether the page styles the caption, which is the author\'s', () => {
    expect(defaultConfig.chart.isPageStyled).toBe(false);
    expect(SAVED_SETTING_PATHS).not.toContain('chart.isPageStyled');
  });

  it('saves every Minimal mode setting, each having a control', () => {
    for (const key of Object.keys(defaultConfig.ui.minimal)) {
      expect(SAVED_SETTING_PATHS).toContain(`ui.minimal.${key}`);
    }
  });

  it('saves self-voicing and its rate, but not chart size or the low-vision switch', () => {
    expect(SAVED_SETTING_PATHS).toContain('ui.voicing.isEnabled');
    expect(SAVED_SETTING_PATHS).toContain('ui.voicing.rate');
    expect(SAVED_SETTING_PATHS).not.toContain('chart.width');
    expect(SAVED_SETTING_PATHS).not.toContain('ui.isLowVisionModeEnabled');
  });

  it('saves none of a chart type\'s own options but line widths: they\'re the chart\'s design, not a preference', () => {
    // A pie's ring thickness chosen on one chart mustn't follow the user to
    // every pie. Line width and the label lines' width are about seeing
    // the chart.
    expect(SAVED_SETTING_PATHS.filter(path => path.startsWith('type.')))
      .toEqual(['type.line.lineWidth', 'type.line.leaderLineWidth']);
  });

  it('saves line width and datapoint symbols, which are about seeing the chart', () => {
    expect(SAVED_SETTING_PATHS).toContain('type.line.lineWidth');
    // In Chart Type Options, though not a type.* setting
    expect(SAVED_SETTING_PATHS).toContain('chart.isDrawSymbols');
    // And Symbol Options' settings (chart.*), opened from Chart Type Options
    expect(SAVED_SETTING_PATHS).toContain('chart.symbolRadius');
    expect(SAVED_SETTING_PATHS).toContain('chart.symbolFill');
    expect(SAVED_SETTING_PATHS).toContain('chart.symbolStrokeWidth');
  });

  it('ignores a chart type\'s option in a saved or imported file, as one saved before this change would have', () => {
    const result = manager.importPreferences({
      display: { settings: { 'type.pie.annularThickness': 0.1 } },
    });
    // Not recognized as a preference, so not applied
    expect(result.applied).toBe(0);
    expect(result.skipped).toBe(1);
  });

  it('applies recognized preferences, by name and by setting path', () => {
    const result = manager.importPreferences({
      display: {
        lowVisionFontScale: 1.75,
        dyslexiaFontSize: 22,
        settings: { 'ui.voicing.isEnabled': true },
      },
    });
    // A named field, a PATH_PREFS field and a prefs.settings path
    expect(result).toEqual({ ok: true, applied: 3, skipped: 0 });
    expect(state.config.ui.lowVisionFontScale).toBe(1.75);
    expect(state.config.ui.dyslexia.fontSize).toBe(22);
    expect(state.config.ui.voicing.isEnabled).toBe(true);
  });

  it('finds renamed settings under their new names', () => {
    const result = manager.importPreferences({ display: { settings: { 'ui.speechRate': 1.5 } } });
    expect(result.ok).toBe(true);
    expect(state.config.ui.voicing.rate).toBe(1.5);
    expect(manager.load().settings).toEqual({ 'ui.voicing.rate': 1.5 });
  });

  it('skips and counts unknown and mistyped entries, keeping the rest', () => {
    const result = manager.importPreferences({
      display: {
        lowVisionFontScale: 'big',
        notAPreference: 1,
        dyslexiaLineHeight: 2,
        settings: { 'chart.width': 900, 'no.such.setting': true, 'ui.voicing.isEnabled': 'yes' },
      },
    });
    // Kept: dyslexiaLineHeight. Skipped: lowVisionFontScale (a string),
    // notAPreference, chart.width (not saved), no.such.setting and
    // ui.voicing.isEnabled (a string)
    expect(result).toEqual({ ok: true, applied: 1, skipped: 5 });
    expect(state.config.ui.dyslexia.lineHeight).toBe(2);
    // The mistyped value was skipped, so the setting keeps its default
    expect(state.config.ui.lowVisionFontScale).toBe(defaultConfig.ui.lowVisionFontScale);
    expect(state.config.chart.width).not.toBe(900);
  });

  it('applies nothing, and keeps what was saved, when nothing is recognized', () => {
    // Something saved first, to show it survives the refused import
    manager.importPreferences({ display: { dyslexiaFontSize: 20 } });
    const before = localStorage.getItem('paracharts:preferences:v1');
    const result = manager.importPreferences({ display: { bogus: true }, voices: { alsoBogus: 1 } });
    expect(result).toEqual({ ok: false, applied: 0, skipped: 2 });
    expect(localStorage.getItem('paracharts:preferences:v1')).toBe(before);
    expect(state.config.ui.dyslexia.fontSize).toBe(20);
  });

  it('rejects anything that isn\'t an object', () => {
    expect(manager.importPreferences('preferences')).toEqual({ ok: false, applied: 0, skipped: 0 });
    expect(manager.importPreferences([1, 2])).toEqual({ ok: false, applied: 0, skipped: 0 });
  });

  it('replaces: settings the file doesn\'t mention go back to their defaults', () => {
    manager.importPreferences({ display: { dyslexiaFontSize: 20, lowVisionFontScale: 2 } });
    manager.importPreferences({ display: { lowVisionFontScale: 1.5 } });
    expect(state.config.ui.lowVisionFontScale).toBe(1.5);
    // Not in the second file: back to its default
    expect(state.config.ui.dyslexia.fontSize).toBe(defaultConfig.ui.dyslexia.fontSize);
  });

  it('reads voice choices, and a bare display store with no sections', () => {
    const voices = manager.importPreferences({
      voices: { voiceURIByLang: { 'en-US': 'Samantha', 'fr-FR': 3 }, useHostedVoices: true },
    });
    // Kept: the en-US voice and useHostedVoices. Skipped: the fr-FR voice
    // (a number)
    expect(voices).toEqual({ ok: true, applied: 2, skipped: 1 });
    // No display or voices section: read as a display store
    const bare = manager.importPreferences({ lowVisionFontScale: 1.25 });
    expect(bare.ok).toBe(true);
    expect(state.config.ui.lowVisionFontScale).toBe(1.25);
  });

  // VOICE LOCATIONS: where the downloaded voices come from is the site's,
  // not a setting, so no preference, style, or style edit can carry it. The
  // review of #1524 found a custom style in an imported file could, while
  // the locations were settings.
  it('can\'t set where the downloaded voices come from, through any part of an imported file', () => {
    const elsewhere = 'https://elsewhere.example/voices/';
    const result = manager.importPreferences({ display: {
      settings: { 'ui.voicing.downloadedModelsUrl': elsewhere, 'chart.fontSize': 20 },
      styles: { 'user-style-1': { name: 'Mine', basis: 'standard',
        settings: { 'ui.voicing.downloadedModelsUrl': elsewhere, 'ui.voicing.downloadedRuntimeUrl': elsewhere,
          'chart.fontSize': 22 } } },
      styleEdits: { Acme: { 'ui.voicing.downloadedRuntimeUrl': elsewhere, 'chart.fontSize': 24 } },
    } });
    expect(result.ok).toBe(true);
    // Only the real settings are kept
    expect(manager.customStyles['user-style-1'].settings).toEqual({ 'chart.fontSize': 22 });
    expect(manager.styleEdits('Acme')).toEqual({ 'chart.fontSize': 24 });
    // Choosing the style sets nothing about voices
    state.updateConfig(draft => { draft.chart.style = 'user-style-1'; });
    expect(state.config.chart.fontSize).toBe(22);
    expect(Object.keys(state.config.ui.voicing)).not.toContain('downloadedModelsUrl');
    expect(Object.keys(state.config.ui.voicing)).not.toContain('downloadedRuntimeUrl');
  });

  it('puts an imported "Use downloaded voices" into effect at once, as the reader\'s choice', () => {
    hostedVoices.setEnabled(false);
    manager.importPreferences({ voices: { useHostedVoices: true } });
    expect(hostedVoices.isEnabled).toBe(true);
    expect(hostedVoices.isEnabledByReader).toBe(true);
    // A file without it: off again (an import replaces)
    manager.importPreferences({ display: { lowVisionFontScale: 1.25 } });
    expect(hostedVoices.isEnabled).toBe(false);
  });

  it('previews every change, including saved preferences that would go back to their defaults', () => {
    // Saved now: dyslexiaFontSize 20 and a speech rate of 1.5
    manager.importPreferences({ display: { dyslexiaFontSize: 20, settings: { 'ui.voicing.rate': 1.5 } } });
    const preview = manager.previewImport({
      display: { dyslexiaFontSize: 20, lowVisionFontScale: 1.5 },
      voices: { useHostedVoices: true },
    });
    expect(preview.ok).toBe(true);
    const byKey = Object.fromEntries(preview.changes.map(c => [c.key, c]));
    // Same value: not listed
    expect(byKey['display.dyslexiaFontSize']).toBeUndefined();
    // New
    expect(byKey['display.lowVisionFontScale']).toMatchObject({ from: undefined, to: 1.5, path: 'ui.lowVisionFontScale' });
    expect(byKey['voices.useHostedVoices']).toMatchObject({ from: undefined, to: true });
    // Saved now, not in the file: back to its default
    expect(byKey['settings.ui.voicing.rate']).toMatchObject({ from: 1.5, to: undefined, defaultValue: 1 });
    // A preview changes nothing
    expect(state.config.ui.lowVisionFontScale).toBe(defaultConfig.ui.lowVisionFontScale);
    expect(state.config.ui.voicing.rate).toBe(1.5);
  });

  it('applies only the chosen changes, keeping the rest as they are', () => {
    manager.importPreferences({ display: { dyslexiaFontSize: 20, settings: { 'ui.voicing.rate': 1.5 } } });
    const file = { display: { lowVisionFontScale: 1.5, dyslexiaLineHeight: 2 } };
    const result = manager.importPreferences(file, { only: ['display.lowVisionFontScale'] });
    expect(result.ok).toBe(true);
    expect(state.config.ui.lowVisionFontScale).toBe(1.5);
    // Not chosen: the file's value isn't taken
    expect(state.config.ui.dyslexia.lineHeight).toBe(defaultConfig.ui.dyslexia.lineHeight);
    // Not in the file, and not chosen: kept, not reset
    expect(state.config.ui.dyslexia.fontSize).toBe(20);
    expect(state.config.ui.voicing.rate).toBe(1.5);
  });

  it('can apply a chosen change back to a default', () => {
    manager.importPreferences({ display: { dyslexiaFontSize: 20, lowVisionFontScale: 1.5 } });
    // dyslexiaFontSize isn't in this file, so choosing it means its default
    manager.importPreferences({ display: { lowVisionFontScale: 1.5 } }, { only: ['display.dyslexiaFontSize'] });
    expect(state.config.ui.dyslexia.fontSize).toBe(defaultConfig.ui.dyslexia.fontSize);
    expect(manager.load().dyslexiaFontSize).toBeUndefined();
  });

  it('changes nothing when no changes are chosen', () => {
    const result = manager.importPreferences({ display: { lowVisionFontScale: 1.5 } }, { only: [] });
    expect(result.ok).toBe(false);
    expect(state.config.ui.lowVisionFontScale).toBe(defaultConfig.ui.lowVisionFontScale);
  });

  // Regression: resetting a saved theme during the import ran _resolve(),
  // which switched the save guard off mid-reset, so the panel colors' reset
  // to their defaults was saved over the imported ones
  it('imports panel colors over chosen ones when a theme is saved too', () => {
    const purple = { display: { theme: 'light', panelThemeColor: '#710080', panelThemeColorLight: '#f8c2ff' } };
    const seagreen = { display: { theme: 'light', panelThemeColor: '#007d80', panelThemeColorLight: '#c2ffeb' } };
    manager.importPreferences(purple);
    expect(state.config.controlPanel.themeColor).toBe('#710080');
    // The dialog's path: preview, then import every listed change. The
    // theme is the same in both files, so only the colors are listed.
    const keys = manager.previewImport(seagreen).changes.map(change => change.key);
    expect(keys.sort()).toEqual(['display.panelThemeColor', 'display.panelThemeColorLight']);
    expect(manager.importPreferences(seagreen, { only: keys }).ok).toBe(true);
    expect(state.config.controlPanel.themeColor).toBe('#007d80');
    expect(state.config.controlPanel.themeColorLight).toBe('#c2ffeb');
    expect(manager.load().panelThemeColor).toBe('#007d80');
    expect(manager.load().panelThemeColorLight).toBe('#c2ffeb');
  });

  it('saves the custom contrast level, and restores it on reload', () => {
    state.updateConfig(draft => { draft.color.contrastMode = 'custom'; });
    // The level in effect when custom is chosen is saved with it
    expect(manager.load().contrastLevel).toBe(state.config.color.contrastLevel);
    state.updateConfig(draft => { draft.color.contrastLevel = 0.3; });
    expect(manager.load()).toMatchObject({ contrast: 'custom', contrastLevel: 0.3 });
    // A reload: a new chart state and manager
    manager.destroy();
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
    expect(state.config.color.contrastMode).toBe('custom');
    expect(state.config.color.contrastLevel).toBe(0.3);
  });

  it('gives custom contrast without a saved level the default level', () => {
    state.updateConfig(draft => { draft.color.contrastMode = 'higher'; });
    manager.importPreferences({ display: { contrast: 'custom' } });
    expect(state.config.color.contrastLevel).toBe(defaultConfig.color.contrastLevel);
  });

  // Low vision mode's rebuild runs its own withoutSaving() inside this one;
  // the panel color set after it must still not be saved
  it('keeps the save guard on after a mode turns on inside withoutSaving', () => {
    manager.withoutSaving(() => {
      state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
      state.updateConfig(draft => { draft.controlPanel.themeColor = '#123456'; });
    });
    expect(manager.load().panelThemeColor).toBeUndefined();
  });

  // Key changes: saved as an overlay on the defaults, applied to the chart's
  // keymap manager, exported and imported per action, and keyboard presets
  describe('the user\'s keys', () => {
    it('saves an action\'s keys as an overlay, applies them, and keeps them after a reload', () => {
      manager.setActionKeys('toggleSonificationMode', ['Alt+s']);
      expect(manager.load().keymap).toEqual({ toggleSonificationMode: ['Alt+s'] });
      expect(state.keymapManager.actionForKey('Alt+s')?.action).toBe('toggleSonificationMode');
      expect(state.keymapManager.actionForKey('s')).toBeUndefined();
      // A reload: a new chart state and manager
      manager.destroy();
      state = makeState();
      manager = new UserPreferenceManager(state);
      manager.init();
      expect(state.keymapManager.actionForKey('Alt+s')?.action).toBe('toggleSonificationMode');
      expect(state.keymapManager.isCustomized('toggleSonificationMode')).toBe(true);
    });

    it('forgets keys set back to the defaults, and resets one or all', () => {
      manager.setActionKeys('toggleSonificationMode', ['Alt+s']);
      manager.setActionKeys('toggleDarkMode', ['Alt+k']);
      manager.setActionKeys('toggleSonificationMode', ['s']);
      expect(manager.load().keymap).toEqual({ toggleDarkMode: ['Alt+k'] });
      manager.setActionKeys('toggleDarkMode', undefined);
      expect(manager.load().keymap).toBeUndefined();
      manager.setActionKeys('toggleDarkMode', ['Alt+k']);
      manager.resetAllKeys();
      expect(manager.load().keymap).toBeUndefined();
      expect(state.keymapManager.actionForKey('k')?.action).toBe('toggleDarkMode');
    });

    it('keeps the defaults themselves unchanged', () => {
      manager.setActionKeys('select', ['Ctrl+Enter']);
      expect(state.keymapManager.defaultKeysForAction('select')).toEqual([{ keyId: 'enter', args: undefined }]);
    });

    it('exports and imports keys, listed per action in the preview', () => {
      manager.setActionKeys('toggleSonificationMode', ['Alt+s']);
      const file = UserPreferenceManager.exportPreferences();
      expect(file.display.keymap).toEqual({ toggleSonificationMode: ['Alt+s'] });
      manager.resetAllKeys();
      const preview = manager.previewImport(file);
      const change = preview.changes.find(c => c.key === 'keymap.toggleSonificationMode');
      expect(change).toMatchObject({ from: undefined, to: 'Alt+S', defaultValue: 'S' });
      expect(manager.importPreferences(file).ok).toBe(true);
      expect(state.keymapManager.actionForKey('Alt+s')?.action).toBe('toggleSonificationMode');
      // Importing the same file again lists nothing
      expect(manager.previewImport(file).changes).toEqual([]);
    });

    it('skips unknown actions and unreadable keys in an imported file', () => {
      const result = manager.importPreferences({ display: { keymap: {
        noSuchAction: ['a'],
        toggleDarkMode: ['Hyper+k', 'Alt+k'],
        select: 'Enter',
      } } });
      // Skipped: the unknown action, Hyper+k, and select's list that isn't
      // an array; applied: toggleDarkMode, with Alt+k only
      expect(result).toMatchObject({ ok: true, applied: 1, skipped: 3 });
      expect(manager.load().keymap).toEqual({ toggleDarkMode: ['Alt+k'] });
    });

    it('imports under low vision mode without turning it off, and the import shows once it\'s off', () => {
      state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
      const events: boolean[] = [];
      state.observeSetting('ui.isLowVisionModeEnabled', (_old, now) => events.push(now as boolean));
      manager.importPreferences({ display: { settings: { 'color.colorPalette': 'warm' } } });
      expect(events).toEqual([]);
      expect(state.config.color.colorPalette).toBe('low-vision');
      state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = false; });
      expect(state.config.color.colorPalette).toBe('warm');
    });

    it('skips inherited names, and keeps an action whose keys are all unreadable', () => {
      // JSON.parse makes "__proto__" an own key, as an imported file would
      const result = manager.importPreferences({ display: { keymap: JSON.parse(
        '{"constructor": ["a"], "__proto__": ["b"], "toggleDarkMode": ["Hyper+k"], "toggleDataTable": []}'
      ) } });
      // Skipped: constructor, __proto__ and Hyper+k; toggleDarkMode keeps its
      // default key; an empty list on purpose still clears toggleDataTable
      expect(result).toMatchObject({ ok: true, applied: 1, skipped: 3 });
      expect(manager.load().keymap).toEqual({ toggleDataTable: [] });
      expect(state.keymapManager.actionForKey('k')?.action).toBe('toggleDarkMode');
    });

    it('applies only the chosen key changes, and an import without keys resets them', () => {
      manager.setActionKeys('toggleDarkMode', ['Alt+k']);
      const file = { display: { keymap: { toggleSonificationMode: ['Alt+s'], toggleDataTable: ['Alt+d'] } } };
      // `only` picks one action from the file; the user's other change stays
      manager.importPreferences(file, { only: ['keymap.toggleSonificationMode'] });
      expect(manager.load().keymap).toEqual({ toggleDarkMode: ['Alt+k'], toggleSonificationMode: ['Alt+s'] });
      // A full import replaces everything, so a file without keys resets them
      manager.importPreferences({ display: { theme: 'light' } });
      expect(manager.load().keymap).toBeUndefined();
      expect(state.keymapManager.actionForKey('k')?.action).toBe('toggleDarkMode');
    });

    it('applies a preset as key changes, with the ParaCharts defaults still the defaults', () => {
      manager.applyKeymapPreset('nvda');
      expect(state.keymapManager.actionForKey('Ctrl+Alt+arrowleft')).toEqual({ action: 'move', args: { direction: 'left' } });
      expect(state.keymapManager.actionForKey('arrowleft')?.action).toBe('move');
      expect(state.keymapManager.isCustomized('move')).toBe(true);
      expect(state.keymapManager.defaultKeysForAction('goFirst').map(b => b.keyId)).toEqual(['home', ';']);
      expect(manager.activeKeymapPreset).toBe('nvda');
      // Another preset replaces it
      manager.applyKeymapPreset('voiceover');
      expect(state.keymapManager.actionForKey('Ctrl+Alt+arrowleft')).toBeUndefined();
      expect(state.keymapManager.actionForKey('Meta+arrowleft')?.action).toBe('goFirst');
      expect(manager.activeKeymapPreset).toBe('voiceover');
      // A change of the user's own: no longer exactly a preset
      manager.setActionKeys('toggleDarkMode', ['Alt+k']);
      expect(manager.activeKeymapPreset).toBeUndefined();
      // Reset to defaults undoes it all
      manager.resetAllKeys();
      expect(state.keymapManager.actionForKey('Meta+arrowleft')).toBeUndefined();
      expect(manager.activeKeymapPreset).toBeUndefined();
    });

    it('keeps a preset after a reload, and exports it as key changes', () => {
      // JAWS, not NVDA (same keys): the saved preset name tells them apart
      manager.applyKeymapPreset('jaws');
      const file = UserPreferenceManager.exportPreferences();
      expect(Object.keys(file.display.keymap ?? {}).sort()).toEqual(['goFirst', 'goLast', 'move']);
      manager.destroy();
      state = makeState();
      manager = new UserPreferenceManager(state);
      manager.init();
      expect(state.keymapManager.actionForKey('Ctrl+Alt+end')?.action).toBe('goLast');
      expect(manager.activeKeymapPreset).toBe('jaws');
    });

    it('keeps arguments for actions that take them', () => {
      manager.setActionKeys('move', [{ keyID: 'j', args: { direction: 'left' } }, { keyID: 'l', args: { direction: 'right' } }]);
      expect(state.keymapManager.actionForKey('j')).toEqual({ action: 'move', args: { direction: 'left' } });
      expect(state.keymapManager.actionForKey('arrowleft')).toBeUndefined();
    });
  });

  it('round-trips through export', () => {
    manager.importPreferences({ display: { dyslexiaFontSize: 24, settings: { 'ui.voicing.rate': 2 } } });
    const file = UserPreferenceManager.exportPreferences();
    expect(file.format).toBe('paracharts-preferences');
    // A fresh device: nothing saved, everything at its default
    localStorage.clear();
    manager.reapplySavedPreferences();
    expect(state.config.ui.voicing.rate).toBe(1);
    expect(manager.importPreferences(file).ok).toBe(true);
    expect(state.config.ui.dyslexia.fontSize).toBe(24);
    expect(state.config.ui.voicing.rate).toBe(2);
  });

  // RESET ALL (Advanced Settings dialog): a clean slate
  describe('resetAll', () => {
    const defaults = (path: string) => {
      const parts = path.split('.');
      return parts.reduce((group: any, key) => group[key], defaultConfig);
    };

    it('forgets everything saved, both stores, and puts saved settings back to their defaults', () => {
      manager.importPreferences({ display: { dyslexiaFontSize: 24, settings: { 'ui.voicing.rate': 2 } } });
      localStorage.setItem('paracharts:voicePreferences:v1', JSON.stringify({ useHostedVoices: true }));
      hostedVoices.setEnabled(true);
      manager.resetAll([], defaults);
      expect(manager.load()).toEqual({});
      expect(localStorage.getItem('paracharts:voicePreferences:v1')).toBeNull();
      // Downloaded voices off now, not on the next page load
      expect(hostedVoices.isEnabled).toBe(false);
      expect(state.config.ui.voicing.rate).toBe(1);
      expect(state.config.ui.dyslexia.fontSize).toBe(defaultConfig.ui.dyslexia.fontSize);
    });

    it('also resets the paths it is given, whether saved or not, without saving them', () => {
      state.updateConfig(draft => { draft.axis.vert.line.isDrawAxisLine = false; });
      manager.resetAll(['axis.vert.line.isDrawAxisLine'], defaults);
      expect(state.config.axis.vert.line.isDrawAxisLine).toBe(true);
      expect(manager.load()).toEqual({});
    });

    it('takes each value from valueOf, so a chart-type default can win', () => {
      manager.resetAll(['chart.fontSize'], path => path === 'chart.fontSize' ? 20 : defaults(path));
      expect(state.config.chart.fontSize).toBe(20);
    });

    it('turns low-vision and Dyslexia modes off, and the chart style back', () => {
      state.updateConfig(draft => {
        draft.ui.isLowVisionModeEnabled = true;
        draft.ui.isDyslexiaModeEnabled = true;
        draft.chart.style = 'minimal';
      });
      manager.resetAll([], defaults);
      expect(state.config.ui.isLowVisionModeEnabled).toBe(false);
      expect(state.config.ui.isDyslexiaModeEnabled).toBe(false);
      expect(state.config.chart.style).toBe('author');
      expect(manager.load()).toEqual({});
    });
  });

  // RESET ALL's confirmation list, and resetting only what's chosen
  describe('previewReset and resetSelected', () => {
    // As Reset all gets them (defaultOf() in dialog_reset.ts): the chart
    // type's default if it has one (a line chart's vertical gridlines,
    // '0'), else the library-wide one
    const defaults = (path: string) => {
      const typeDefaults = chartTypeDefaults[state.type];
      if (typeDefaults && Object.hasOwn(typeDefaults, path)) return typeDefaults[path];
      return path.split('.').reduce((group: any, key) => group[key], defaultConfig);
    };
    const keysOf = (changes: { key: string }[]) => changes.map(change => change.key);

    it('lists nothing when everything is at its default', () => {
      expect(manager.previewReset([], defaults)).toEqual([]);
    });

    it('lists each setting not at its default, as current → default', () => {
      manager.importPreferences({ display: { settings: { 'ui.voicing.rate': 2 } } });
      state.updateConfig(draft => { draft.axis.vert.line.isDrawAxisLine = false; });
      const changes = manager.previewReset(['axis.vert.line.isDrawAxisLine'], defaults);
      expect(changes).toContainEqual(expect.objectContaining(
        { key: 'ui.voicing.rate', path: 'ui.voicing.rate', from: 2, to: undefined, defaultValue: 1 }));
      expect(changes).toContainEqual(expect.objectContaining(
        { key: 'axis.vert.line.isDrawAxisLine', from: false, defaultValue: true }));
    });

    it('leaves out the settings a mode holds', () => {
      state.updateConfig(draft => { draft.chart.fontSize = 32; });
      expect(keysOf(manager.previewReset(['chart.fontSize'], defaults))).toContain('chart.fontSize');
      expect(keysOf(manager.previewReset(['chart.fontSize'], defaults, ['chart.fontSize'])))
        .not.toContain('chart.fontSize');
    });

    it('lists saved key changes and voice choices as their own entries', () => {
      manager.applyKeymapPreset('jaws');
      localStorage.setItem('paracharts:voicePreferences:v1', JSON.stringify({ useHostedVoices: true }));
      const keys = keysOf(manager.previewReset([], defaults));
      expect(keys).toContain('store:keymap');
      expect(keys).toContain('store:voices');
      expect(keys).not.toContain('store:palettes');
    });

    // Re-applying saved preferences (after an import, or Reset) first puts
    // the saved settings back to this chart type's defaults, not the
    // library's: a line chart has no vertical gridlines ('0', not '1')
    it('keeps the chart type\'s defaults for settings an import leaves out', () => {
      expect(state.type).toBe('line');
      expect(state.config.grid.vertStrokeWidth).toBe('0');
      manager.importPreferences({ display: { settings: { 'ui.voicing.rate': 2 } } });
      expect(state.config.grid.vertStrokeWidth).toBe('0');
    });

    it('resets only the chosen entries, and forgets only those', () => {
      manager.importPreferences({ display: { dyslexiaFontSize: 24, settings: { 'ui.voicing.rate': 2 } } });
      manager.applyKeymapPreset('jaws');
      manager.resetSelected(['ui.voicing.rate', 'store:keymap'], defaults);
      expect(state.config.ui.voicing.rate).toBe(1);
      expect(manager.load().settings).toBeUndefined();
      expect(manager.load().keymap).toBeUndefined();
      // Not chosen: kept, and still saved
      expect(state.config.ui.dyslexia.fontSize).toBe(24);
      expect(manager.load().dyslexiaFontSize).toBe(24);
      expect(keysOf(manager.previewReset([], defaults))).toEqual(['ui.dyslexia.fontSize']);
    });

    it('switches downloaded voices off at once when the voice preferences are reset, and only then', () => {
      manager.importPreferences({ voices: { useHostedVoices: true }, display: { settings: { 'ui.voicing.rate': 2 } } });
      expect(hostedVoices.isEnabled).toBe(true);
      // Something else reset: the choice is left alone
      manager.resetSelected(['ui.voicing.rate'], defaults);
      expect(hostedVoices.isEnabled).toBe(true);
      // The voice preferences reset: off now, not on the next page load
      manager.resetSelected(['store:voices'], defaults);
      expect(hostedVoices.isEnabled).toBe(false);
      expect(localStorage.getItem('paracharts:voicePreferences:v1')).toBeNull();
    });

    it('saves the chart style, and keeps it unless it was chosen', () => {
      state.updateConfig(draft => { draft.chart.style = 'minimal'; });
      expect(manager.load().chartStyle).toBe('minimal');
      manager.importPreferences({ display: { chartStyle: 'minimal', settings: { 'ui.voicing.rate': 2 } } });
      manager.resetSelected(['ui.voicing.rate'], defaults);
      expect(state.config.chart.style).toBe('minimal');
      manager.resetSelected(['chart.style'], defaults);
      expect(state.config.chart.style).toBe('author');
      expect(manager.load().chartStyle).toBeUndefined();
    });

    it('doesn\'t save the default style or As authored, and choosing the default forgets a saved one', () => {
      state.updateConfig(draft => { draft.chart.style = 'standard'; });
      expect(manager.load().chartStyle).toBe('standard');
      state.updateConfig(draft => { draft.chart.style = 'asAuthored'; });
      expect(manager.load().chartStyle).toBe('standard');
      state.updateConfig(draft => { draft.chart.style = 'author'; });
      expect(manager.load().chartStyle).toBeUndefined();
    });

    it('keeps Dyslexia mode on unless it was chosen', () => {
      manager.importPreferences({ display: { dyslexiaMode: true, settings: { 'ui.voicing.rate': 2 } } });
      expect(state.config.ui.isDyslexiaModeEnabled).toBe(true);
      manager.resetSelected(['ui.voicing.rate'], defaults);
      expect(state.config.ui.isDyslexiaModeEnabled).toBe(true);
      manager.resetSelected(['ui.isDyslexiaModeEnabled'], defaults);
      expect(state.config.ui.isDyslexiaModeEnabled).toBe(false);
      expect(manager.load().dyslexiaMode).toBeUndefined();
    });
  });
});

// CUSTOM PALETTE: saving, choosing, editing, deleting, exporting and
// importing the user's own palettes, and the fallback when a chosen one is
// gone. Each test starts from empty storage.
describe('UserPreferenceManager user palettes', () => {
  let state: ParaState;
  let manager: UserPreferenceManager;
  const palette = {
    name: 'Ocean colors',
    colors: [{ name: 'deep blue', value: '#003366' }, { name: 'teal', value: '#008080' }],
  };

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', stubMatchMedia().impl);
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
  });

  afterEach(() => {
    manager.destroy();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('saves a new palette and adds it to the chart\'s palettes, named and numbered', () => {
    const key = manager.addUserPalette(palette);
    expect(key).toBe('user-1');
    expect(manager.addUserPalette({ ...palette, name: 'Second' })).toBe('user-2');
    expect(manager.load().palettes?.['user-1']).toEqual(palette);
    const added = state.colors.palettes.find(p => p.key === 'user-1');
    expect(added).toMatchObject({ title: 'Ocean colors' });
    expect(added?.colors.map(c => c.name)).toEqual(['deep blue', 'teal', 'visit']);
  });

  it('draws with a chosen palette, and with the first palette if it\'s gone', () => {
    const key = manager.addUserPalette(palette);
    state.updateConfig(draft => { draft.color.colorPalette = key; });
    expect(state.colors.palette.title).toBe('Ocean colors');
    state.updateConfig(draft => { draft.color.colorPalette = 'user-9'; });
    expect(state.colors.palette).toBe(state.colors.palettes[0]);
  });

  it('on loading, a saved choice of a palette that isn\'t there goes back to the default', () => {
    manager.save({ settings: { 'color.colorPalette': 'user-9' } });
    manager.destroy();
    state = makeState();
    manager = new UserPreferenceManager(state);
    manager.init();
    expect(state.config.color.colorPalette).toBe('diva');
    // Not saved over, so the choice returns if the palette does
    expect(manager.load().settings?.['color.colorPalette']).toBe('user-9');
  });

  it('edits a palette in place, and deletes one, going back to the default if it was in use', () => {
    const key = manager.addUserPalette(palette);
    manager.addUserPalette({ ...palette, name: 'Second' });
    state.updateConfig(draft => { draft.color.colorPalette = key; });
    manager.updateUserPalette(key, { ...palette, name: 'Sea' });
    expect(Object.keys(manager.userPalettes)).toEqual(['user-1', 'user-2']);
    expect(state.colors.palette.title).toBe('Sea');
    manager.deleteUserPalette(key);
    expect(Object.keys(manager.userPalettes)).toEqual(['user-2']);
    expect(state.colors.palettes.some(p => p.key === key)).toBe(false);
    expect(state.config.color.colorPalette).toBe('diva');
    manager.deleteUserPalette('user-2');
    expect(manager.load().palettes).toBeUndefined();
  });

  it('exports and imports palettes, listed by name in the preview, skipping bad ones', () => {
    manager.addUserPalette(palette);
    const file = UserPreferenceManager.exportPreferences();
    expect(file.display.palettes).toEqual({ 'user-1': palette });
    localStorage.clear();
    // The preview's labels are from the language files
    state.globalState.init();
    const preview = manager.previewImport(file);
    expect(preview.changes.find(c => c.key === 'palettes.user-1')?.label).toContain('Ocean colors');
    const result = manager.importPreferences({ display: { palettes: {
      ...file.display.palettes, diva: palette, 'user-3': { name: 'No colors', colors: [] },
    } } });
    expect(result.skipped).toBe(2);
    expect(Object.keys(manager.userPalettes)).toEqual(['user-1']);
    expect(state.colors.palettes.some(p => p.key === 'user-1')).toBe(true);
  });
});

// SAVING AGAINST THE AUTHOR: a reader's value is forgotten only when it's
// both ParaCharts' default and the chart's author's value (_isUnchosen()),
// and the mode switches are always saved, so the reader's choice beats the
// author's on the next load.
describe('UserPreferenceManager saving against the author\'s values', () => {
  let manager: UserPreferenceManager;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', stubMatchMedia().impl);
  });

  afterEach(() => {
    manager?.destroy();
    vi.unstubAllGlobals();
  });

  // A chart whose page sets `authored`, with its preference manager
  function load(authored: SettingsInput = {}) {
    manager?.destroy();
    const state = makeState(authored);
    manager = new UserPreferenceManager(state);
    manager.init();
    return state;
  }

  it('saves a choice of ParaCharts\' default palette under an author\'s style as a change to that style, and it wins on reload', () => {
    let state = load({ 'color.colorPalette': 'warm' });
    state.updateConfig(draft => { draft.color.colorPalette = defaultConfig.color.colorPalette; });
    // The author's style is unnamed here ('')
    expect(manager.load().styleEdits?.['']?.['color.colorPalette']).toBe(defaultConfig.color.colorPalette);
    expect(manager.load().settings?.['color.colorPalette']).toBeUndefined();
    state = load({ 'color.colorPalette': 'warm' });
    expect(state.config.color.colorPalette).toBe(defaultConfig.color.colorPalette);
  });

  it('still forgets a value that\'s both the default and the author\'s', () => {
    const state = load();
    state.updateConfig(draft => { draft.color.colorPalette = 'cold'; });
    state.updateConfig(draft => { draft.color.colorPalette = defaultConfig.color.colorPalette; });
    expect(manager.load().settings?.['color.colorPalette']).toBeUndefined();
  });

  it('keeps a change under an author\'s style with that style, and forgets it back at the author\'s value', () => {
    let state = load({ 'color.colorPalette': 'warm' });
    state.updateConfig(draft => { draft.color.colorPalette = 'cold'; });
    // Not on a chart without that style
    expect(load().config.color.colorPalette).toBe(defaultConfig.color.colorPalette);
    state = load({ 'color.colorPalette': 'warm' });
    expect(state.config.color.colorPalette).toBe('cold');
    state.updateConfig(draft => { draft.color.colorPalette = 'warm'; });
    expect(manager.load().styleEdits).toBeUndefined();
  });

  it('applies a saved preference over the author\'s style, under the reader\'s change to the style', () => {
    let state = load();
    state.updateConfig(draft => { draft.color.colorPalette = 'cold'; });
    state = load({ 'color.colorPalette': 'warm' });
    expect(state.config.color.colorPalette).toBe('cold');
    state.updateConfig(draft => { draft.color.colorPalette = 'diva'; });
    expect(manager.load().styleEdits?.['']?.['color.colorPalette']).toBe('diva');
    expect(load({ 'color.colorPalette': 'warm' }).config.color.colorPalette).toBe('diva');
    // Elsewhere, the saved preference
    expect(load().config.color.colorPalette).toBe('cold');
  });

  // STEP 6, PART 2: the Chart Style dialog's list (ParaState.styleSettings())
  // and its Reset, and the reader's changes to an author's style, saved by
  // the style's name (styleEdits)
  it('lists what the author\'s style sets, marking the reader\'s changes and preferences, and Reset forgets the changes', () => {
    let state = load();
    state.updateConfig(draft => { draft.chart.fontSize = 20; });
    state = load({ 'color.colorPalette': 'warm', 'chart.fontFamily': 'Georgia', 'chart.fontSize': 18 });
    state.updateConfig(draft => { draft.color.colorPalette = 'cold'; });
    const list = new Map(state.styleSettings().map(s => [s.path, s]));
    expect(list.get('color.colorPalette')).toMatchObject({ value: 'cold', from: 'change' });
    expect(list.get('chart.fontFamily')).toMatchObject({ value: 'Georgia', from: 'style' });
    // A saved preference beats the author's, and isn't the style's to reset
    expect(list.get('chart.fontSize')).toMatchObject({ value: 20, from: 'preference' });
    expect(state.resettableStyle).toBe('edits');
    state.resetStyleEdits();
    expect(state.config.color.colorPalette).toBe('warm');
    expect(state.config.chart.fontSize).toBe(20);
    expect(manager.load().styleEdits).toBeUndefined();
  });

  it('keeps the reader\'s changes to Minimal out of an author\'s style based on it, and theirs out of Minimal', () => {
    const state = load({ 'chart.styleBasis': 'minimal', 'color.colorPalette': 'warm' });
    const minimalRadius = defaultConfig.ui.minimal.symbolRadius;
    expect(state.config.chart.symbolRadius).toBe(minimalRadius);
    state.updateConfig(draft => { draft.chart.symbolRadius = 9; });
    expect(manager.load().styleEdits?.['']?.['chart.symbolRadius']).toBe(9);
    expect(state.config.ui.minimal.symbolRadius).toBe(minimalRadius);
    state.updateConfig(draft => { draft.chart.style = 'minimal'; });
    expect(state.config.chart.symbolRadius).toBe(minimalRadius);
    state.updateConfig(draft => { draft.chart.symbolRadius = 7; });
    expect(state.config.ui.minimal.symbolRadius).toBe(7);
    expect(state.styleSettings().find(s => s.path === 'chart.symbolRadius'))
      .toMatchObject({ value: 7, from: 'change' });
    state.updateConfig(draft => { draft.chart.style = 'author'; });
    expect(state.config.chart.symbolRadius).toBe(9);
  });

  it('lists the reader\'s saved preferences for Standard, with nothing to reset', () => {
    const state = load();
    state.updateConfig(draft => { draft.chart.fontFamily = 'Georgia'; });
    expect(state.styleSettings()).toEqual([{ path: 'chart.fontFamily', value: 'Georgia', from: 'preference' }]);
    expect(state.resettableStyle).toBeUndefined();
  });

  it('saves the Chart Style dialog\'s list view, but never as part of a style', () => {
    const state = load();
    state.updateConfig(draft => { draft.controlPanel.isStyleListView = true; });
    expect(manager.load().settings?.['controlPanel.isStyleListView']).toBe(true);
    // Not in Standard's list of the reader's preferences
    expect(state.styleSettings().map(s => s.path)).not.toContain('controlPanel.isStyleListView');
    // Not put into one of the reader's own styles, even from a dialog the
    // Chart Style dialog opened
    const key = state.newCustomStyle('Mine')!;
    state.isEditingStyle = true;
    state.updateConfig(draft => { draft.controlPanel.isStyleListView = false; });
    state.isEditingStyle = false;
    expect(manager.customStyles[key].settings).toEqual({});
    expect(load().config.controlPanel.isStyleListView).toBe(false);
  });

  it('leaves values worked out rather than chosen out of Standard\'s list, such as where the theme came from', () => {
    const state = load();
    state.updateConfig(draft => { draft.color.themeMode = 'dark'; });
    const paths = state.styleSettings().map(s => s.path);
    expect(paths).toContain('color.themeMode');
    expect(paths).not.toContain('color.themeSource');
    expect(paths).not.toContain('color.isDarkModeEnabled');
  });

  it('imports the reader\'s changes to authors\' styles, each style as one preference, and drops what can\'t be used', () => {
    load();
    const file ={ display: { styleEdits: {
      Calm: { 'color.colorPalette': 'cold', 'chart.style': 'minimal', 'no.such.setting': 1 },
      Empty: { 'chart.fontSize': 'big' },
    } } };
    const preview = manager.previewImport(file);
    expect(preview.changes.map(c => c.key)).toEqual(['styleEdits.Calm']);
    const result = manager.importPreferences(file);
    expect(result).toMatchObject({ ok: true, applied: 1, skipped: 1 });
    expect(manager.styleEdits('Calm')).toEqual({ 'color.colorPalette': 'cold' });
    expect(manager.styleEdits('Empty')).toEqual({});
  });

  // STEP 6, PART 3: the reader's own styles (New, rename, Delete), saved
  // like palettes, and chosen like Standard or Minimal
  it('makes a new style as a copy of the one in effect, with the reader\'s changes, and chooses it on every chart', () => {
    let state = load({ 'chart.styleBasis': 'minimal', 'color.colorPalette': 'warm' });
    state.updateConfig(draft => { draft.chart.symbolRadius = 9; });
    const key = state.newCustomStyle('Warm copy')!;
    expect(key).toBe('user-style-1');
    const style = manager.customStyles[key];
    expect(style).toMatchObject({ name: 'Warm copy', basis: 'minimal' });
    // Where it differs from Minimal, its basis
    expect(style.settings).toEqual({ 'color.colorPalette': 'warm', 'chart.symbolRadius': 9 });
    expect(state.config.chart.style).toBe(key);
    expect(manager.load().chartStyle).toBe(key);
    // Its own name, for New's copy name, and its basis, for the dialog;
    // the dropdown shows the basis since it's Minimal
    expect(state.styleName(k => k)).toBe('Warm copy');
    expect(state.styleBasis).toBe('minimal');
    expect(state.styleChoices(k => k === 'cpanel.tabs.chart.style_minimal' ? 'Minimal' : k).options)
      .toContain('Warm copy (Minimal)');
    // On a chart without an author's style, too
    state = load();
    expect(state.config.chart.style).toBe(key);
    expect(state.config.color.colorPalette).toBe('warm');
    expect(state.config.chart.symbolRadius).toBe(9);
    expect(state.styleChoices(k => k).values).toContain(key);
  });

  it('takes changes to its settings, and others only from a dialog the Chart Style dialog opened', () => {
    const state = load();
    const key = state.newCustomStyle('Mine')!;
    expect(manager.customStyles[key].settings).toEqual({});
    // Not one it sets, and not from the Chart Style dialog: a preference
    state.updateConfig(draft => { draft.chart.fontFamily = 'Verdana'; });
    expect(manager.load().settings?.['chart.fontFamily']).toBe('Verdana');
    expect(manager.customStyles[key].settings).toEqual({});
    // From the Chart Style dialog: into the style
    state.isEditingStyle = true;
    state.updateConfig(draft => { draft.chart.fontSize = 22; });
    state.isEditingStyle = false;
    expect(manager.customStyles[key].settings).toEqual({ 'chart.fontSize': 22 });
    // Now it sets it, so a change anywhere goes into it
    state.updateConfig(draft => { draft.chart.fontSize = 24; });
    expect(manager.customStyles[key].settings).toEqual({ 'chart.fontSize': 24 });
    expect(state.styleSettings()).toContainEqual({ path: 'chart.fontSize', value: 24, from: 'style' });
    // Reset: back to its basis
    expect(state.resettableStyle).toBe('custom');
    state.resetCustomStyle();
    expect(manager.customStyles[key].settings).toEqual({});
    expect(state.config.chart.fontSize).toBe(defaultConfig.chart.fontSize);
  });

  it('renames a style, marks one named like the author\'s, and deleting the one in use goes back to the author\'s', () => {
    let state = load({ 'color.colorPalette': 'warm' });
    const key = state.newCustomStyle('Copy')!;
    state.renameCustomStyle(key, 'Calm');
    expect(manager.customStyles[key].name).toBe('Calm');
    state = load({ 'color.colorPalette': 'warm' });
    // (The page's author's style here is unnamed, so no clash)
    expect(state.styleChoices(k => k === 'cpanel.tabs.chart.style_mine' ? 'mine' : k).options)
      .toContain('Calm');
    state.deleteCustomStyle(key);
    expect(manager.customStyles).toEqual({});
    expect(state.config.chart.style).toBe('author');
    expect(manager.load().chartStyle).toBeUndefined();
  });

  it('goes to the author\'s style when the chosen style of the reader\'s is missing', () => {
    manager?.destroy();
    localStorage.setItem('paracharts:preferences:v1', JSON.stringify({ chartStyle: 'user-style-7' }));
    const state = load({ 'color.colorPalette': 'warm' });
    expect(state.config.chart.style).toBe('author');
    expect(state.config.color.colorPalette).toBe('warm');
  });

  it('imports the reader\'s styles, each as one preference, and drops ones that can\'t be used', () => {
    load();
    const result = manager.importPreferences({ display: { styles: {
      'user-style-1': { name: 'Mine', basis: 'minimal', settings: { 'chart.fontSize': 20, 'chart.style': 'minimal' } },
      'minimal': { name: 'Not mine', basis: 'standard', settings: {} },
      'user-style-2': { name: 'No basis', settings: {} },
    } } });
    expect(result).toMatchObject({ ok: true, applied: 1, skipped: 2 });
    expect(manager.customStyles).toEqual({
      'user-style-1': { name: 'Mine', basis: 'minimal', settings: { 'chart.fontSize': 20 } },
    });
  });

  // THE SKETCHBOOK STYLE: a built-in style from the table (built_in_styles.ts),
  // whose changes are saved with it, beside those to authors' styles
  describe('the Sketchbook style', () => {
    const SKETCHBOOK = 'built-in:sketchbook';
    const choose = (state: ParaState, style: string) =>
      state.updateConfig(draft => { draft.chart.style = style; });

    it('sketches the chart with thinner lines, and Standard gets its own back', () => {
      const state = load();
      choose(state, 'sketchbook');
      expect(state.config.sketching.isSketched).toBe(true);
      expect(state.config.type.line.lineWidth).toBe(2);
      expect(state.config.chart.symbolStrokeWidth).toBe(1);
      expect(state.styleBasis).toBe('sketchbook');
      expect(load().config.sketching.isSketched).toBe(true);
      choose(state, 'author');
      expect(state.config.sketching.isSketched).toBe(false);
      expect(state.config.type.line.lineWidth).toBe(defaultConfig.type.line.lineWidth);
    });

    it('keeps changes made under it, and the reader\'s Standard values apart', () => {
      let state = load();
      state.updateConfig(draft => { draft.type.line.lineWidth = 8; });
      choose(state, 'sketchbook');
      expect(state.config.type.line.lineWidth).toBe(2);
      state.updateConfig(draft => { draft.type.line.lineWidth = 3; });
      state.updateConfig(draft => { draft.sketching.wobble = 2; });
      expect(manager.load().styleEdits).toEqual({ [SKETCHBOOK]: { 'type.line.lineWidth': 3, 'sketching.wobble': 2 } });
      choose(state, 'author');
      expect(state.config.type.line.lineWidth).toBe(8);
      expect(state.config.sketching.wobble).toBe(1);
      choose(state, 'sketchbook');
      state = load();
      expect(state.config.type.line.lineWidth).toBe(3);
      expect(state.config.sketching.wobble).toBe(2);
      // Back at the style's own value, forgotten
      state.updateConfig(draft => { draft.sketching.wobble = 1; });
      expect(manager.load().styleEdits).toEqual({ [SKETCHBOOK]: { 'type.line.lineWidth': 3 } });
    });

    it('lists all of its settings, marking the reader\'s changes, and Reset forgets them', () => {
      const state = load();
      expect(state.styleSettings()).toEqual([]);
      choose(state, 'sketchbook');
      state.updateConfig(draft => { draft.sketching.wobble = 2; });
      const list = new Map(state.styleSettings().map(s => [s.path, s]));
      expect(list.get('sketching.wobble')).toMatchObject({ value: 2, from: 'change' });
      // At its default, but listed
      expect(list.get('sketching.hatchGap')).toMatchObject({ value: 6, from: 'style' });
      expect(state.resettableStyle).toBe('edits');
      state.resetStyleEdits();
      expect(state.config.sketching.wobble).toBe(1);
      expect(state.config.sketching.isSketched).toBe(true);
      expect(manager.load().styleEdits).toBeUndefined();
    });

    it('goes with Reset all, unless it\'s the author\'s', () => {
      let state = load();
      choose(state, 'sketchbook');
      state.updateConfig(draft => { draft.sketching.wobble = 2; });
      resetAll(state, []);
      expect(state.config.chart.style).toBe('author');
      expect(state.config.sketching.isSketched).toBe(false);
      expect(state.config.sketching.wobble).toBe(1);
      expect(state.config.type.line.lineWidth).toBe(defaultConfig.type.line.lineWidth);
      expect(manager.load().styleEdits).toBeUndefined();

      state = load({ 'chart.styleBasis': 'sketchbook' });
      expect(state.config.sketching.isSketched).toBe(true);
      choose(state, 'standard');
      expect(state.config.sketching.isSketched).toBe(false);
      resetAll(state, []);
      expect(state.config.sketching.isSketched).toBe(true);
      expect(state.config.type.line.lineWidth).toBe(2);
    });

    it('lets an author\'s own settings win over it', () => {
      const state = load({ 'chart.styleBasis': 'sketchbook', 'type.line.lineWidth': 4, 'sketching.fillStyle': 'zigzag' });
      expect(state.config.type.line.lineWidth).toBe(4);
      expect(state.config.sketching.fillStyle).toBe('zigzag');
      expect(state.config.chart.symbolStrokeWidth).toBe(1);
      state.updateConfig(draft => { draft.sketching.wobble = 3; });
      expect(manager.load().styleEdits).toEqual({ '': { 'sketching.wobble': 3 } });
    });

    it('is handwritten, except where the page, the reader, or Dyslexia mode says otherwise', () => {
      const font = (state: ParaState) => state.config.chart.fontFamily;
      let state = load();
      choose(state, 'sketchbook');
      expect(font(state)).toBe('Indie Flower');
      state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = true; });
      expect(font(state)).toBe(defaultConfig.ui.dyslexia.fontFamily);
      state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = false; });
      expect(font(state)).toBe('Indie Flower');
      // The reader's font for Sketchbook, kept with it
      state.updateConfig(draft => { draft.chart.fontFamily = 'Verdana'; });
      expect(font(load())).toBe('Verdana');
      resetAll(state, []);
      // The page's
      state = load({ 'chart.styleBasis': 'sketchbook', 'chart.fontFamily': 'Georgia' });
      expect(font(state)).toBe('Georgia');
      // Chosen by the reader, the style's comes first, as its line width does
      choose(state, 'sketchbook');
      expect(font(state)).toBe('Indie Flower');
      resetAll(state, []);
      state = load();
      state.updateConfig(draft => { draft.chart.fontFamily = 'Verdana'; });
      choose(state, 'sketchbook');
      expect(font(state)).toBe('Verdana');
    });

    it('keeps the font the reader chose under Standard, until they choose another for it', () => {
      const font = (state: ParaState) => state.config.chart.fontFamily;
      const fontSetting = (state: ParaState) => state.styleSettings().find(s => s.path === 'chart.fontFamily');
      const setFont = (state: ParaState, family: string) =>
        state.updateConfig(draft => { draft.chart.fontFamily = family; });
      let state = load();
      setFont(state, 'Verdana');
      choose(state, 'sketchbook');
      state = load();
      expect(font(state)).toBe('Verdana');
      // Theirs, not the style's, so it isn't exported or copied with it
      expect(fontSetting(state)).toMatchObject({ value: 'Verdana', from: 'preference' });
      expect(state.styleDefinition()!.settings).toEqual({});
      // Dyslexia mode still wins, and gives it back
      state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = true; });
      expect(font(state)).toBe(defaultConfig.ui.dyslexia.fontFamily);
      state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = false; });
      expect(font(state)).toBe('Verdana');
      // The handwriting, chosen for it, is remembered, though it's the style's own
      setFont(state, 'Indie Flower');
      expect(manager.load().styleEdits).toEqual({ [SKETCHBOOK]: { 'chart.fontFamily': 'Indie Flower' } });
      state = load();
      expect(font(state)).toBe('Indie Flower');
      // Back to theirs, forgotten; and Standard has kept it throughout
      setFont(state, 'Verdana');
      expect(manager.load().styleEdits).toBeUndefined();
      expect(font(state)).toBe('Verdana');
      choose(state, 'author');
      expect(font(state)).toBe('Verdana');
    });

    it('keeps the reader\'s font under the author\'s and the reader\'s own styles based on it', () => {
      let state = load();
      state.updateConfig(draft => { draft.chart.fontFamily = 'Verdana'; });
      state = load({ 'chart.styleBasis': 'sketchbook' });
      expect(state.config.sketching.isSketched).toBe(true);
      expect(state.config.chart.fontFamily).toBe('Verdana');
      const key = state.newCustomStyle('Mine')!;
      expect(state.config.chart.fontFamily).toBe('Verdana');
      expect(manager.customStyles[key].settings).toEqual({});
      state.updateConfig(draft => { draft.chart.fontFamily = 'Indie Flower'; });
      expect(state.config.chart.fontFamily).toBe('Indie Flower');
      expect(manager.customStyles[key].settings).toEqual({ 'chart.fontFamily': 'Indie Flower' });
      expect(load({ 'chart.styleBasis': 'sketchbook' }).config.chart.fontFamily).toBe('Indie Flower');
    });

    it('goes back to handwriting with Reset all', () => {
      const state = load({ 'chart.styleBasis': 'sketchbook' });
      state.updateConfig(draft => { draft.chart.fontFamily = 'Verdana'; });
      expect(state.config.chart.fontFamily).toBe('Verdana');
      resetAll(state, []);
      expect(state.config.chart.fontFamily).toBe('Indie Flower');
    });

    it('is built as Standard in low vision and tactile modes, and comes back after', () => {
      const state = load();
      choose(state, 'sketchbook');
      for (const turn of [
        (on: boolean) => state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = on; }),
        (on: boolean) => state.updateConfig(draft => { draft.chart.isTactileEnabled = on; }),
      ]) {
        turn(true);
        expect(state.config.sketching.isSketched).toBe(false);
        expect(state.config.type.line.lineWidth).not.toBe(2);
        expect(state.config.chart.style).toBe('sketchbook');
        turn(false);
        expect(state.config.sketching.isSketched).toBe(true);
        expect(state.config.type.line.lineWidth).toBe(2);
      }
    });

    it('can be copied and exported, with a width back at Standard\'s kept', () => {
      const state = load();
      choose(state, 'sketchbook');
      expect(state.styleDefinition()).toEqual({ name: 'Sketchbook', basis: 'sketchbook', settings: {} });
      const standard = defaultConfig.type.line.lineWidth;
      state.updateConfig(draft => { draft.type.line.lineWidth = standard; });
      const key = state.newCustomStyle('Mine')!;
      expect(manager.customStyles[key]).toEqual(
        { name: 'Mine', basis: 'sketchbook', settings: { 'type.line.lineWidth': standard } });
      expect(load().config.type.line.lineWidth).toBe(standard);
    });

    it('can be turned on in a copy of Minimal, from the Chart Style dialog, but never saved by itself', () => {
      let state = load();
      choose(state, 'minimal');
      const key = state.newCustomStyle('Mine')!;
      state.isEditingStyle = true;
      state.updateConfig(draft => { draft.sketching.isSketched = true; });
      state.isEditingStyle = false;
      expect(manager.customStyles[key].settings).toEqual({ 'sketching.isSketched': true });
      expect(load().config.sketching.isSketched).toBe(true);
      // Anywhere else: this page view only
      state = load();
      choose(state, 'author');
      state.updateConfig(draft => { draft.sketching.isSketched = true; });
      expect(manager.load().settings).toBeUndefined();
      expect(load().config.sketching.isSketched).toBe(false);
    });

    it('starts pies\' and donuts\' labels outside, with no lines, but an author\'s own labels stay', () => {
      let state = load();
      const { pie } = defaultConfig.type;
      choose(state, 'sketchbook');
      for (const type of ['pie', 'donut'] as const) {
        const { insideLabels, outsideLabels } = state.config.type[type];
        expect(insideLabels.contents).toBe('');
        expect(outsideLabels.contents).toBe('category:percentage');
        expect(outsideLabels.leaderStyle).toBe('none');
      }
      choose(state, 'author');
      expect(state.config.type.pie.outsideLabels).toEqual(pie.outsideLabels);
      expect(state.config.type.pie.insideLabels).toEqual(pie.insideLabels);

      state = load({ 'type.pie.outsideLabels.contents': 'value' });
      choose(state, 'sketchbook');
      expect(state.config.type.pie.outsideLabels.contents).toBe('value');
      expect(state.config.type.pie.outsideLabels.leaderStyle).toBe('none');
      // This chart's labels aren't part of a copy of the style
      const key = state.newCustomStyle('Mine')!;
      expect(manager.customStyles[key].settings).toEqual({});
    });

    it('lists a pie\'s labels only for a pie', () => {
      const state = load();
      choose(state, 'sketchbook');
      const listed = (type: string) => {
        (state as unknown as { _type: string })._type = type;
        return state.styleSettings().map(s => s.path).filter(path => path.startsWith('type.'));
      };
      expect(listed('line')).toEqual(['type.line.lineWidth']);
      expect(listed('pie')).toHaveLength(3);
      expect(listed('pie').every(path => path.startsWith('type.pie.'))).toBe(true);
    });

    it('ignores a sketch checkbox saved before it was a style', () => {
      localStorage.setItem('paracharts:preferences:v1',
        JSON.stringify({ settings: { 'sketching.isSketched': true } }));
      expect(load().config.sketching.isSketched).toBe(false);
    });

    it('names itself in an import of the reader\'s changes to it', () => {
      load();
      const { changes } = manager.previewImport({ display: { styleEdits: { [SKETCHBOOK]: { 'sketching.wobble': 2 } } } });
      expect(changes).toHaveLength(1);
      expect(changes[0].label).not.toContain(SKETCHBOOK);
    });
  });

  // STEP 6, PART 4: what the Chart Style dialog exports, and importing a
  // style file as one of the reader's own
  it('exports the style in effect with the reader\'s changes but not their saved preferences, and nothing for Standard', () => {
    let state = load();
    state.updateConfig(draft => { draft.chart.fontSize = 20; });
    expect(state.styleDefinition()).toBeUndefined();
    state = load({ 'color.colorPalette': 'warm', 'chart.fontFamily': 'Georgia' });
    state.updateConfig(draft => { draft.color.colorPalette = 'cold'; });
    expect(state.styleDefinition()).toEqual({
      name: '', basis: 'standard', settings: { 'color.colorPalette': 'cold', 'chart.fontFamily': 'Georgia' },
    });
  });

  it('imports a style as one of the reader\'s own, without mode switches, and chooses it', () => {
    const state = load();
    const key = state.importCustomStyle({ name: 'Desert', basis: 'minimal',
      settings: { 'color.colorPalette': 'warm', 'ui.isDyslexiaModeEnabled': true } })!;
    expect(manager.customStyles[key]).toEqual({ name: 'Desert', basis: 'minimal',
      settings: { 'color.colorPalette': 'warm' } });
    expect(state.config.chart.style).toBe(key);
    expect(state.config.color.colorPalette).toBe('warm');
    expect(state.config.ui.isDyslexiaModeEnabled).toBe(false);
  });

  // MUST-FIX 3: low vision steps aside quietly when preferences are reset
  // or imported under it, or the config is rebuilt (ParaState.
  // lowVisionStepsAside, which ParaView reads to skip its announcement and
  // keep fullscreen); turned off for real, it's not quiet
  // RESETS AND IMPORTS UNDER A STYLE OR DYSLEXIA MODE: they leave the
  // settings the chart style or Dyslexia mode sets alone, and work them out
  // again after (ParaState.reapplyOverlays()), so the style's and the mode's
  // values stay, and Dyslexia mode isn't turned off and back on
  describe('resets and imports under a style or Dyslexia mode', () => {
    const authorsValue = (state: ParaState) => (path: string) => state.authoredValue(path)!;

    it('keep the reader\'s change to the author\'s style', () => {
      let state = load();
      state.updateConfig(draft => { draft.color.colorPalette = 'cold'; });
      state = load({ 'color.colorPalette': 'warm' });
      state.updateConfig(draft => { draft.color.colorPalette = 'diva'; });
      expect(manager.load().styleEdits?.['']?.['color.colorPalette']).toBe('diva');
      // Resetting the saved preference under it: the change to the style stays
      manager.resetSelected(['color.colorPalette'], authorsValue(state));
      expect(state.config.color.colorPalette).toBe('diva');
      expect(manager.load().settings?.['color.colorPalette']).toBeUndefined();
      // An import that brings the change to the style
      manager.importPreferences({ display: { styleEdits: { '': { 'color.colorPalette': 'cold' } } } });
      expect(state.config.color.colorPalette).toBe('cold');
    });

    it('keep the reader\'s own style\'s settings and Minimal\'s values', () => {
      let state = load();
      state.updateConfig(draft => { draft.chart.style = 'minimal'; });
      const minimalRadius = state.config.chart.symbolRadius;
      expect(minimalRadius).not.toBe(defaultConfig.chart.symbolRadius);
      manager.reapplySavedPreferences();
      expect(state.config.chart.symbolRadius).toBe(minimalRadius);
      state = load();
      const key = state.newCustomStyle('Mine')!;
      manager.setCustomStyleSetting(key, 'color.colorPalette', 'cold');
      state = load();
      expect(state.config.color.colorPalette).toBe('cold');
      manager.reapplySavedPreferences();
      expect(state.config.color.colorPalette).toBe('cold');
    });

    it('keep Dyslexia mode\'s values without turning it off and back on', () => {
      const state = load();
      state.updateConfig(draft => { draft.chart.fontFamily = 'Georgia'; });
      state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = true; });
      const dyslexiaFont = state.config.chart.fontFamily;
      expect(dyslexiaFont).not.toBe('Georgia');
      const switches: boolean[] = [];
      state.observeSetting('ui.isDyslexiaModeEnabled', (_old, now) => switches.push(now as boolean));
      // Resetting the reader's saved font under Dyslexia mode
      manager.resetSelected(['chart.fontFamily'], authorsValue(state));
      expect(state.config.chart.fontFamily).toBe(dyslexiaFont);
      // An import that keeps Dyslexia mode on
      manager.importPreferences({ display: { dyslexiaMode: true, settings: { 'ui.voicing.rate': 2 } } });
      expect(state.config.chart.fontFamily).toBe(dyslexiaFont);
      expect(switches).toEqual([]);
      // Turned off, the font under it is the author's, since the saved one was reset
      state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = false; });
      expect(state.config.chart.fontFamily).toBe(defaultConfig.chart.fontFamily);
    });
  });

  // MUST-FIX 1: low vision mode as a layer (ParaState._overlays(),
  // low_vision_mode.ts). Its values go over everything while it's on, a
  // reset, an import, or a rebuild works them out again, and the mode is
  // never turned off and back on along the way
  describe('low vision mode as a layer', () => {
    // Each change of the mode's switch
    function watch(state: ParaState) {
      const changes: boolean[] = [];
      state.observeSetting('ui.isLowVisionModeEnabled', (_old, value) => changes.push(value as boolean));
      return changes;
    }
    const lowVisionOn = (state: ParaState) =>
      state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });

    it('sets its values over the chart style and puts back what was under them', () => {
      const state = load({ 'color.colorPalette': 'warm' });
      lowVisionOn(state);
      expect(state.config.color.colorPalette).toBe('low-vision');
      expect(state.config.color.darkPalette).toBe('');
      expect(state.config.grid.vertStrokeWidth).toBe('1');
      expect(state.config.animation.isAnimationEnabled).toBe(false);
      expect(state.config.ui.isFullscreenEnabled).toBe(true);
      expect(manager.load().settings).toBeUndefined();
      state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = false; });
      expect(state.config.color.colorPalette).toBe('warm');
      expect(state.config.grid.vertStrokeWidth).toBe('0');
      expect(state.config.animation.isAnimationEnabled).toBe(defaultConfig.animation.isAnimationEnabled);
      expect(state.config.ui.isFullscreenEnabled).toBe(false);
    });

    it('follows its own options while it\'s on', () => {
      const state = load();
      lowVisionOn(state);
      state.updateConfig(draft => { draft.color.lowVisionColorPalette = false; });
      expect(state.config.color.colorPalette).toBe(defaultConfig.color.colorPalette);
      state.updateConfig(draft => { draft.color.lowVisionContrastDefault = 'custom'; });
      expect(state.config.color.contrastMode).toBe('custom');
      expect(manager.load().lowVisionColorPalette).toBe(false);
    });

    it('saves a change the reader makes to one of its settings, which stays after it turns off', () => {
      const state = load();
      lowVisionOn(state);
      state.updateConfig(draft => { draft.color.colorPalette = 'cold'; });
      expect(manager.load().settings?.['color.colorPalette']).toBe('cold');
      // Kept while the mode is on, through a rebuild
      state.updateConfig(draft => { draft.chart.style = 'standard'; });
      expect(state.config.color.colorPalette).toBe('cold');
      state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = false; });
      expect(state.config.color.colorPalette).toBe('cold');
    });

    it('builds a Minimal-based style as Standard while it\'s on, keeping the reader\'s choice', () => {
      const state = load();
      state.updateConfig(draft => { draft.chart.style = 'minimal'; });
      const minimalRadius = state.config.chart.symbolRadius;
      lowVisionOn(state);
      expect(state.config.chart.style).toBe('minimal');
      expect(state.config.chart.symbolRadius).toBe(defaultConfig.chart.symbolRadius);
      state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = false; });
      expect(state.config.chart.symbolRadius).toBe(minimalRadius);
    });

    it('stays on, with its values, through an import, a reset, and a rebuild from scratch', () => {
      const state = load();
      lowVisionOn(state);
      const changes = watch(state);
      const check = () => {
        expect(state.config.ui.isLowVisionModeEnabled).toBe(true);
        expect(state.config.color.colorPalette).toBe('low-vision');
        expect(state.config.color.themeSource).toBe('modeDefault');
        expect(state.config.color.isDarkModeEnabled).toBe(true);
      };
      manager.importPreferences({ display: { theme: 'light', settings: { 'chart.fontSize': 20 } } });
      check();
      expect(state.config.chart.fontSize).toBe(20);
      manager.resetSelected(['chart.fontSize', 'color.themeMode'], path => state.authoredValue(path)!);
      check();
      expect(state.config.chart.fontSize).toBe(defaultConfig.chart.fontSize);
      (state as unknown as { _createSettings(input: object): void })._createSettings({});
      check();
      expect(changes).toEqual([]);
    });

    it('turns off when a reset chooses it, and with Reset all', () => {
      let state = load();
      lowVisionOn(state);
      manager.resetSelected(['ui.isLowVisionModeEnabled'], () => false);
      expect(state.config.ui.isLowVisionModeEnabled).toBe(false);
      expect(state.config.color.colorPalette).toBe(defaultConfig.color.colorPalette);
      state = load();
      lowVisionOn(state);
      manager.resetAll([], path => state.authoredValue(path)!);
      expect(state.config.ui.isLowVisionModeEnabled).toBe(false);
      expect(state.config.color.colorPalette).toBe(defaultConfig.color.colorPalette);
    });

    it('leaves its values off the Reset list', () => {
      const state = load();
      lowVisionOn(state);
      expect(state.modePaths).toEqual(expect.arrayContaining(['color.colorPalette', 'grid.vertStrokeWidth']));
    });
  });

  it('saves turning a mode off, so it stays off on a chart whose author starts in it', () => {
    let state = load({ 'ui.isDyslexiaModeEnabled': true });
    expect(state.config.ui.isDyslexiaModeEnabled).toBe(true);
    state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = false; });
    expect(manager.load().dyslexiaMode).toBe(false);
    state = load({ 'ui.isDyslexiaModeEnabled': true });
    expect(state.config.ui.isDyslexiaModeEnabled).toBe(false);
  });

  it('saves the Standard style chosen again, on a chart authored in Standard too', () => {
    const state = load();
    state.updateConfig(draft => { draft.chart.style = 'minimal'; });
    state.updateConfig(draft => { draft.chart.style = 'standard'; });
    expect(manager.load().chartStyle).toBe('standard');
  });
});

// THE READER'S LAYER: the saved preferences as settings (readerSettings(),
// readerLayer()), which the cascade's reader layer is built from
describe('readerSettings', () => {
  it('turns the fields stored by name into settings, with where the theme and contrast came from', () => {
    const { byName } = readerSettings({
      theme: 'dark', contrast: 'custom', contrastLevel: 0.8,
      backgroundColorDark: '#101010', lowVisionFontScale: 2,
    });
    expect(byName).toEqual({
      'color.themeMode': 'dark', 'color.themeSource': 'user',
      'color.contrastMode': 'custom', 'color.contrastSource': 'user', 'color.contrastLevel': 0.8,
      'color.backgroundColorDark': '#101010', 'ui.lowVisionFontScale': 2,
    });
  });

  it('follows the system for "auto" and "system", and uses a level only with custom contrast', () => {
    expect(readerSettings({ theme: 'auto', contrast: 'system', contrastLevel: 0.9 }).byName).toEqual({
      'color.themeMode': 'auto', 'color.themeSource': 'system',
      'color.contrastMode': 'system', 'color.contrastSource': 'system',
    });
    // Custom with no saved level (saved before levels were): the default level
    expect(readerSettings({ contrast: 'custom' }).byName['color.contrastLevel'])
      .toBe(defaultConfig.color.contrastLevel);
  });

  it('puts the preferences kept by path in order, the modes last, and the panel colors by setting', () => {
    const { byPath, panelColors } = readerSettings({
      chartStyle: 'standard', dyslexiaMode: true, dyslexiaFontSize: 20, crosshairWidth: 3,
      panelThemeColor: '#663399',
    });
    expect(byPath).toEqual({
      'ui.dyslexia.fontSize': 20, 'crosshair.width': 3,
      'ui.isDyslexiaModeEnabled': true, 'chart.style': 'standard',
    });
    expect(Object.keys(byPath).slice(-2)).toEqual(['ui.isDyslexiaModeEnabled', 'chart.style']);
    expect(panelColors).toEqual({ 'controlPanel.themeColor': '#663399' });
  });

  it('keeps only saved settings with values of the right kind, by their current paths', () => {
    const { settings } = readerSettings({
      settings: {
        'color.colorPalette': 'warm',
        // Not a saved setting: a chart's width is per-chart
        'chart.width': 900,
        // The wrong kind of value
        'chart.isDrawSymbols': 'yes' as never,
        // Not a setting at all
        'chart.notASetting': 1,
      },
    });
    expect(settings).toEqual({ 'color.colorPalette': 'warm' });
  });

  it('is empty for no saved preferences', () => {
    expect(readerSettings({})).toEqual({ byName: {}, byPath: {}, panelColors: {}, settings: {} });
    expect(readerLayer({})).toEqual({});
  });

  it('makes the cascade\'s reader layer: over the author\'s style, and left out for "As authored"', () => {
    const style = { 'color.colorPalette': 'acme', 'chart.isDrawSymbols': true };
    const reader = readerLayer({
      dyslexiaMode: false,
      settings: { 'color.colorPalette': 'diva', 'chart.isDrawSymbols': false },
    });
    const withReader = buildConfig(defaultConfig, { style, reader }).config;
    expect(withReader.color.colorPalette).toBe('diva');
    expect(withReader.chart.isDrawSymbols).toBe(false);
    const asAuthored = buildConfig(defaultConfig, { style }).config;
    expect(asAuthored.color.colorPalette).toBe('acme');
    expect(asAuthored.chart.isDrawSymbols).toBe(true);
  });
});
