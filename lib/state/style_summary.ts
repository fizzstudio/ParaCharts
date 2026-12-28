// THE CHART STYLE DIALOG'S LIST: what the chart style sets
// (ParaState.styleSettings()), grouped by the options dialog that holds
// each setting (STYLE_DIALOGS, from the setting's metadata, parentView), so
// the dialog can list each one under its dialog, with the control's own
// label and its value as the control shows it (settingMeta(),
// formatSettingValue()), and open the dialog with those controls
// highlighted. A setting with no such dialog is listed under its part of
// the settings ("crosshair", "chart"), with no dialog to open. Generated,
// not written out by hand, so any style's settings can be listed. Kept
// apart from the dialog so it can be tested.

import type { ConfigSetting } from '../config/config_types';

/** One of the options dialogs the Chart Style dialog can open */
export interface StyleDialog {
  /** The dialog, by the name ParaControlPanel.openSettingsDialog() takes */
  dialog: string;
  /** The group's name in the list, a localization key */
  name: string;
  /** The dialog's title, a localization key, as its Open button names it */
  title: string;
  /** The views its settings are in (their metadata's parentView), by prefix */
  views: readonly string[];
  /** Or the settings themselves, by path, where the view is shared */
  paths?: RegExp;
}

const VIEW = 'controlPanel.tabs.';
const GROUP = 'cpanel.tabs.chart.style_dialog.';

/** The dialogs, in the order the list shows them */
export const STYLE_DIALOGS: readonly StyleDialog[] = [
  // Line widths are on the Chart tab itself (parentView chart.chart), with
  // other controls; the chart type's options dialog has them, and pies' and
  // donuts' labels
  { dialog: 'chartType', name: `${GROUP}group_chart_type`, title: 'cpanel.tabs.chart.chart_type_dialog.title',
    views: [], paths: /^type\.\w+\.(lineWidth|leaderLineWidth|(in|out)sideLabels\.\w+)$/ },
  { dialog: 'symbols', name: `${GROUP}group_symbols`, title: 'cpanel.tabs.chart.symbols_dialog.title',
    views: [`${VIEW}chart.symbols.dialog`] },
  { dialog: 'sketching', name: `${GROUP}group_sketching`, title: 'cpanel.tabs.chart.sketching_dialog.title',
    views: [`${VIEW}chart.sketching.dialog`] },
  { dialog: 'highlight', name: `${GROUP}group_highlight`, title: 'cpanel.tabs.colors.highlight_dialog.title',
    views: [`${VIEW}color.highlight.dialog`] },
  { dialog: 'colorPrefs', name: `${GROUP}group_color_prefs`, title: `${GROUP}color_prefs_title`,
    views: [`${VIEW}color.colorPalette`, `${VIEW}color.colorPrefs.dialog`] },
  { dialog: 'axes', name: `${GROUP}group_axes`, title: 'cpanel.tabs.chart.axes_dialog.title',
    views: [`${VIEW}chart.axes.dialog`] },
  { dialog: 'text', name: `${GROUP}group_text`, title: 'cpanel.tabs.chart.text_dialog.title',
    views: [`${VIEW}chart.text.dialog`] },
  { dialog: 'spacing', name: `${GROUP}group_spacing`, title: 'cpanel.tabs.chart.spacing_dialog.title',
    views: [`${VIEW}chart.spacing.dialog`] },
  { dialog: 'controlPanel', name: `${GROUP}group_control_panel`,
    title: 'cpanel.tabs.controls.control_panel_dialog.title', views: [`${VIEW}controls.dialog.tabLabels`] },
  { dialog: 'popup', name: `${GROUP}group_popups`, title: `${GROUP}popup_title`,
    views: [`${VIEW}chart.dialog.popups`, `${VIEW}chart.popups`] },
  { dialog: 'caption', name: `${GROUP}group_captions`, title: 'cpanel.tabs.chart.caption_dialog.title',
    views: [`${VIEW}description.caption.dialog`] },
];

/**
 * A setting in the list: its path, its value, and where that comes from
 * (the style; the reader's change to it; their saved preference)
 */
export interface StyleSummarySetting {
  path: string;
  value: ConfigSetting;
  from: 'style' | 'change' | 'preference';
}

/** A group of the list: an options dialog's settings, or a part of the settings with no dialog */
export interface StyleGroup {
  /** The dialog that holds them, if any (STYLE_DIALOGS) */
  dialog?: StyleDialog;
  /** Without a dialog: the part of the settings, its first segment ("crosshair") */
  part?: string;
  /** Its settings, in the order given */
  settings: StyleSummarySetting[];
}

