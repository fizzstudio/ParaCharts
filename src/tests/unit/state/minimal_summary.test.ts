// MINIMAL OPTIONS' SUMMARY (lib/state/minimal_summary.ts), and writing a
// change back to Minimal mode's own setting (minimalWriteBack(),
// lib/state/minimal_mode.ts)
import { describe, it, expect } from 'vitest';
import {
  MINIMAL_GROUPS, minimalHighlights, formatSettingValue,
} from '../../../../lib/state/minimal_summary';
import { MINIMAL_LINKS, minimalWriteBack } from '../../../../lib/state/minimal_mode';
import { configMetadata } from '../../../../lib/config/config_metadata';

const minimalSettings = (configMetadata['ui.minimal'] as unknown as { settings: Record<string, unknown> }).settings;

describe('MINIMAL_GROUPS', () => {
  it('lists every one of Minimal mode\'s own settings that has a control, once', () => {
    const listed = MINIMAL_GROUPS.flatMap(g => g.own);
    const withControls = Object.entries(minimalSettings)
      .filter(([, meta]) => (meta as { control?: string }).control)
      .map(([key]) => key);
    expect([...listed].sort()).toEqual([...withControls].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
});

describe('minimalHighlights', () => {
  it('gives the settings each of the mode\'s own sets, shared ones included', () => {
    expect(minimalHighlights(['isDrawAxisLines']))
      .toEqual(['axis.horiz.line.isDrawAxisLine', 'axis.vert.line.isDrawAxisLine']);
    expect(minimalHighlights(['popupPadding'])).toHaveLength(4);
  });

  it('gives both palettes for the muted palette', () => {
    expect(minimalHighlights(['isMutedPalette'])).toEqual(['color.colorPalette', 'color.darkPalette']);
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
