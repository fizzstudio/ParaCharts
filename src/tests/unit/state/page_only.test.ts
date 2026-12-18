// PAGE-ONLY SETTINGS (page_only.ts): the downloaded voices' folders choose
// where the voice worker imports a script from, so only the page itself may
// set them: its `config` or its code. A manifest, a style file, CSS, and
// saved or imported preferences are data, and can't (#1518, item 1).
import { describe, it, expect, vi } from 'vitest';
import { PAGE_ONLY, isPageOnly } from '../../../../lib/state/page_only';
import { readAuthorSettings, pageOnlySettingsIn } from '../../../../lib/state/config_cascade';
import { readCssSettings, cssPropertyName, CSS_FORBIDDEN } from '../../../../lib/state/css_settings';
import { SAVED_SETTING_PATHS, isKeptWithAnyStyle } from '../../../../lib/state/preference_manager';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';

const RUNTIME = 'ui.voicing.downloadedRuntimeUrl';
const MODELS = 'ui.voicing.downloadedModelsUrl';
const urls = { [MODELS]: 'https://elsewhere.example/models/', [RUNTIME]: 'https://elsewhere.example/ort/' };

class ManifestState extends ParaState {
  get manifestSettings() {
    return (this as unknown as { _manifest: { extensions: { paracharts: { settings: Record<string, unknown> } } } })
      ._manifest.extensions.paracharts.settings;
  }
  loadFrom(settings: Record<string, unknown>, page: Record<string, unknown> = {}) {
    const manifest = { extensions: { paracharts: { settings } } };
    (this as unknown as { _type: string })._type = 'line';
    (this as unknown as { _manifest: object })._manifest = manifest;
    this._createSettings(page as never, structuredClone(manifest.extensions.paracharts) as never);
  }
}

describe('page-only settings', () => {
  it('are the two downloaded-voice folders', () => {
    expect([...PAGE_ONLY].sort()).toEqual([MODELS, RUNTIME]);
    expect(isPageOnly(RUNTIME)).toBe(true);
    expect(isPageOnly('ui.voicing.pitch')).toBe(false);
  });

  it('are dropped from a manifest (and a style file, read the same way)', () => {
    const { style, chart } = readAuthorSettings({ settings: { ...urls, 'chart.fontFamily': 'Georgia' } },
      isKeptWithAnyStyle);
    expect(chart).not.toHaveProperty(RUNTIME);
    expect(chart).not.toHaveProperty(MODELS);
    expect(style?.settings).not.toHaveProperty(RUNTIME);
    expect(style?.settings['chart.fontFamily']).toBe('Georgia');
  });

  it('are refused from CSS, and reported', () => {
    expect(CSS_FORBIDDEN).toEqual(expect.arrayContaining([MODELS, RUNTIME]));
    const property = cssPropertyName(RUNTIME);
    const { settings, problems } = readCssSettings(
      p => (p === property ? '"https://elsewhere.example/ort/"' : ''), [RUNTIME]);
    expect(settings).toEqual({});
    expect(problems).toEqual([expect.objectContaining({ property, reason: 'forbidden' })]);
  });

  it('are never saved or imported as preferences', () => {
    expect(SAVED_SETTING_PATHS).not.toContain(RUNTIME);
    expect(SAVED_SETTING_PATHS).not.toContain(MODELS);
  });

  it('don\'t reach the config from a manifest or CSS', () => {
    const state = new ManifestState(new GlobalState({}), {});
    state.setCssSettings({ [RUNTIME]: 'https://css.example/ort/' });
    state.loadFrom(urls);
    expect(state.config.ui.voicing.downloadedRuntimeUrl).toBe('');
    expect(state.config.ui.voicing.downloadedModelsUrl).toBe('');
  });

  it('come from the page\'s config', () => {
    const state = new ManifestState(new GlobalState({}), {});
    state.loadFrom({}, { [MODELS]: '/voices/paradee-v1.3/', [RUNTIME]: '/voices/ort/' });
    expect(state.config.ui.voicing.downloadedModelsUrl).toBe('/voices/paradee-v1.3/');
    expect(state.config.ui.voicing.downloadedRuntimeUrl).toBe('/voices/ort/');
  });

  it('can be set from the page\'s code, but aren\'t written into the manifest', () => {
    const state = new ManifestState(new GlobalState({}), {});
    state.loadFrom({});
    state.updateConfig(draft => {
      draft.ui.voicing.downloadedRuntimeUrl = '/voices/ort/';
      draft.chart.fontFamily = 'Georgia';
    });
    expect(state.config.ui.voicing.downloadedRuntimeUrl).toBe('/voices/ort/');
    expect(state.manifestSettings).not.toHaveProperty(RUNTIME);
    expect(state.manifestSettings['chart.fontFamily']).toBe('Georgia');
  });

  it('are found in a manifest written flat or nested', () => {
    expect(pageOnlySettingsIn({ [RUNTIME]: 'x', 'chart.fontFamily': 'Georgia' })).toEqual([RUNTIME]);
    expect(pageOnlySettingsIn({ ui: { voicing: { downloadedModelsUrl: 'x', pitch: 1 } } })).toEqual([MODELS]);
    expect(pageOnlySettingsIn(undefined)).toEqual([]);
  });

  it('are warned about once when a manifest sets them, naming each', () => {
    const state = new ManifestState(new GlobalState({}), {});
    const warn = vi.spyOn((state as unknown as { log: { warn: (m: string) => void } }).log, 'warn');
    state.loadFrom(urls);
    const ours = warn.mock.calls.map(([m]) => m).filter(m => /only the page itself can set it/.test(m));
    expect(ours).toHaveLength(2);
    expect(ours.join('\n')).toContain(RUNTIME);
    expect(ours.join('\n')).toContain(MODELS);
    // Not again when the config is rebuilt (here, for new CSS)
    state.setCssSettings({ 'chart.fontFamily': 'Georgia' });
    expect(warn.mock.calls.filter(([m]) => /only the page itself can set it/.test(m))).toHaveLength(2);
  });

  it('aren\'t warned about when a manifest doesn\'t set them', () => {
    const state = new ManifestState(new GlobalState({}), {});
    const warn = vi.spyOn((state as unknown as { log: { warn: (m: string) => void } }).log, 'warn');
    state.loadFrom({ 'chart.fontFamily': 'Georgia' }, urls);
    expect(warn.mock.calls.filter(([m]) => /only the page itself can set it/.test(m))).toEqual([]);
  });
});
