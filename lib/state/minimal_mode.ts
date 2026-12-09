// MINIMAL MODE: which settings the mode sets, from its own settings
// (ui.minimal.*), and turning it on or off on a config. ParaView runs this
// inside a config update when the mode or its settings change; it's kept
// apart from ParaView so it can be tested on a plain config. Built like
// Dyslexia mode (dyslexia_mode.ts), and shares its apply and restore.

import { SettingsManager } from './settings_manager';
import { applyModeValues, type ModeSavedValue } from './dyslexia_mode';
import { symbolScaleForRadius } from '../view/symbol_style';
import type { ConfigGroup, ConfigSetting } from '../config/config_types';

/**
 * The settings Minimal mode sets, and their values, from its own settings
 * in `config`: thin lines, small filled symbols with thin outlines, no axis
 * lines (the ticks, shorter, and their values stay, a little apart from the
 * axes), horizontal gridlines shown only on hover, its own font at a
 * smaller size, and more room around the chart, its title and its axis
 * titles. The symbol size is given as a radius in pixels and set as
 * chart.symbolScale. One tick gap, one tick length, one gridline width and
 * one axis title gap serve both axes.
 */
export function minimalTargets(config: ConfigGroup): [path: string, value: ConfigSetting][] {
  const own = (key: string) => SettingsManager.get(`ui.minimal.${key}`, config);
  const isDrawAxisLines = own('isDrawAxisLines');
  return [
    ['type.line.lineWidth', own('lineWidth')],
    ['chart.symbolScale', symbolScaleForRadius(own('symbolRadius') as number)],
    ['chart.symbolFill', own('symbolFill')],
    ['chart.symbolStrokeWidth', own('symbolStrokeWidth')],
    ['axis.horiz.line.isDrawAxisLine', isDrawAxisLines],
    ['axis.vert.line.isDrawAxisLine', isDrawAxisLines],
    ['axis.horiz.ticks.offsetGap', own('tickGap')],
    ['axis.vert.ticks.offsetGap', own('tickGap')],
    ['axis.horiz.ticks.length', own('tickLength')],
    ['axis.vert.ticks.length', own('tickLength')],
    ['grid.isDrawHorizLines', own('isDrawHorizGridlines')],
    ['grid.isDrawVertLines', own('isDrawVertGridlines')],
    ['grid.horizStrokeWidth', own('gridlineStrokeWidth')],
    ['grid.vertStrokeWidth', own('gridlineStrokeWidth')],
    ['chart.fontFamily', own('fontFamily')],
    ['chart.fontScale', own('fontScale')],
    ['chart.padding', own('padding')],
    ['chart.title.margin', own('titleGap')],
    ['axis.horiz.title.gap', own('axisTitleGap')],
    ['axis.vert.title.gap', own('axisTitleGap')],
  ];
}

/**
 * Turn Minimal mode's settings on or off in `config` (applyModeValues()).
 * `saved` holds the values it replaced and set; `other` is Dyslexia mode's,
 * since both set the chart's font and size: whichever was turned on last
 * wins, and turning one off hands the other's value back.
 */
export function applyMinimalMode(
  config: ConfigGroup, saved: Map<string, ModeSavedValue>, on: boolean,
  other?: Map<string, ModeSavedValue>,
) {
  applyModeValues(config, saved, on, () => minimalTargets(config), other);
}
