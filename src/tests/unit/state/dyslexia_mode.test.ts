// Dyslexia mode: the settings it sets and their values, from its own
// settings, and where a change to one is written back
// (lib/state/dyslexia_mode.ts). ParaState puts the values over the chart
// style's while the mode is on (parastate.test.ts, "Dyslexia mode").
import { describe, it, expect } from 'vitest';
import {
  dyslexiaValues, dyslexiaWriteBack, dyslexiaTargets, DYSLEXIA_PATHS,
} from '../../../../lib/state/dyslexia_mode';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ConfigGroup, ConfigSetting } from '../../../../lib/config/config_types';

const set = (config: ConfigGroup, path: string, value: ConfigSetting) =>
  SettingsManager.set(path, value, config);
const fresh = () => structuredClone(defaultConfig) as unknown as ConfigGroup;

describe('Dyslexia mode', () => {
  it('sets its typography on the caption and the chart, and shows the crosshair', () => {
    const values = new Map(dyslexiaValues(fresh()));
    const dyslexia = defaultConfig.ui.dyslexia;
    expect(values.get('chart.fontSize')).toBe(dyslexia.fontSize);
    expect(values.get('controlPanel.caption.fontSize')).toBe(dyslexia.fontSize);
    expect(values.get('chart.letterSpacing')).toBe(dyslexia.letterSpacing);
    expect(values.get('controlPanel.caption.lineHeight')).toBe(dyslexia.lineHeight);
    expect(values.get('crosshair.isShown')).toBe(true);
  });

  it('follows what it applies to', () => {
    const config = fresh();
    set(config, 'ui.dyslexia.applyTo', 'captions');
    const paths = dyslexiaValues(config).map(([path]) => path);
    expect(paths).toContain('controlPanel.caption.fontSize');
    expect(paths).not.toContain('chart.fontSize');
    set(config, 'ui.dyslexia.applyTo', 'chart');
    const chart = dyslexiaValues(config).map(([path]) => path);
    expect(chart).toContain('chart.fontSize');
    expect(chart).not.toContain('controlPanel.caption.fontSize');
  });

  it('takes its values from its own settings', () => {
    const config = fresh();
    set(config, 'ui.dyslexia.fontFamily', 'Verdana');
    set(config, 'ui.dyslexia.wordSpacing', 0.3);
    const values = new Map(dyslexiaValues(config));
    expect(values.get('chart.fontFamily')).toBe('Verdana');
    expect(values.get('controlPanel.caption.wordSpacing')).toBe(0.3);
  });

  it('leaves the crosshair alone when its Show crosshair is off', () => {
    const config = fresh();
    set(config, 'ui.dyslexia.isCrosshairShown', false);
    expect(dyslexiaValues(config).map(([path]) => path)).not.toContain('crosshair.isShown');
  });

  it('speaks on hover, unless its Speak on hover is off', () => {
    expect(new Map(dyslexiaValues(fresh())).get('ui.voicing.isHoverSpoken')).toBe(true);
    const config = fresh();
    set(config, 'ui.dyslexia.isHoverSpoken', false);
    expect(dyslexiaValues(config).map(([path]) => path)).not.toContain('ui.voicing.isHoverSpoken');
    // Turned off in the Audio tab while the mode is on: the mode's own setting
    expect(dyslexiaWriteBack('ui.voicing.isHoverSpoken', false)).toEqual(['ui.dyslexia.isHoverSpoken', false]);
  });

  it('can set only the settings it lists', () => {
    for (const [path] of dyslexiaValues(fresh())) expect(DYSLEXIA_PATHS.has(path), path).toBe(true);
    for (const [target] of dyslexiaTargets('both')) expect(DYSLEXIA_PATHS.has(target), target).toBe(true);
  });

  it('writes a change to its typography or the crosshair back to its own setting', () => {
    expect(dyslexiaWriteBack('chart.fontSize', 22)).toEqual(['ui.dyslexia.fontSize', 22]);
    expect(dyslexiaWriteBack('controlPanel.caption.lineHeight', 2)).toEqual(['ui.dyslexia.lineHeight', 2]);
    expect(dyslexiaWriteBack('crosshair.isShown', false)).toEqual(['ui.dyslexia.isCrosshairShown', false]);
    // The crosshair's target and width are the reader's own
    expect(dyslexiaWriteBack('crosshair.width', 4)).toBeUndefined();
    expect(dyslexiaWriteBack('chart.symbolRadius', 4)).toBeUndefined();
  });
});
