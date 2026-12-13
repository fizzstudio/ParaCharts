// MINIMAL OPTIONS' SUMMARY: the controls Minimal mode sets, grouped by the
// options dialog they're in (MINIMAL_GROUPS), so Minimal Options can list
// each one under its dialog, with the control's own label and its value as
// the control shows it (settingMeta(), formatSettingValue()), and open the
// dialog with those controls highlighted (groupHighlights()). Kept apart
// from the dialog so it can be tested.

import type { ConfigSetting } from '../config/config_types';

/**
 * One line of the summary: a control in the target dialog, by the settings
 * it shows (more than one where Minimal mode sets several alike: both axes,
 * all four popup sides), with the control's own label unless `label` gives
 * another (a localization key). `bothAxes` marks one value standing for the
 * horizontal and vertical axes' controls alike. `kind` names a control the
 * dialog builds by hand, shown as it shows it; otherwise the setting's
 * metadata says how (formatSettingValue()).
 */
export interface SummaryItem {
  paths: readonly string[];
  label?: string;
  bothAxes?: boolean;
  kind?: 'gridlines' | 'padding' | 'visitedStyle' | 'palette';
}

/** A group of the summary: an options dialog and the controls in it that Minimal mode sets */
export interface MinimalGroup {
  /** The dialog, by the name ParaControlPanel.openSettingsDialog() takes */
  dialog: string;
  /** The dialog's title, a localization key, as its Open button names it */
  title: string;
  /** The group's short name, without "Options", a localization key */
  name: string;
  /** Its controls, in the dialog's order */
  items: readonly SummaryItem[];
}

const AXES = (end: string) => ['axis.horiz.' + end, 'axis.vert.' + end];

