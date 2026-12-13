// MINIMAL OPTIONS' SUMMARY: Minimal mode's own settings (ui.minimal.*),
// grouped by the options dialog that has the settings they set, so Minimal
// Options can list each value under its dialog, with a gear that opens that
// dialog with those controls outlined. Kept apart from the dialog so it can
// be tested.

import { MINIMAL_LINKS } from './minimal_mode';
import type { ConfigSetting } from '../config/config_types';

/** A group of the summary: an options dialog and Minimal's settings for it */
export interface MinimalGroup {
  /** The dialog, by the name ParaControlPanel.openSettingsDialog() takes */
  dialog: string;
  /** The dialog's title, a localization key */
  title: string;
  /** Minimal mode's own settings, under ui.minimal, in the order listed */
  own: readonly string[];
}

export const MINIMAL_GROUPS: readonly MinimalGroup[] = [
  { dialog: 'chartType', title: 'cpanel.tabs.chart.chart_type_dialog.title',
    own: ['lineWidth', 'leaderLineWidth'] },
  { dialog: 'symbols', title: 'cpanel.tabs.chart.symbols_dialog.title',
    own: ['symbolRadius', 'symbolFill', 'symbolStrokeWidth'] },
  { dialog: 'highlight', title: 'cpanel.tabs.colors.highlight_dialog.title',
    own: ['visitedStyle', 'haloOpacity', 'isDimOtherSeries', 'isHideSystemFocusRing'] },
  { dialog: 'colorPrefs', title: 'cpanel.tabs.chart.minimal_dialog.color_prefs_title',
    own: ['isMutedPalette'] },
  { dialog: 'axes', title: 'cpanel.tabs.chart.axes_dialog.title',
    own: ['isDrawAxisLines', 'tickLength', 'tickGap', 'horizGridlineWidth', 'vertGridlineWidth'] },
  { dialog: 'text', title: 'cpanel.tabs.chart.text_dialog.title',
    own: ['fontFamily', 'fontSize', 'fontWeight'] },
  { dialog: 'spacing', title: 'cpanel.tabs.chart.spacing_dialog.title',
    own: ['padding', 'titleGap', 'axisTitleGap'] },
  { dialog: 'controlPanel', title: 'cpanel.tabs.controls.control_panel_dialog.title',
    own: ['isPlainTabs'] },
  { dialog: 'popup', title: 'cpanel.tabs.chart.minimal_dialog.popup_title',
    own: ['isShowPopups', 'popupActivation', 'popupShape', 'popupFill', 'popupFontSize',
      'popupOpacity', 'popupMargin', 'popupPadding'] },
  { dialog: 'caption', title: 'cpanel.tabs.chart.caption_dialog.title',
    own: ['captionFormat', 'isExplorationBarVisible'] },
];

/**
 * The settings Minimal mode sets from these of its own: their controls are
 * the ones outlined in the dialog. The muted palette sets both palettes.
 */
export function minimalHighlights(own: readonly string[]): string[] {
  const paths = MINIMAL_LINKS.filter(link => own.includes(link.own)).map(link => link.path);
  if (own.includes('isMutedPalette')) paths.push('color.colorPalette', 'color.darkPalette');
  return paths;
}

/** The parts of a setting's metadata (config_metadata.ts) a value is shown from */
export interface SettingDisplayMeta {
  control?: string;
  controlOptions?: {
    options?: string[];
    values?: ConfigSetting[];
    buttons?: Record<string, { label: string }>;
    unit?: string;
  };
}

/**
 * A setting's value as its control shows it: a radio button's or dropdown
 * option's label, a slider's value with its unit, a checkbox's `on` or
 * `off` (localized by the caller), or the value itself.
 */
export function formatSettingValue(
  meta: SettingDisplayMeta | undefined, value: ConfigSetting, on: string, off: string,
): string {
  const opts = meta?.controlOptions;
  switch (meta?.control) {
    case 'checkbox':
      return value ? on : off;
    case 'radio':
      return opts?.buttons?.[String(value)]?.label ?? String(value);
    case 'dropdown': {
      const options = opts?.options ?? [];
      const values = opts?.values ?? options;
      const i = values.findIndex(v => String(v) === String(value));
      return i >= 0 && options[i] !== undefined ? options[i] : String(value);
    }
    case 'slider':
      return `${value}${opts?.unit ?? ''}`;
    default:
      return String(value);
  }
}
