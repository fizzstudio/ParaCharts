// MINIMAL MODE: which settings the mode sets, from its own settings
// (ui.minimal.*), and turning it on or off on a config. ParaView runs this
// inside a config update when the mode or its settings change; it's kept
// apart from ParaView so it can be tested on a plain config. Built like
// Dyslexia mode (dyslexia_mode.ts), and shares its apply and restore.

import { SettingsManager } from './settings_manager';
import { applyModeValues, type ModeSavedValue } from './dyslexia_mode';
import type { ConfigGroup, ConfigSetting } from '../config/config_types';

/**
 * One setting Minimal mode sets (`path`) from one of its own (ui.minimal.
 * `own`). `toTarget` converts the mode's value to the setting's, and
 * `fromTarget` back, where their types differ. Several settings can share
 * one of the mode's values (both axes' lines; all four popup paddings).
 */
export interface MinimalLink {
  path: string;
  own: string;
  toTarget?: (value: ConfigSetting) => ConfigSetting;
  fromTarget?: (value: ConfigSetting) => ConfigSetting;
}

/**
 * The settings Minimal mode sets from its own, apart from the palettes:
 * thin lines, small filled symbols with thin outlines, the visited point
 * marked with a halo, no axis lines (the ticks, shorter, and their values
 * stay, a little apart from the axes), horizontal gridlines shown only on
 * hover, its own font, smaller and lighter, with a little word spacing and
 * more line spacing, which the caption follows, more room around the chart,
 * its title and its axis titles, popups as small text close to the point
 * on a faint backing, and the concise caption. The symbol size is a radius
 * in pixels, as chart.symbolRadius is. Also how ParaView saves a change made
 * while the mode is on back to the mode's own setting (minimalWriteBack()).
 */
