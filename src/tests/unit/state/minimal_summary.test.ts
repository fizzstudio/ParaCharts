// MINIMAL OPTIONS' SUMMARY (lib/state/minimal_summary.ts), and writing a
// change back to Minimal mode's own setting (minimalWriteBack(),
// lib/state/minimal_mode.ts)
import { describe, it, expect } from 'vitest';
import {
  MINIMAL_GROUPS, groupHighlights, formatSettingValue, settingMeta,
} from '../../../../lib/state/minimal_summary';
import { MINIMAL_LINKS, minimalTargets, minimalWriteBack } from '../../../../lib/state/minimal_mode';
import { configMetadata } from '../../../../lib/config/config_metadata';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ConfigGroup } from '../../../../lib/config/config_types';

const METADATA = configMetadata as unknown as Record<string, { settings?: Record<string, unknown> }>;
const minimalSettings = METADATA['ui.minimal']!.settings!;

describe('MINIMAL_GROUPS', () => {
  it('shows every setting Minimal mode sets, in one line', () => {
    // The muted palette on, so the palettes are among them
    const config = structuredClone(defaultConfig) as unknown as ConfigGroup;
    const targets = minimalTargets(config).map(([path]) => path);
    const shown = MINIMAL_GROUPS.flatMap(g => g.items.flatMap(item => [...item.paths]));
    expect([...shown].sort()).toEqual([...new Set(targets)].sort());
    expect(new Set(shown).size).toBe(shown.length);
  });

  it('labels every line from a control in its dialog', () => {
    for (const group of MINIMAL_GROUPS) {
      for (const item of group.items) {
        const label = item.label ?? settingMeta(METADATA, item.paths[0])?.label;
        expect(label, item.paths[0]).toBeTruthy();
      }
    }
  });
});

describe('groupHighlights', () => {
  it('gives the settings a group\'s controls show, shared ones included', () => {
    const axes = MINIMAL_GROUPS.find(g => g.dialog === 'axes')!;
    expect(groupHighlights(axes)).toContain('axis.vert.line.isDrawAxisLine');
    const popups = MINIMAL_GROUPS.find(g => g.dialog === 'popup')!;
    expect(groupHighlights(popups)).toContain('popup.downPadding');
  });

  it('gives both palettes for Color Preference Options', () => {
    const colors = MINIMAL_GROUPS.find(g => g.dialog === 'colorPrefs')!;
    expect(groupHighlights(colors)).toEqual(['color.colorPalette', 'color.darkPalette']);
  });
});

describe('formatSettingValue', () => {
  it('shows a checkbox as on or off', () => {
    expect(formatSettingValue({ control: 'checkbox' }, true, 'on', 'off')).toBe('on');
    expect(formatSettingValue({ control: 'checkbox' }, false, 'on', 'off')).toBe('off');
  });

  it('shows a radio button\'s label', () => {
    const meta = { control: 'radio', controlOptions: { buttons: { halo: { label: 'Halo' } } } };
    expect(formatSettingValue(meta, 'halo', 'on', 'off')).toBe('Halo');
  });

  it('shows a dropdown option\'s label for its value', () => {
    const meta = { control: 'dropdown', controlOptions: { options: ['light (300)', 'regular (400)'], values: ['300', '400'] } };
    expect(formatSettingValue(meta, 300, 'on', 'off')).toBe('light (300)');
  });

  it('shows a slider\'s value with its unit', () => {
    expect(formatSettingValue({ control: 'slider', controlOptions: { unit: 'px' } }, 14, 'on', 'off')).toBe('14px');
    expect(formatSettingValue({ control: 'slider' }, 0.75, 'on', 'off')).toBe('0.75');
  });
});

describe('minimalWriteBack', () => {
  it('saves a change to a setting the mode sets to the mode\'s own setting', () => {
    expect(minimalWriteBack('chart.symbolRadius', 5)).toEqual(['ui.minimal.symbolRadius', 5]);
    expect(minimalWriteBack('axis.vert.ticks.length', 2)).toEqual(['ui.minimal.tickLength', 2]);
  });

  it('converts the text weight back to the mode\'s number', () => {
    expect(minimalWriteBack('chart.fontWeight', '500')).toEqual(['ui.minimal.fontWeight', 500]);
  });

  it('has nothing for a setting the mode doesn\'t set from one of its own', () => {
    expect(minimalWriteBack('color.colorPalette', 'om')).toBeUndefined();
    expect(minimalWriteBack('chart.width', 500)).toBeUndefined();
  });

  it('links each of its settings to one of the mode\'s own that exists', () => {
    for (const { own } of MINIMAL_LINKS) {
      expect(minimalSettings[own], own).toBeDefined();
    }
  });
});
