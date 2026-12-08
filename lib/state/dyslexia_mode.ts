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
 * what the mode applies to. The chart takes the font family and size (as its
 * font scale) only: its labels are laid out by measuring their text, and it
 * has no letter or word spacing settings.
 */
export function dyslexiaTargets(applyTo: DyslexiaApplyTo): [target: string, source: string][] {
  const caption: [string, string][] = [
    ['controlPanel.caption.fontFamily', 'ui.dyslexia.fontFamily'],
    ['controlPanel.caption.fontSize', 'ui.dyslexia.fontSize'],
    ['controlPanel.caption.letterSpacing', 'ui.dyslexia.letterSpacing'],
    ['controlPanel.caption.wordSpacing', 'ui.dyslexia.wordSpacing'],
    ['controlPanel.caption.lineHeight', 'ui.dyslexia.lineHeight'],
  ];
  const chart: [string, string][] = [
    ['chart.fontFamily', 'ui.dyslexia.fontFamily'],
    ['chart.fontScale', 'ui.dyslexia.fontSize'],
  ];
  switch (applyTo) {
    case 'captions': return caption;
    case 'chart': return chart;
    default: return [...caption, ...chart];
  }
}

/**
 * Turn Dyslexia mode's settings on or off in `config`. `saved` holds the
 * values the mode replaced; any are restored first, so re-applying (after a
 * dialog change) starts from the user's own values. Then, if on, the current
 * values are saved and the dyslexia values applied.
 *
 * KNOWN ISSUE: a target the user changes while the mode is on (say, the
 * caption font size in Caption Settings) is put back to its value from
 * before the mode when the mode turns off or re-applies, so the user's
 * change is lost.
 *
 * KNOWN ISSUE: low-vision mode also saves and restores chart.fontScale (in
 * ParaView's _modeSaved). With both modes on, turning them off in the order
 * they were turned on leaves low-vision's scale in place: low vision on
 * (saves 1, sets 2), Dyslexia on (saves 2), low vision off (restores 1),
 * Dyslexia off (restores 2).
 */
export function applyDyslexiaMode(
  config: ConfigGroup, saved: Map<string, ConfigSetting>, on: boolean, applyTo: DyslexiaApplyTo
) {
  for (const [path, value] of saved) {
    SettingsManager.set(path, value, config);
  }
  saved.clear();
  if (on) {
    for (const [target, source] of dyslexiaTargets(applyTo)) {
      saved.set(target, SettingsManager.get(target, config));
      SettingsManager.set(target, SettingsManager.get(source, config), config);
    }
  }
}
