// Reset to defaults for the settings dialogs. resetButton() in
// lib/ui/dialog_layout.ts provides the button; this file does the resetting:
// - resetSettings(): named settings back to their defaults, chart-wide;
// - resetViews(): every setting control a dialog shows (by its views),
//   including per-instance ones such as each legend's or each marker
//   region's, which are reset for that instance.

import { SettingsManager } from '../../state/settings_manager';
import { defaultConfig } from '../../config/config_defaults';
import type { ParaState } from '../../state/parastate';
import type { ConfigGroup } from '../../config/config_types';

/** The default value of a setting, by path */
function defaultOf(key: string) {
  return SettingsManager.get(key, defaultConfig as unknown as ConfigGroup);
}

/** Put these settings back to their defaults, chart-wide, in one update */
export function resetSettings(paraState: ParaState, keys: string[]) {
  if (!keys.length) return;
  paraState.updateConfig(draft => {
    for (const key of keys) {
      SettingsManager.set(key, defaultOf(key), draft as unknown as ConfigGroup);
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
  const byInstance = new Map<string, string[]>();
  for (const info of infos) {
    if (!info.instanceID) continue;
    byInstance.set(info.instanceID, [...(byInstance.get(info.instanceID) ?? []), info.key]);
  }
  for (const [instanceID, keys] of byInstance) {
    paraState.updateConfig(draft => {
      for (const key of keys) {
        SettingsManager.set(key, defaultOf(key), draft as unknown as ConfigGroup);
      }
    }, false, instanceID);
  }
}
