// DYSLEXIA MODE: which settings the mode sets, and their values, from its
// own settings (ui.dyslexia.*). ParaState puts them over the chart style's
// values while the mode is on (ParaState._rebuildKeepingChanges()), so
// there's nothing to apply or put back: turning the mode off rebuilds
// without them. A change the reader makes to one of them while the mode is
// on is written back to the mode's own setting (dyslexiaWriteBack()), so
// it's part of the reader's Dyslexia mode. Kept apart from ParaState so it
// can be tested on a plain config.

import { SettingsManager } from './settings_manager';
import type { ConfigGroup, ConfigSetting } from '../config/config_types';

/** What Dyslexia mode applies to: the ui.dyslexia.applyTo setting */
export type DyslexiaApplyTo = 'captions' | 'chart' | 'both';

/**
 * The crosshair Dyslexia mode starts, where the reader hasn't chosen their
 * own target and width. Only while the mode is on.
 */
export const DYSLEXIA_CROSSHAIR = { target: 'closestDatapoint', width: 2.5 } as const;

/**
 * The typography Dyslexia mode sets, each from its ui.dyslexia.* setting,
 * for what the mode applies to: the same for the caption and the chart.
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
 * Every setting Dyslexia mode can set: its typography, the crosshair, and
 * speaking on hover
 */
export const DYSLEXIA_PATHS: ReadonlySet<string> = new Set([
  ...dyslexiaTargets('both').map(([target]) => target),
  'crosshair.isShown', 'crosshair.target', 'crosshair.width',
  'ui.voicing.isHoverSpoken',
]);

/**
 * The settings Dyslexia mode sets while it's on, and their values, from
 * its own settings in `config`: its typography, for what it applies to;
 * the crosshair shown, if its Show crosshair is on; and speaking on hover,
 * if its Speak on hover is on (heard only with self-voicing on). The
 * crosshair's starting target and width are left to ParaState, which uses
 * them only where the reader hasn't chosen their own.
 */
export function dyslexiaValues(config: ConfigGroup): [path: string, value: ConfigSetting][] {
  const get = (path: string) => SettingsManager.get(path, config);
  const values = dyslexiaTargets(get('ui.dyslexia.applyTo') as DyslexiaApplyTo)
    .map(([target, source]): [string, ConfigSetting] => [target, get(source)]);
  if (get('ui.dyslexia.isCrosshairShown')) values.push(['crosshair.isShown', true]);
  if (get('ui.dyslexia.isHoverSpoken')) values.push(['ui.voicing.isHoverSpoken', true]);
  return values;
}

/**
 * The Dyslexia setting (ui.dyslexia.*) that a change to `path` is written
 * back to, and its value, while the mode sets `path`; undefined for a
 * setting it doesn't keep a value of its own for (the crosshair's target
 * and width, which are the reader's own).
 */
export function dyslexiaWriteBack(
  path: string, value: ConfigSetting,
): [ownPath: string, ownValue: ConfigSetting] | undefined {
  if (path === 'crosshair.isShown') return ['ui.dyslexia.isCrosshairShown', value];
  if (path === 'ui.voicing.isHoverSpoken') return ['ui.dyslexia.isHoverSpoken', value];
  const target = dyslexiaTargets('both').find(([target]) => target === path);
  return target ? [target[1], value] : undefined;
}