export const MINIMAL_GROUPS: readonly MinimalGroup[] = [
  { dialog: 'chartType', name: 'cpanel.tabs.chart.minimal_dialog.group_chart_type',
    title: 'cpanel.tabs.chart.chart_type_dialog.title', items: [
      { paths: ['type.line.lineWidth'] },
      { paths: ['type.line.leaderLineWidth'] },
    ] },
  { dialog: 'symbols', name: 'cpanel.tabs.chart.minimal_dialog.group_symbols',
    title: 'cpanel.tabs.chart.symbols_dialog.title', items: [
      { paths: ['chart.symbolRadius'] },
      { paths: ['chart.symbolFill'] },
      { paths: ['chart.symbolStrokeWidth'] },
    ] },
  { dialog: 'highlight', name: 'cpanel.tabs.chart.minimal_dialog.group_highlight',
    title: 'cpanel.tabs.colors.highlight_dialog.title', items: [
      { paths: ['highlight.visitedStyle'], label: 'cpanel.tabs.colors.highlight_dialog.visited',
        kind: 'visitedStyle' },
      { paths: ['highlight.haloOpacity'] },
      { paths: ['chart.isDimOtherSeriesOnVisit'] },
      { paths: ['ui.isHideSystemFocusRing'] },
    ] },
  { dialog: 'colorPrefs', name: 'cpanel.tabs.chart.minimal_dialog.group_color_prefs',
    title: 'cpanel.tabs.chart.minimal_dialog.color_prefs_title', items: [
      { paths: ['color.colorPalette'], label: 'cpanel.tabs.colors.color_dialog.light_palette',
        kind: 'palette' },
      { paths: ['color.darkPalette'], label: 'cpanel.tabs.colors.color_dialog.dark_palette',
        kind: 'palette' },
    ] },
  { dialog: 'axes', name: 'cpanel.tabs.chart.minimal_dialog.group_axes',
    title: 'cpanel.tabs.chart.axes_dialog.title', items: [
      { paths: AXES('line.isDrawAxisLine'), bothAxes: true },
      { paths: AXES('ticks.length'), bothAxes: true },
      { paths: AXES('ticks.offsetGap'), bothAxes: true },
      { paths: ['grid.horizStrokeWidth'], label: 'cpanel.tabs.chart.axes_dialog.horiz_gridlines',
        kind: 'gridlines' },
      { paths: ['grid.vertStrokeWidth'], label: 'cpanel.tabs.chart.axes_dialog.vert_gridlines',
        kind: 'gridlines' },
    ] },
  { dialog: 'text', name: 'cpanel.tabs.chart.minimal_dialog.group_text',
    title: 'cpanel.tabs.chart.text_dialog.title', items: [
      // Row by row, as the dialog shows them: the chart's control, then
      // the caption's link to it
      { paths: ['chart.fontFamily'] },
      { paths: ['controlPanel.caption.isFontSameAsChart'] },
      { paths: ['chart.fontSize'] },
      { paths: ['controlPanel.caption.isSizeSameAsChart'] },
      { paths: ['chart.fontWeight'] },
      { paths: ['controlPanel.caption.isWeightSameAsChart'] },
      { paths: ['chart.letterSpacing'] },
      { paths: ['controlPanel.caption.isLetterSpacingSameAsChart'] },
      { paths: ['chart.wordSpacing'] },
      { paths: ['controlPanel.caption.isWordSpacingSameAsChart'] },
      { paths: ['chart.lineHeight'] },
      { paths: ['controlPanel.caption.isLineHeightSameAsChart'] },
    ] },
  { dialog: 'spacing', name: 'cpanel.tabs.chart.minimal_dialog.group_spacing',
    title: 'cpanel.tabs.chart.spacing_dialog.title', items: [
      { paths: ['chart.padding'], label: 'cpanel.tabs.chart.spacing_dialog.padding', kind: 'padding' },
      { paths: ['chart.title.margin'] },
      { paths: ['axis.horiz.title.gap'] },
      { paths: ['axis.vert.title.gap'] },
    ] },
  { dialog: 'controlPanel', name: 'cpanel.tabs.chart.minimal_dialog.group_control_panel',
    title: 'cpanel.tabs.controls.control_panel_dialog.title', items: [
      { paths: ['controlPanel.isPlainTabs'] },
    ] },
  { dialog: 'popup', name: 'cpanel.tabs.chart.minimal_dialog.group_popups',
    title: 'cpanel.tabs.chart.minimal_dialog.popup_title', items: [
      // The Chart tab's checkbox, which names it "popups"
      { paths: ['chart.isShowPopups'], label: 'cpanel.tabs.chart.popups' },
      { paths: ['popup.shape'] },
      { paths: ['popup.activation'] },
      { paths: ['popup.opacity'] },
      { paths: ['popup.backgroundColor'] },
      { paths: ['popup.fontSize'] },
      { paths: ['popup.margin'] },
      { paths: ['popup.upPadding', 'popup.rightPadding', 'popup.downPadding', 'popup.leftPadding'],
        label: 'cpanel.tabs.chart.popup_dialog.padding', kind: 'padding' },
    ] },
  { dialog: 'caption', name: 'cpanel.tabs.chart.minimal_dialog.group_captions',
    title: 'cpanel.tabs.chart.caption_dialog.title', items: [
      { paths: ['description.captionFormat'] },
      { paths: ['controlPanel.isExplorationBarVisible'] },
    ] },
];

/** The settings a group's controls show: the ones highlighted in its dialog */
export function groupHighlights(group: MinimalGroup): string[] {
  return group.items.flatMap(item => [...item.paths]);
}

/**
 * A setting's metadata (config_metadata.ts), by path; a chart type's
 * setting may come from a template group (type.pastry for type.pie, …)
 */
export function settingMeta(
  metadata: Record<string, { settings?: Record<string, unknown> } | undefined>, path: string,
): (SettingDisplayMeta & { label?: string }) | undefined {
  const segs = path.split('.');
  const name = segs.at(-1)!;
  const direct = metadata[segs.slice(0, -1).join('.')]?.settings?.[name];
  if (direct || segs[0] !== 'type') return direct as (SettingDisplayMeta & { label?: string }) | undefined;
  const rest = segs.slice(2, -1).join('.');
  for (const [group, meta] of Object.entries(metadata)) {
    const gs = group.split('.');
    if (gs[0] === 'type' && gs.slice(2).join('.') === rest && meta?.settings?.[name]) {
      return meta.settings[name] as SettingDisplayMeta & { label?: string };
    }
  }
  return undefined;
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