export const MINIMAL_LINKS: readonly MinimalLink[] = [
  // Lines and symbols (Chart Type Options, Symbol Options)
  { path: 'type.line.lineWidth', own: 'lineWidth' },
  { path: 'chart.symbolRadius', own: 'symbolRadius' },
  { path: 'chart.symbolFill', own: 'symbolFill' },
  { path: 'chart.symbolStrokeWidth', own: 'symbolStrokeWidth' },
  // Thinner lines from direct labels to their series
  { path: 'type.line.leaderLineWidth', own: 'leaderLineWidth' },
  // The visited point marked with a halo in its series color, not a larger
  // red point (Highlight Options; visited_style.ts)
  { path: 'highlight.visitedStyle', own: 'visitedStyle' },
  { path: 'highlight.haloOpacity', own: 'haloOpacity' },
  // The other series dimmed while one, or a point on it, is visited
  { path: 'chart.isDimOtherSeriesOnVisit', own: 'isDimOtherSeries' },
  // No browser focus ring around the chart
  { path: 'ui.isHideSystemFocusRing', own: 'isHideSystemFocusRing' },
  // The axes and gridlines (Axes and Grid Options): one value of the
  // mode's for both axes
  { path: 'axis.horiz.line.isDrawAxisLine', own: 'isDrawAxisLines' },
  { path: 'axis.vert.line.isDrawAxisLine', own: 'isDrawAxisLines' },
  { path: 'axis.horiz.ticks.offsetGap', own: 'tickGap' },
  { path: 'axis.vert.ticks.offsetGap', own: 'tickGap' },
  { path: 'axis.horiz.ticks.length', own: 'tickLength' },
  { path: 'axis.vert.ticks.length', own: 'tickLength' },
  { path: 'grid.horizStrokeWidth', own: 'horizGridlineWidth' },
  { path: 'grid.vertStrokeWidth', own: 'vertGridlineWidth' },
  // The chart's text (Text Options)
  { path: 'chart.fontFamily', own: 'fontFamily' },
  { path: 'chart.fontSize', own: 'fontSize' },
  // A number in the mode's setting; chart.fontWeight is a CSS weight string
  { path: 'chart.fontWeight', own: 'fontWeight', toTarget: String, fromTarget: Number },
  { path: 'chart.letterSpacing', own: 'letterSpacing' },
  { path: 'chart.wordSpacing', own: 'wordSpacing' },
  { path: 'chart.lineHeight', own: 'lineHeight' },
  // The caption in the chart's text, each property linked (Text Options'
  // "same as chart")
  { path: 'controlPanel.caption.isFontSameAsChart', own: 'isFontSameAsChart' },
  { path: 'controlPanel.caption.isSizeSameAsChart', own: 'isSizeSameAsChart' },
  { path: 'controlPanel.caption.isWeightSameAsChart', own: 'isWeightSameAsChart' },
  { path: 'controlPanel.caption.isLetterSpacingSameAsChart', own: 'isLetterSpacingSameAsChart' },
  { path: 'controlPanel.caption.isWordSpacingSameAsChart', own: 'isWordSpacingSameAsChart' },
  { path: 'controlPanel.caption.isLineHeightSameAsChart', own: 'isLineHeightSameAsChart' },
  // The room around the chart and its titles (Spacing Options): one value
  // of the mode's for both axis titles
  { path: 'chart.padding', own: 'padding' },
  { path: 'chart.title.margin', own: 'titleGap' },
  { path: 'axis.horiz.title.gap', own: 'axisTitleGap' },
  { path: 'axis.vert.title.gap', own: 'axisTitleGap' },
  // The Control Panel's plain tabs
  { path: 'controlPanel.isPlainTabs', own: 'isPlainTabs' },
  // Popups: shown, on hover; small text close to the point, on a faint
  // backing of the chart's background color; one padding for all four sides
  { path: 'chart.isShowPopups', own: 'isShowPopups' },
  { path: 'popup.activation', own: 'popupActivation' },
  { path: 'popup.shape', own: 'popupShape' },
  { path: 'popup.backgroundColor', own: 'popupFill' },
  { path: 'popup.fontSize', own: 'popupFontSize' },
  { path: 'popup.opacity', own: 'popupOpacity' },
  { path: 'popup.margin', own: 'popupMargin' },
  { path: 'popup.leftPadding', own: 'popupPadding' },
  { path: 'popup.rightPadding', own: 'popupPadding' },
  { path: 'popup.upPadding', own: 'popupPadding' },
  { path: 'popup.downPadding', own: 'popupPadding' },
  // The concise caption (ParaView remakes the caption when this changes),
  // and no exploration bar beside it
  { path: 'description.captionFormat', own: 'captionFormat' },
  { path: 'controlPanel.isExplorationBarVisible', own: 'isExplorationBarVisible' },
];

/**
 * The settings Minimal mode sets, and their values, from its own settings
 * in `config`: the muted palettes (Om, and Aum in dark mode), if its
 * setting is on, then MINIMAL_LINKS.
 */
export function minimalTargets(config: ConfigGroup): [path: string, value: ConfigSetting][] {
  const own = (key: string) => SettingsManager.get(`ui.minimal.${key}`, config);
  // The muted palettes: Om, and Aum, its dark set, as dark mode's own
  // palette (color.darkPalette), so the chart switches between them by
  // itself as dark mode turns on and off; none if the mode's setting is off
  const palette: [string, ConfigSetting][] = own('isMutedPalette')
    ? [['color.colorPalette', 'om'], ['color.darkPalette', 'aum']]
    : [];
  return [
    ...palette,
    ...MINIMAL_LINKS.map(({ path, own: key, toTarget }): [string, ConfigSetting] =>
      [path, toTarget ? toTarget(own(key)) : own(key)]),
  ];
}

/**
 * For a change the user made to a setting Minimal mode sets, while the mode
 * is on: the mode's own setting to save it to, and the value, so the change
 * sticks the next time the mode turns on. Undefined for a setting with no
 * one own setting behind it (the palettes, set together from a checkbox).
 */
export function minimalWriteBack(
  path: string, value: ConfigSetting,
): [ownPath: string, value: ConfigSetting] | undefined {
  const link = MINIMAL_LINKS.find(l => l.path === path);
  if (!link) return undefined;
  return [`ui.minimal.${link.own}`, link.fromTarget ? link.fromTarget(value) : value];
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
