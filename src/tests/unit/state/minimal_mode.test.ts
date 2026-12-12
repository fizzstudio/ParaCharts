// MINIMAL MODE: applying its settings, putting the user's own values back
// when it turns off, and handing the chart's font and size to and from
// Dyslexia mode (lib/state/minimal_mode.ts).
import { describe, it, expect } from 'vitest';
import { applyMinimalMode, minimalTargets } from '../../../../lib/state/minimal_mode';
import { applyDyslexiaMode, type ModeSavedValue } from '../../../../lib/state/dyslexia_mode';
import { symbolScaleForRadius } from '../../../../lib/view/symbol_style';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ConfigGroup, ConfigSetting } from '../../../../lib/config/config_types';

const get = (config: ConfigGroup, path: string) => SettingsManager.get(path, config);
const set = (config: ConfigGroup, path: string, value: ConfigSetting) =>
  SettingsManager.set(path, value, config);

/** A fresh config with some of the user's own values */
function userConfig(): ConfigGroup {
  const config = structuredClone(defaultConfig) as unknown as ConfigGroup;
  set(config, 'type.line.lineWidth', 6);
  set(config, 'chart.fontFamily', 'Verdana');
  set(config, 'chart.fontScale', 1.25);
  return config;
}

const TARGETS = minimalTargets(structuredClone(defaultConfig) as unknown as ConfigGroup).map(([path]) => path);

