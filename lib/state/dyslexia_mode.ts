// DYSLEXIA MODE: which settings the mode overrides, and applying or
// restoring them on a config. ParaView runs these inside a config update
// when the mode or its settings change; they're kept apart from ParaView so
// they can be tested on a plain config.

import { SettingsManager } from './settings_manager';
import type { ConfigGroup, ConfigSetting } from '../config/config_types';

/** What Dyslexia mode applies to: the ui.dyslexia.applyTo setting */
export type DyslexiaApplyTo = 'captions' | 'chart' | 'both';

/**
 * The settings Dyslexia mode sets, each from its ui.dyslexia.* setting, for
 * what the mode applies to: the same for the caption and the chart.
 */
export function dyslexiaTargets(applyTo: DyslexiaApplyTo): [target: string, source: string][] {
  const caption: [string, string][] = [
    ['controlPanel.caption.fontFamily', 'ui.dyslexia.fontFamily'],
    ['controlPanel.caption.fontSize', 'ui.dyslexia.fontSize'],
    ['controlPanel.caption.letterSpacing', 'ui.dyslexia.letterSpacing'],
    ['controlPanel.caption.wordSpacing', 'ui.dyslexia.wordSpacing'],
    ['controlPanel.caption.lineHeight', 'ui.dyslexia.lineHeight'],
  ];
  // The chart's line spacing spaces its wrapped text, such as long titles
  const chart: [string, string][] = [
    ['chart.fontFamily', 'ui.dyslexia.fontFamily'],
    ['chart.fontSize', 'ui.dyslexia.fontSize'],
    ['chart.letterSpacing', 'ui.dyslexia.letterSpacing'],
    ['chart.wordSpacing', 'ui.dyslexia.wordSpacing'],
    ['chart.lineHeight', 'ui.dyslexia.lineHeight'],
  ];
  switch (applyTo) {
    case 'captions': return caption;
    case 'chart': return chart;
    default: return [...caption, ...chart];
  }
}

/**
 * A setting a mode (Dyslexia or low vision) changed: the value it replaced
 * and the value it set. Keeping both lets the mode tell, when it turns off,
 * whether anything else has changed the setting since.
 */
export interface ModeSavedValue {
  previous: ConfigSetting;
  applied: ConfigSetting;
}

/**
 * Undo a mode's change to one setting, `path`, in `config`, without undoing
 * anyone else's:
 * - Still the value the mode set: put back the value it replaced.
 * - Changed since by the other mode (`other` replaced the value this mode
 *   set): leave it, and hand this mode's `previous` to the other mode, so
 *   the user's own value comes back when that mode turns off.
 * - Changed since by the user: leave it; their change wins.
 * Dyslexia and Minimal mode both change the chart's font, size and spacing,
 * which is why the hand-off is needed: Minimal on (16 → 14), Dyslexia on (14 → 18),
 * Minimal off (keeps 18, hands over 16), Dyslexia off (back to 16).
 */
export function restoreModeValue(
  config: ConfigGroup, path: string, saved: ModeSavedValue, other?: Map<string, ModeSavedValue>,
) {
  const current = SettingsManager.get(path, config);
  if (current === saved.applied) {
    SettingsManager.set(path, saved.previous, config);
    return;
  }
  const others = other?.get(path);
  if (others && others.previous === saved.applied) {
    others.previous = saved.previous;
  }
}

/**
 * Turn Dyslexia mode's settings on or off in `config`. `saved` holds the
 * values the mode replaced and set; any are restored first (see
 * restoreModeValue(), which keeps a change made since by the user or by
 * Minimal mode, `other`), so re-applying (after a dialog change) starts
 * from the user's own values. Then, if on, the current values are saved and
 * the dyslexia values applied.
 */
export function applyDyslexiaMode(
  config: ConfigGroup, saved: Map<string, ModeSavedValue>, on: boolean, applyTo: DyslexiaApplyTo,
  other?: Map<string, ModeSavedValue>,
) {
  applyModeValues(config, saved, on, () => dyslexiaTargets(applyTo)
    .map(([target, source]) => [target, SettingsManager.get(source, config)]), other);
}

/**
 * Turn a mode's settings on or off in `config` (Dyslexia and Minimal modes
 * share this). `saved` holds the values the mode replaced and set; any are
 * restored first (restoreModeValue(), which keeps a change made since by
 * the user or by the other mode, `other`), so re-applying starts from the
 * user's own values. Then, if on, each setting `targets()` names is saved
 * and set to its value. `targets` is called after the restore, so values
 * worked out from the config see the user's own.
 */
export function applyModeValues(
  config: ConfigGroup, saved: Map<string, ModeSavedValue>, on: boolean,
  targets: () => [path: string, value: ConfigSetting][], other?: Map<string, ModeSavedValue>,
) {
  for (const [path, value] of saved) {
    restoreModeValue(config, path, value, other);
  }
  saved.clear();
  if (on) {
    for (const [path, applied] of targets()) {
      saved.set(path, { previous: SettingsManager.get(path, config), applied });
      SettingsManager.set(path, applied, config);
    }
  }
}
