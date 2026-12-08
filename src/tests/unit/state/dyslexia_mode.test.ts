// Dyslexia mode: applying its typography, and putting the user's own values
// back when it turns off (lib/state/dyslexia_mode.ts).
import { describe, it, expect } from 'vitest';
import {
  applyDyslexiaMode, dyslexiaTargets, restoreModeValue, type ModeSavedValue,
} from '../../../../lib/state/dyslexia_mode';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ConfigGroup, ConfigSetting } from '../../../../lib/config/config_types';

const get = (config: ConfigGroup, path: string) => SettingsManager.get(path, config);
const set = (config: ConfigGroup, path: string, value: ConfigSetting) =>
  SettingsManager.set(path, value, config);

/** A fresh config with the user's own (non-default) typography */
function userConfig(): ConfigGroup {
  const config = structuredClone(defaultConfig) as unknown as ConfigGroup;
  set(config, 'controlPanel.caption.fontFamily', 'Georgia');
  set(config, 'controlPanel.caption.fontSize', 1.3);
  set(config, 'controlPanel.caption.letterSpacing', 0.05);
  set(config, 'controlPanel.caption.wordSpacing', 0.2);
  set(config, 'controlPanel.caption.lineHeight', 1.2);
  set(config, 'chart.fontFamily', 'Verdana');
  set(config, 'chart.fontScale', 1.25);
  return config;
}

const TARGETS = dyslexiaTargets('both').map(([target]) => target);

describe('Dyslexia mode', () => {
  it('applies the dyslexia typography to the caption and the chart', () => {
    const config = userConfig();
    applyDyslexiaMode(config, new Map(), true, 'both');
    for (const [target, source] of dyslexiaTargets('both')) {
      expect(get(config, target)).toBe(get(config, source));
    }
  });

  it('restores every value the user had when it turns off', () => {
    const config = userConfig();
    const before = TARGETS.map(path => get(config, path));
    const saved = new Map<string, ModeSavedValue>();
    applyDyslexiaMode(config, saved, true, 'both');
    applyDyslexiaMode(config, saved, false, 'both');
    expect(TARGETS.map(path => get(config, path))).toEqual(before);
    expect(saved.size).toBe(0);
  });

  it('applies to the caption only, leaving the chart alone', () => {
    const config = userConfig();
    applyDyslexiaMode(config, new Map(), true, 'captions');
    expect(get(config, 'controlPanel.caption.fontFamily')).toBe(get(config, 'ui.dyslexia.fontFamily'));
    expect(get(config, 'chart.fontFamily')).toBe('Verdana');
    expect(get(config, 'chart.fontScale')).toBe(1.25);
  });

  it('applies only the font family and size (as the font scale) to the chart', () => {
    const config = userConfig();
    applyDyslexiaMode(config, new Map(), true, 'chart');
    expect(get(config, 'chart.fontFamily')).toBe(get(config, 'ui.dyslexia.fontFamily'));
    expect(get(config, 'chart.fontScale')).toBe(get(config, 'ui.dyslexia.fontSize'));
    expect(get(config, 'controlPanel.caption.fontFamily')).toBe('Georgia');
  });

  it('re-applying after a dialog change still restores the original values, not the first dyslexia ones', () => {
    const config = userConfig();
    const before = TARGETS.map(path => get(config, path));
    const saved = new Map<string, ModeSavedValue>();
    applyDyslexiaMode(config, saved, true, 'both');
    set(config, 'ui.dyslexia.fontSize', 1.6);
    applyDyslexiaMode(config, saved, true, 'both');
    expect(get(config, 'controlPanel.caption.fontSize')).toBe(1.6);
    applyDyslexiaMode(config, saved, false, 'both');
    expect(TARGETS.map(path => get(config, path))).toEqual(before);
  });

  it('switching from both to captions puts the chart back', () => {
    const config = userConfig();
    const saved = new Map<string, ModeSavedValue>();
    applyDyslexiaMode(config, saved, true, 'both');
    applyDyslexiaMode(config, saved, true, 'captions');
    expect(get(config, 'chart.fontFamily')).toBe('Verdana');
    expect(get(config, 'chart.fontScale')).toBe(1.25);
  });

  it('keeps a change the user made while it was on', () => {
    const config = userConfig();
    const saved = new Map<string, ModeSavedValue>();
    applyDyslexiaMode(config, saved, true, 'both');
    set(config, 'controlPanel.caption.fontSize', 1.8);
    applyDyslexiaMode(config, saved, false, 'both');
    expect(get(config, 'controlPanel.caption.fontSize')).toBe(1.8);
    // The others come back as they were
    expect(get(config, 'controlPanel.caption.fontFamily')).toBe('Georgia');
  });

  // Low-vision mode's chart.fontScale, as ParaView keeps it
  function lowVisionOn(config: ConfigGroup, lowVision: Map<string, ModeSavedValue>, scale: number) {
    lowVision.set('chart.fontScale', { previous: get(config, 'chart.fontScale'), applied: scale });
    set(config, 'chart.fontScale', scale);
  }
  function lowVisionOff(config: ConfigGroup, lowVision: Map<string, ModeSavedValue>, dyslexia: Map<string, ModeSavedValue>) {
    restoreModeValue(config, 'chart.fontScale', lowVision.get('chart.fontScale')!, dyslexia);
    lowVision.delete('chart.fontScale');
  }

  it('with low-vision mode too, the user\'s font scale comes back whichever mode ends first', () => {
    for (const lowVisionFirst of [true, false]) {
      const config = userConfig();
      const dyslexia = new Map<string, ModeSavedValue>();
      const lowVision = new Map<string, ModeSavedValue>();
      lowVisionOn(config, lowVision, 2);
      applyDyslexiaMode(config, dyslexia, true, 'chart', lowVision);
      if (lowVisionFirst) {
        lowVisionOff(config, lowVision, dyslexia);
        applyDyslexiaMode(config, dyslexia, false, 'chart', lowVision);
      } else {
        applyDyslexiaMode(config, dyslexia, false, 'chart', lowVision);
        // Dyslexia handed its value over: the chart is at low vision's scale
        expect(get(config, 'chart.fontScale')).toBe(2);
        lowVisionOff(config, lowVision, dyslexia);
      }
      expect(get(config, 'chart.fontScale')).toBe(1.25);
    }
  });
});