describe('Minimal mode', () => {
  it('sets thin lines, small filled symbols, no axis lines or gridlines, its font, size and padding', () => {
    const config = userConfig();
    applyMinimalMode(config, new Map(), true);
    expect(get(config, 'type.line.lineWidth')).toBe(2);
    expect(get(config, 'chart.symbolScale')).toBeCloseTo(symbolScaleForRadius(3));
    expect(get(config, 'chart.symbolFill')).toBe('solid');
    expect(get(config, 'chart.symbolStrokeWidth')).toBe(1);
    expect(get(config, 'type.line.leaderLineWidth')).toBe(1);
    expect(get(config, 'axis.horiz.line.isDrawAxisLine')).toBe(false);
    expect(get(config, 'axis.vert.line.isDrawAxisLine')).toBe(false);
    expect(get(config, 'axis.horiz.ticks.offsetGap')).toBe(6);
    expect(get(config, 'axis.vert.ticks.offsetGap')).toBe(6);
    expect(get(config, 'axis.horiz.ticks.length')).toBe(4);
    expect(get(config, 'axis.vert.ticks.length')).toBe(4);
    // Horizontal gridlines only, shown on hover
    expect(get(config, 'grid.horizStrokeWidth')).toBe('0 2');
    expect(get(config, 'grid.vertStrokeWidth')).toBe('0');
    expect(get(config, 'chart.title.margin')).toBe(40);
    expect(get(config, 'axis.horiz.title.gap')).toBe(20);
    expect(get(config, 'axis.vert.title.gap')).toBe(20);
    // The visited point marked with a halo, at the lowest opacity that
    // keeps every Om color's halo at 3:1 (halo_contrast.test.ts)
    expect(get(config, 'highlight.visitedStyle')).toBe('halo');
    expect(get(config, 'highlight.haloOpacity')).toBe(0.85);
    // The other series dimmed while one is visited (off outside the mode)
    expect(get(config, 'chart.isDimOtherSeriesOnVisit')).toBe(true);
    // No browser focus ring around the chart (off outside the mode)
    expect(get(config, 'ui.isHideSystemFocusRing')).toBe(true);
    // Popups as small text close to the point, on a faint backing
    expect(get(config, 'chart.isShowPopups')).toBe(true);
    expect(get(config, 'popup.activation')).toBe('onHover');
    expect(get(config, 'popup.shape')).toBe('text');
    expect(get(config, 'popup.backgroundColor')).toBe('background');
    expect(get(config, 'popup.fontSize')).toBe('0.8em');
    expect(get(config, 'popup.opacity')).toBe(0.75);
    expect(get(config, 'popup.margin')).toBe(12);
    for (const side of ['left', 'right', 'up', 'down']) {
      expect(get(config, `popup.${side}Padding`)).toBe(3);
    }
    expect(get(config, 'description.captionFormat')).toBe('concise');
    expect(get(config, 'controlPanel.isExplorationBarVisible')).toBe(false);
    expect(get(config, 'controlPanel.isPlainTabs')).toBe(true);
    expect(get(config, 'chart.fontFamily')).toBe('Inter');
    expect(get(config, 'chart.fontScale')).toBe(0.9);
    // A light weight, as the CSS string chart.fontWeight holds
    expect(get(config, 'chart.fontWeight')).toBe('300');
    expect(get(config, 'chart.padding')).toBe('16 40');
  });

  it('uses the muted palette, and its dark set as dark mode\'s palette', () => {
    const config = userConfig();
    set(config, 'color.colorPalette', 'diva');
    const saved = new Map<string, ModeSavedValue>();
    applyMinimalMode(config, saved, true);
    expect(get(config, 'color.colorPalette')).toBe('om');
    expect(get(config, 'color.darkPalette')).toBe('aum');
    // Off: the user's own palettes back (no dark palette: same as light)
    applyMinimalMode(config, saved, false);
    expect(get(config, 'color.colorPalette')).toBe('diva');
    expect(get(config, 'color.darkPalette')).toBe('');
  });

  it('leaves the palette alone with its muted colors turned off', () => {
    const config = userConfig();
    set(config, 'color.colorPalette', 'warm');
    set(config, 'ui.minimal.isMutedPalette', false);
    applyMinimalMode(config, new Map(), true);
    expect(get(config, 'color.colorPalette')).toBe('warm');
    expect(get(config, 'color.darkPalette')).toBe('');
  });

  it('keeps the tick marks', () => {
    const config = userConfig();
    applyMinimalMode(config, new Map(), true);
    expect(get(config, 'axis.horiz.ticks.isDrawTicks')).toBe(true);
    expect(get(config, 'axis.vert.ticks.isDrawTicks')).toBe(true);
    expect(TARGETS).not.toContain('axis.horiz.ticks.isDrawTicks');
    expect(TARGETS).not.toContain('axis.vert.ticks.isDrawTicks');
  });

  it('takes every value from its own settings', () => {
    const config = userConfig();
    set(config, 'ui.minimal.lineWidth', 1.5);
    set(config, 'ui.minimal.symbolRadius', 4);
    set(config, 'ui.minimal.vertGridlineWidth', '1');
    set(config, 'ui.minimal.fontFamily', 'Georgia');
    applyMinimalMode(config, new Map(), true);
    expect(get(config, 'type.line.lineWidth')).toBe(1.5);
    expect(get(config, 'chart.symbolScale')).toBeCloseTo(symbolScaleForRadius(4));
    expect(get(config, 'grid.vertStrokeWidth')).toBe('1');
    expect(get(config, 'chart.fontFamily')).toBe('Georgia');
  });

  it('puts every value back when turned off', () => {
    const config = userConfig();
    const before = structuredClone(config);
    const saved = new Map<string, ModeSavedValue>();
    applyMinimalMode(config, saved, true);
    applyMinimalMode(config, saved, false);
    expect(config).toEqual(before);
    expect(saved.size).toBe(0);
  });

  it('keeps a change the user made while it was on', () => {
    const config = userConfig();
    const saved = new Map<string, ModeSavedValue>();
    applyMinimalMode(config, saved, true);
    set(config, 'type.line.lineWidth', 3);
    applyMinimalMode(config, saved, false);
    expect(get(config, 'type.line.lineWidth')).toBe(3);
    expect(get(config, 'chart.fontFamily')).toBe('Verdana');
  });

  it('re-applies from the user\'s own values when its settings change', () => {
    const config = userConfig();
    const saved = new Map<string, ModeSavedValue>();
    applyMinimalMode(config, saved, true);
    set(config, 'ui.minimal.fontScale', 0.8);
    applyMinimalMode(config, saved, true);
    expect(get(config, 'chart.fontScale')).toBe(0.8);
    applyMinimalMode(config, saved, false);
    expect(get(config, 'chart.fontScale')).toBe(1.25);
  });

  describe('with Dyslexia mode: the last turned on wins the font and size', () => {
    function both() {
      const config = userConfig();
      set(config, 'ui.dyslexia.applyTo', 'chart');
      return { config, minimal: new Map<string, ModeSavedValue>(), dyslexia: new Map<string, ModeSavedValue>() };
    }
    const dyslexiaFont = defaultConfig.ui.dyslexia.fontFamily;
    const dyslexiaSize = defaultConfig.ui.dyslexia.fontSize;

    it('Dyslexia on, then Minimal: Minimal\'s; Minimal off: Dyslexia\'s; Dyslexia off: the user\'s', () => {
      const { config, minimal, dyslexia } = both();
      applyDyslexiaMode(config, dyslexia, true, 'chart', minimal);
      applyMinimalMode(config, minimal, true, dyslexia);
      expect(get(config, 'chart.fontFamily')).toBe('Inter');
      expect(get(config, 'chart.fontScale')).toBe(0.9);
      applyMinimalMode(config, minimal, false, dyslexia);
      expect(get(config, 'chart.fontFamily')).toBe(dyslexiaFont);
      expect(get(config, 'chart.fontScale')).toBe(dyslexiaSize);
      applyDyslexiaMode(config, dyslexia, false, 'chart', minimal);
      expect(get(config, 'chart.fontFamily')).toBe('Verdana');
      expect(get(config, 'chart.fontScale')).toBe(1.25);
    });

    it('Dyslexia on, then Minimal; Dyslexia off first: Minimal\'s stays; Minimal off: the user\'s', () => {
      const { config, minimal, dyslexia } = both();
      applyDyslexiaMode(config, dyslexia, true, 'chart', minimal);
      applyMinimalMode(config, minimal, true, dyslexia);
      applyDyslexiaMode(config, dyslexia, false, 'chart', minimal);
      expect(get(config, 'chart.fontFamily')).toBe('Inter');
      expect(get(config, 'chart.fontScale')).toBe(0.9);
      applyMinimalMode(config, minimal, false, dyslexia);
      expect(get(config, 'chart.fontFamily')).toBe('Verdana');
      expect(get(config, 'chart.fontScale')).toBe(1.25);
    });

    it('Minimal on, then Dyslexia: Dyslexia\'s; Dyslexia off: Minimal\'s; Minimal off: the user\'s', () => {
      const { config, minimal, dyslexia } = both();
      applyMinimalMode(config, minimal, true, dyslexia);
      applyDyslexiaMode(config, dyslexia, true, 'chart', minimal);
      expect(get(config, 'chart.fontFamily')).toBe(dyslexiaFont);
      applyDyslexiaMode(config, dyslexia, false, 'chart', minimal);
      expect(get(config, 'chart.fontFamily')).toBe('Inter');
      expect(get(config, 'chart.fontScale')).toBe(0.9);
      applyMinimalMode(config, minimal, false, dyslexia);
      expect(get(config, 'chart.fontFamily')).toBe('Verdana');
      expect(get(config, 'chart.fontScale')).toBe(1.25);
      // The rest of Minimal's values came back too
      expect(get(config, 'type.line.lineWidth')).toBe(6);
    });
  });
});
