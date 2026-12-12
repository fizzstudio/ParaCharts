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
 * in `config`: the muted palettes (Om, and Aum in dark mode), thin lines, small filled symbols with thin outlines, no axis
 * lines (the ticks, shorter, and their values stay, a little apart from the
 * axes), horizontal gridlines shown only on hover, its own font at a
 * smaller size, more room around the chart, its title and its axis
 * titles, popups as small text close to the point on a faint backing, and
 * the concise caption. The symbol size is given as a radius in pixels and set as
 * chart.symbolScale. One tick gap, one tick length and one axis title gap
 * serve both axes; one popup padding serves all four sides.
 */
export function minimalTargets(config: ConfigGroup): [path: string, value: ConfigSetting][] {
  const own = (key: string) => SettingsManager.get(`ui.minimal.${key}`, config);
  const isDrawAxisLines = own('isDrawAxisLines');
  // The muted palettes: Om, and Aum, its dark set, as dark mode's own
  // palette (color.darkPalette), so the chart switches between them by
  // itself as dark mode turns on and off; none if the mode's setting is off
  const palette: [string, ConfigSetting][] = own('isMutedPalette')
    ? [['color.colorPalette', 'om'], ['color.darkPalette', 'aum']]
    : [];
  return [
    ...palette,
    ['type.line.lineWidth', own('lineWidth')],
    ['chart.symbolScale', symbolScaleForRadius(own('symbolRadius') as number)],
    ['chart.symbolFill', own('symbolFill')],
    ['chart.symbolStrokeWidth', own('symbolStrokeWidth')],
    // Thinner lines from direct labels to their series
    ['type.line.leaderLineWidth', own('leaderLineWidth')],
    // The visited point marked with a halo in its series color, not a
    // larger red point (Highlight Options; visited_style.ts)
    ['highlight.visitedStyle', own('visitedStyle')],
    ['highlight.haloOpacity', own('haloOpacity')],
    // The other series dimmed while one, or a point on it, is visited (off
    // by default outside the mode; Highlight Options has the same checkbox)
    ['chart.isDimOtherSeriesOnVisit', own('isDimOtherSeries')],
    // No browser focus ring around the chart (off by default outside the
    // mode; Highlight Options has the same checkbox)
    ['ui.isHideSystemFocusRing', own('isHideSystemFocusRing')],
    ['axis.horiz.line.isDrawAxisLine', isDrawAxisLines],
    ['axis.vert.line.isDrawAxisLine', isDrawAxisLines],
    ['axis.horiz.ticks.offsetGap', own('tickGap')],
    ['axis.vert.ticks.offsetGap', own('tickGap')],
    ['axis.horiz.ticks.length', own('tickLength')],
    ['axis.vert.ticks.length', own('tickLength')],
    ['grid.horizStrokeWidth', own('horizGridlineWidth')],
    ['grid.vertStrokeWidth', own('vertGridlineWidth')],
    ['chart.fontFamily', own('fontFamily')],
    ['chart.fontScale', own('fontScale')],
    // A number in the mode's slider; chart.fontWeight is a CSS weight string
    ['chart.fontWeight', String(own('fontWeight'))],
    ['chart.padding', own('padding')],
    ['chart.title.margin', own('titleGap')],
    ['axis.horiz.title.gap', own('axisTitleGap')],
    ['axis.vert.title.gap', own('axisTitleGap')],
    // The Control Panel's plain tabs
    ['controlPanel.isPlainTabs', own('isPlainTabs')],
    // Popups: shown, on hover; small text close to the point, on a faint
    // backing of the chart's background color; one padding for all four
    // sides
    ['chart.isShowPopups', own('isShowPopups')],
    ['popup.activation', own('popupActivation')],
    ['popup.shape', own('popupShape')],
    ['popup.backgroundColor', own('popupFill')],
    ['popup.fontSize', own('popupFontSize')],
    ['popup.opacity', own('popupOpacity')],
    ['popup.margin', own('popupMargin')],
    ['popup.leftPadding', own('popupPadding')],
    ['popup.rightPadding', own('popupPadding')],
    ['popup.upPadding', own('popupPadding')],
    ['popup.downPadding', own('popupPadding')],
    // The concise caption (ParaView remakes the caption when this changes),
    // and no exploration bar beside it
    ['description.captionFormat', own('captionFormat')],
    ['controlPanel.isExplorationBarVisible', own('isExplorationBarVisible')],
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
