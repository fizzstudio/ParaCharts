// Reset to defaults for the settings dialogs. resetButton() in
// lib/ui/dialog_layout.ts provides the button; this file does the resetting:
// - resetSettings(): named settings back to their defaults, chart-wide;
// - resetViews(): every setting control a dialog shows (by its views),
//   including per-instance ones such as each legend's or each marker
//   region's, which are reset for that instance.

import { SettingsManager } from '../../state/settings_manager';
import { defaultConfig } from '../../config/config_defaults';
import { chartTypeDefaults } from '../../state/settings_defaults';
import type { ParaState } from '../../state/parastate';
import type { ConfigGroup } from '../../config/config_types';

/**
 * The default value of a setting, by path, for this chart: its chart type's
 * default (chartTypeDefaults in lib/state/settings_defaults.ts) if it has
 * one, else the library-wide default in defaultConfig. ParaState applies the
 * chart-type defaults over defaultConfig when a chart loads, so this is the
 * value the chart started with, before its manifest: e.g. Reset keeps a
 * scatter chart's legend north, and a horizontal bar chart's south. Values
 * from the chart's manifest are not restored; "default" means ParaCharts'
 * own default.
 */
function defaultOf(paraState: ParaState, key: string) {
  const typeDefaults = chartTypeDefaults[paraState.type];
  // hasOwn: a chart-type default may itself be false or 0
  if (typeDefaults && Object.hasOwn(typeDefaults, key)) return typeDefaults[key];
  return SettingsManager.get(key, defaultConfig as unknown as ConfigGroup);
}

/** Put these settings back to their defaults, chart-wide, in one update */
export function resetSettings(paraState: ParaState, keys: string[]) {
  if (!keys.length) return;
  paraState.updateConfig(draft => {
    for (const key of keys) {
      SettingsManager.set(key, defaultOf(paraState, key), draft as unknown as ConfigGroup);
    }
  });
}

/**
 * Put every setting control shown in these views back to its default:
 * chart-wide ones in one update, then each instance's own values (legends,
 * marker regions) in an update for that instance.
 */
export function resetViews(paraState: ParaState, views: string[]) {
  const infos = paraState.settingControls.infosForViews(views);
  resetSettings(paraState, infos.filter(info => !info.instanceID).map(info => info.key));
  resetInstances(paraState, infos);
}

/**
 * Reset all (Advanced Settings dialog): every control in the Control Panel,
 * and `extraPaths` (settings changed with Custom setting), back to its
 * default, with the modes off and the saved preferences forgotten
 * (UserPreferenceManager.resetAll()). None of it is saved. Before the
 * preference manager exists, only the settings are reset.
 */
export function resetAll(paraState: ParaState, extraPaths: string[]) {
  const infos = paraState.settingControls.allInfos();
  const paths = [...infos.filter(info => !info.instanceID).map(info => info.key), ...extraPaths];
  const preferences = paraState.preferences;
  if (preferences) {
    preferences.resetAll(paths, path => defaultOf(paraState, path));
    preferences.withoutSaving(() => resetInstances(paraState, infos));
  } else {
    resetSettings(paraState, paths);
    resetInstances(paraState, infos);
  }
}

/**
 * What Reset all would change, for its confirmation dialog
 * (UserPreferenceManager.previewReset()): every chart-wide control and
 * `extraPaths` not at this chart's default, leaving out `exclude` (the
 * settings a mode holds for now), and the user's saved palettes, keys and
 * voices. Empty before the preference manager exists.
 */
export function previewResetAll(paraState: ParaState, extraPaths: string[], exclude: readonly string[]) {
  const paths = [...paraState.settingControls.allInfos()
    .filter(info => !info.instanceID).map(info => info.key), ...extraPaths];
  return paraState.preferences?.previewReset(paths, path => defaultOf(paraState, path), exclude) ?? [];
}

/**
 * The chosen entries of Reset all's list, plus the starting values of any
 * mode among them (ParaView.modeDefaults, by the setting that turns the mode
 * on), which aren't listed on their own: resetting a mode resets them too.
 */
export function withModeDefaults(chosen: readonly string[], modeDefaults: Record<string, readonly string[]>): string[] {
  return [...new Set([...chosen, ...chosen.flatMap(key => modeDefaults[key] ?? [])])];
}

/**
 * Reset only the chosen entries of previewResetAll() (their keys), to this
 * chart's defaults (UserPreferenceManager.resetSelected()).
 */
export function resetChosen(paraState: ParaState, keys: readonly string[]) {
  paraState.preferences?.resetSelected(keys, path => defaultOf(paraState, path));
}

// Each instance's own controls (legends, marker regions) among `infos`,
// back to their defaults
function resetInstances(paraState: ParaState, infos: { key: string; instanceID?: string }[]) {
  // Group the per-instance controls by instance; each instance's values are
  // stored apart from the chart-wide config, so each gets its own update
  const byInstance = new Map<string, string[]>();
  for (const info of infos) {
    if (!info.instanceID) continue;
    byInstance.set(info.instanceID, [...(byInstance.get(info.instanceID) ?? []), info.key]);
  }
  for (const [instanceID, keys] of byInstance) {
    paraState.updateConfig(draft => {
      for (const key of keys) {
        SettingsManager.set(key, defaultOf(paraState, key), draft as unknown as ConfigGroup);
      }
    }, false, instanceID); // false: notify observers, as a user change does
  }
}
