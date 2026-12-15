// THE MINIMAL STYLE: the settings it sets, from its own (lib/state/
// minimal_mode.ts). When Minimal is the chart style, these are the config's
// basis layer; choosing the style is tested in parastate.test.ts ("the
// chart style"). (Applying it over the config and putting values back, and
// handing the font to and from Dyslexia mode, went with step 4 of the chart
// style plan.)
import { describe, it, expect } from 'vitest';
import { minimalTargets } from '../../../../lib/state/minimal_mode';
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
  set(config, 'chart.fontSize', 20);
  return config;
}

// Minimal's values set over `config`, as its basis layer sets them under
// the author's settings
function applyMinimal(config: ConfigGroup) {
  for (const [path, value] of minimalTargets(config)) set(config, path, value);
}

const TARGETS = minimalTargets(structuredClone(defaultConfig) as unknown as ConfigGroup).map(([path]) => path);

describe('the Minimal style', () => {
  it('sets thin lines, small filled symbols, no axis lines or gridlines, its font, size and padding', () => {
    const config = userConfig();
    applyMinimal(config);
    expect(get(config, 'type.line.lineWidth')).toBe(2);
    expect(get(config, 'chart.symbolRadius')).toBe(3);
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
    expect(get(config, 'chart.fontSize')).toBe(14);
    // A light weight, as the CSS string chart.fontWeight holds
    expect(get(config, 'chart.fontWeight')).toBe('300');
    expect(get(config, 'chart.padding')).toBe('16 40');
  });

  it('uses the muted palette, and its dark set as dark mode\'s palette', () => {
    const config = userConfig();
    set(config, 'color.colorPalette', 'diva');
    applyMinimal(config);
    expect(get(config, 'color.colorPalette')).toBe('om');
    expect(get(config, 'color.darkPalette')).toBe('aum');
  });

  it('leaves the palette alone with its muted colors turned off', () => {
    const config = userConfig();
    set(config, 'color.colorPalette', 'warm');
    set(config, 'ui.minimal.isMutedPalette', false);
    applyMinimal(config);
    expect(get(config, 'color.colorPalette')).toBe('warm');
    expect(get(config, 'color.darkPalette')).toBe('');
  });

  it('keeps the tick marks', () => {
    const config = userConfig();
    applyMinimal(config);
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
    applyMinimal(config);
    expect(get(config, 'type.line.lineWidth')).toBe(1.5);
    expect(get(config, 'chart.symbolRadius')).toBe(4);
    expect(get(config, 'grid.vertStrokeWidth')).toBe('1');
    expect(get(config, 'chart.fontFamily')).toBe('Georgia');
  });
});