/** The parts of a setting's metadata the list uses */
export interface SettingListMeta extends SettingDisplayMeta {
  label?: string;
  parentView?: string;
}

/** The dialog that holds the setting at `path`, from its metadata, if the Chart Style dialog can open it */
export function dialogFor(path: string, meta: SettingListMeta | undefined): StyleDialog | undefined {
  const view = meta?.parentView ?? '';
  return STYLE_DIALOGS.find(d => d.paths?.test(path))
    ?? (view ? STYLE_DIALOGS.find(d => d.views.some(v => view === v || view.startsWith(`${v}.`))) : undefined);
}

/**
 * Group `settings` by the dialog that holds each (dialogFor()), in
 * STYLE_DIALOGS' order, then the rest by their part of the settings, in
 * the order each part first comes. Within a group, the settings keep the
 * order given.
 */
export function groupStyleSettings(
  settings: readonly StyleSummarySetting[],
  metaOf: (path: string) => SettingListMeta | undefined,
): StyleGroup[] {
  const byDialog = new Map<StyleDialog, StyleSummarySetting[]>();
  const byPart = new Map<string, StyleSummarySetting[]>();
  for (const setting of settings) {
    const dialog = dialogFor(setting.path, metaOf(setting.path));
    if (dialog) {
      byDialog.set(dialog, [...byDialog.get(dialog) ?? [], setting]);
    } else {
      const part = setting.path.split('.')[0];
      byPart.set(part, [...byPart.get(part) ?? [], setting]);
    }
  }
  return [
    ...STYLE_DIALOGS.filter(d => byDialog.has(d)).map(dialog => ({ dialog, settings: byDialog.get(dialog)! })),
    ...[...byPart].map(([part, list]) => ({ part, settings: list })),
  ];
}

/**
 * Which axis a setting belongs to, for nesting the list under the
 * horizontal and vertical axis: 'horiz', 'vert', or undefined
 */
export function axisOf(path: string): 'horiz' | 'vert' | undefined {
  const match = /^axis\.(horiz|vert)\./.exec(path);
  return match ? match[1] as 'horiz' | 'vert' : undefined;
}

/**
 * A setting's metadata (config_metadata.ts), by path; a chart type's
 * setting may come from a template group (type.pastry for type.pie, …)
 */
export function settingMeta(
  metadata: Record<string, { settings?: Record<string, unknown> } | undefined>, path: string,
): SettingListMeta | undefined {
  const segs = path.split('.');
  const name = segs.at(-1)!;
  const direct = metadata[segs.slice(0, -1).join('.')]?.settings?.[name];
  if (direct || segs[0] !== 'type') return direct as SettingListMeta | undefined;
  const rest = segs.slice(2, -1).join('.');
  for (const [group, meta] of Object.entries(metadata)) {
    const gs = group.split('.');
    if (gs[0] === 'type' && gs.slice(2).join('.') === rest && meta?.settings?.[name]) {
      return meta.settings[name] as SettingListMeta;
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
 * A setting's value as its control shows it: a radio button's label
 * (lowercased: the buttons' labels are capitalized, but a value in a list
 * isn't), a dropdown option's label (as it is: a font's name keeps its
 * capital), a slider's value with its unit, a checkbox's `on` or `off`
 * (localized by the caller), or the value itself. `choice` gives a label in
 * the controls language, from its English; that keeps its own capitals, since
 * a German noun has one anywhere.
 */
export function formatSettingValue(
  meta: SettingDisplayMeta | undefined, value: ConfigSetting, on: string, off: string,
  choice: (label: string) => string = label => label,
): string {
  const opts = meta?.controlOptions;
  switch (meta?.control) {
    case 'checkbox':
      return value ? on : off;
    case 'radio': {
      const label = opts?.buttons?.[String(value)]?.label;
      if (!label) return String(value);
      const local = choice(label);
      return local === label ? label.charAt(0).toLowerCase() + label.slice(1) : local;
    }
    case 'dropdown': {
      const options = opts?.options ?? [];
      const values = opts?.values ?? options;
      const i = values.findIndex(v => String(v) === String(value));
      return i >= 0 && options[i] !== undefined ? choice(options[i]) : String(value);
    }
    case 'slider':
      return `${value}${opts?.unit ?? ''}`;
    default:
      return typeof value === 'boolean' ? (value ? on : off) : String(value);
  }
}
