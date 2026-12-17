// CUSTOM SETTING: reading what the user types in the Advanced Settings
// dialog's Custom setting field, e.g. `axis.vert.line.isDrawAxisLine: false`,
// into a setting path and a value of that setting's type. Kept apart from
// the dialog so it can be tested on a plain config.

import { SettingsManager } from '../state/settings_manager';
import type { ConfigGroup, ConfigSetting } from '../config/config_types';

/** Why a custom setting couldn't be read */
export type CustomSettingError =
  /** Not `path: value` (or `path = value`) */
  | 'format'
  /** No setting at that path */
  | 'unknown'
  /** A value of the wrong type for the setting, e.g. text for a number */
  | 'type';

export type CustomSettingResult =
  | { ok: true; path: string; value: ConfigSetting }
  | { ok: false; error: CustomSettingError };

/**
 * Read `path: value` (or `path = value`) against `config`. The path may be
 * a setting's old name (SettingsManager.canonicalPath). The value is read
 * as JSON where it can be (true, 2.5, "text"), and must match the type of
 * the setting's current value: a number for a number, true or false for a
 * true/false setting. For a text setting, anything goes, taken as typed,
 * without surrounding quotes: `chart.fontWeight: 300` gives '300'.
 */
export function parseCustomSetting(text: string, config: ConfigGroup): CustomSettingResult {
  const match = /^\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)\s*[:=]\s*(.*?)\s*$/s.exec(text);
  if (!match || !match[2]) return { ok: false, error: 'format' };
  const path = SettingsManager.canonicalPath(match[1]);
  const raw = match[2];
  let current: ConfigSetting;
  try {
    // Throws for a missing setting or a group
    current = SettingsManager.get(path, config);
  } catch {
    return { ok: false, error: 'unknown' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  switch (typeof current) {
    case 'number':
      return typeof parsed === 'number' && Number.isFinite(parsed)
        ? { ok: true, path, value: parsed }
        : { ok: false, error: 'type' };
    case 'boolean':
      return typeof parsed === 'boolean'
        ? { ok: true, path, value: parsed }
        : { ok: false, error: 'type' };
    case 'string':
      // A quoted string as JSON reads it; anything else as typed, with
      // single quotes taken off
      if (typeof parsed === 'string') return { ok: true, path, value: parsed };
      return { ok: true, path, value: raw.replace(/^'(.*)'$/s, '$1') };
    default:
      return { ok: false, error: 'type' };
  }
}
