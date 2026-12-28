// THE CHART STYLE DIALOG'S LIST (lib/state/style_summary.ts), and Minimal's
// links from its own settings (MINIMAL_LINKS, lib/state/minimal_mode.ts)
import { describe, it, expect } from 'vitest';
import {
  STYLE_DIALOGS, axisOf, dialogFor, formatSettingValue, groupStyleSettings, settingMeta,
} from '../../../../lib/state/style_summary';
import { MINIMAL_LINKS, MINIMAL_PATHS } from '../../../../lib/state/minimal_mode';
import { configMetadata } from '../../../../lib/config/config_metadata';

const METADATA = configMetadata as unknown as Record<string, { settings?: Record<string, unknown> }>;
const minimalSettings = METADATA['ui.minimal']!.settings!;
const metaOf = (path: string) => settingMeta(METADATA, path);
const setting = (path: string) => ({ path, value: 1, from: 'style' as const });

describe('dialogFor', () => {
  it('finds a dialog, with a label, for every setting Minimal sets, so each has an Open button', () => {
    for (const path of [...MINIMAL_PATHS, 'color.colorPalette', 'color.darkPalette']) {
      expect(dialogFor(path, metaOf(path)), path).toBeDefined();
      expect(metaOf(path)?.label, path).toBeTruthy();
    }
  });

  it('finds the dialog from the setting where its view is shared, else from its view', () => {
    expect(dialogFor('type.line.lineWidth', metaOf('type.line.lineWidth'))?.dialog).toBe('chartType');
    expect(dialogFor('chart.isShowPopups', metaOf('chart.isShowPopups'))?.dialog).toBe('popup');
    expect(dialogFor('axis.vert.ticks.length', metaOf('axis.vert.ticks.length'))?.dialog).toBe('axes');
    expect(dialogFor('chart.fontFamily', metaOf('chart.fontFamily'))?.dialog).toBe('text');
  });

  it('finds none for a setting whose dialog the Chart Style dialog can\'t open', () => {
    expect(dialogFor('crosshair.color', metaOf('crosshair.color'))).toBeUndefined();
    expect(dialogFor('chart.title.text', undefined)).toBeUndefined();
  });
});

describe('groupStyleSettings', () => {
  it('groups by dialog in the dialogs\' order, then the rest by their part of the settings', () => {
    const groups = groupStyleSettings([
      setting('crosshair.color'), setting('chart.fontFamily'), setting('chart.symbolRadius'),
      setting('chart.title.text'), setting('chart.fontSize'), setting('crosshair.width'),
    ], metaOf);
    expect(groups.map(g => g.dialog?.dialog ?? g.part)).toEqual(['symbols', 'text', 'crosshair', 'chart']);
    expect(groups[1].settings.map(s => s.path)).toEqual(['chart.fontFamily', 'chart.fontSize']);
    expect(groups[2].settings.map(s => s.path)).toEqual(['crosshair.color', 'crosshair.width']);
  });

  it('lists the dialogs once each', () => {
    expect(new Set(STYLE_DIALOGS.map(d => d.dialog)).size).toBe(STYLE_DIALOGS.length);
  });
});

describe('axisOf', () => {
  it('names an axis\'s settings\' axis, for nesting them under it', () => {
    expect(axisOf('axis.horiz.ticks.length')).toBe('horiz');
    expect(axisOf('axis.vert.title.gap')).toBe('vert');
    expect(axisOf('grid.horizStrokeWidth')).toBeUndefined();
  });
});

describe('formatSettingValue', () => {
  it('shows a checkbox as on or off', () => {
    expect(formatSettingValue({ control: 'checkbox' }, true, 'on', 'off')).toBe('on');
    expect(formatSettingValue({ control: 'checkbox' }, false, 'on', 'off')).toBe('off');
  });

  it('shows a radio button\'s label, not capitalized', () => {
    const meta = { control: 'radio', controlOptions: { buttons: { halo: { label: 'Halo' } } } };
    expect(formatSettingValue(meta, 'halo', 'on', 'off')).toBe('halo');
    // A translation keeps its capital, as a German noun has one
    expect(formatSettingValue(meta, 'halo', 'on', 'off', () => 'Lichthof')).toBe('Lichthof');
  });

  it('shows a dropdown option\'s label for its value', () => {
    const meta = { control: 'dropdown', controlOptions: { options: ['light (300)', 'regular (400)'], values: ['300', '400'] } };
    expect(formatSettingValue(meta, 300, 'on', 'off')).toBe('light (300)');
  });

  it('shows a slider\'s value with its unit', () => {
    expect(formatSettingValue({ control: 'slider', controlOptions: { unit: 'px' } }, 14, 'on', 'off')).toBe('14px');
    expect(formatSettingValue({ control: 'slider' }, 0.75, 'on', 'off')).toBe('0.75');
  });

  it('shows a setting with no control as its value, a boolean as on or off', () => {
    expect(formatSettingValue(undefined, 'Georgia', 'on', 'off')).toBe('Georgia');
    expect(formatSettingValue(undefined, false, 'on', 'off')).toBe('off');
  });
});

describe('MINIMAL_LINKS', () => {
  it('links each of its settings to one of the mode\'s own that exists', () => {
    for (const { own } of MINIMAL_LINKS) {
      expect(minimalSettings[own], own).toBeDefined();
    }
  });
});
