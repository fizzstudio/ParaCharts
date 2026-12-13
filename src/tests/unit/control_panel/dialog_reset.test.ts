// DIALOG RESET: resetSettings() puts settings back to their values as the
// chart's author made them (ParaState.authoredValue()); for a setting the
// author's config doesn't have, or before one is built, to the chart type's
// default (chartTypeDefaults) where it has one, else ParaCharts'
// defaultConfig. A stand-in ParaState is enough: resetSettings() reads only
// its type and authored values, and edits a config draft.
import { describe, it, expect } from 'vitest';
import { resetSettings, withModeDefaults } from '../../../../lib/control_panel/dialogs/dialog_reset';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ParaState } from '../../../../lib/state/parastate';

// A config, changed by the user, and a stand-in for the chart's state, with
// the author's values (`authored`, by path)
function chart(type: string, authored: Record<string, string | boolean> = {}) {
  const config = structuredClone(defaultConfig);
  config.legend.position = 'west';
  config.legend.isAlwaysDrawLegend = false;
  const paraState = {
    type,
    authoredValue: (path: string) => authored[path],
    updateConfig(edit: (draft: typeof config) => void) { edit(config); },
  } as unknown as ParaState;
  return { config, paraState };
}

describe('resetSettings', () => {
  it('uses the chart type\'s defaults where it has them', () => {
    const { config, paraState } = chart('scatter');
    resetSettings(paraState, ['legend.position', 'legend.isAlwaysDrawLegend']);
    expect(config.legend.position).toBe('north');
    expect(config.legend.isAlwaysDrawLegend).toBe(true);
  });

  it('uses ParaCharts\' defaults for a type without its own', () => {
    const { config, paraState } = chart('pie');
    resetSettings(paraState, ['legend.position', 'legend.isAlwaysDrawLegend']);
    expect(config.legend.position).toBe(defaultConfig.legend.position);
    expect(config.legend.isAlwaysDrawLegend).toBe(defaultConfig.legend.isAlwaysDrawLegend);
  });

  it('goes back to the author\'s value where the author set one', () => {
    const { config, paraState } = chart('scatter', { 'legend.position': 'south' });
    resetSettings(paraState, ['legend.position', 'legend.isAlwaysDrawLegend']);
    expect(config.legend.position).toBe('south');
    // Not set by the author: the chart type's default
    expect(config.legend.isAlwaysDrawLegend).toBe(true);
  });
});

// RESET ALL: a mode chosen in the list brings its own starting values
// (ParaView.modeDefaults), which aren't listed on their own
describe('withModeDefaults', () => {
  const modeDefaults = { 'ui.isDyslexiaModeEnabled': ['crosshair.target', 'crosshair.width'] };

  it('adds a chosen mode\'s starting values', () => {
    expect(withModeDefaults(['ui.isDyslexiaModeEnabled', 'ui.voicing.rate'], modeDefaults))
      .toEqual(['ui.isDyslexiaModeEnabled', 'ui.voicing.rate', 'crosshair.target', 'crosshair.width']);
  });

  it('leaves them alone when the mode is not chosen', () => {
    expect(withModeDefaults(['ui.voicing.rate'], modeDefaults)).toEqual(['ui.voicing.rate']);
  });

  it('lists each path once', () => {
    expect(withModeDefaults(['ui.isDyslexiaModeEnabled', 'crosshair.width'], modeDefaults))
      .toEqual(['ui.isDyslexiaModeEnabled', 'crosshair.width', 'crosshair.target']);
  });
});
