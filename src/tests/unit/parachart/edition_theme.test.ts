// EDITION THEME (lib/parachart/edition_theme.ts): Fizz-branded (the free
// edition), the deeper Fizz purple and the Fizz logo, which authors can't
// change, though readers can change the colors; otherwise (licensed, demo)
// the softer blue and the circle-i, fully customizable. Decided by Doug,
// 2026-12-17.
import { describe, it, expect } from 'vitest';
import {
  themeColorValue, toggleIconValue, FIZZ_BRANDED_THEME, type ThemeColorInput,
} from '../../../../lib/parachart/edition_theme';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import { readAuthorSettings } from '../../../../lib/state/config_cascade';
import { readCssSettings, cssPropertyName } from '../../../../lib/state/css_settings';
import { isPerChartSetting } from '../../../../lib/state/preference_manager';

const licensedDefault = defaultConfig.controlPanel.themeColor;
const input = (over: Partial<ThemeColorInput>): ThemeColorInput => ({
  key: 'themeColor', isFizzBranded: false, value: licensedDefault,
  defaultValue: licensedDefault, isReaders: false, pageProperty: 'theme-color', ...over,
});

describe('the editions\' theme colors', () => {
  it('has the softer blue set as the settings\' defaults (licensed, demo)', () => {
    expect(defaultConfig.controlPanel.themeColor).toBe('#295ca3');
    expect(defaultConfig.controlPanel.themeColorLight).toBe('#d3e2f7');
    expect(defaultConfig.controlPanel.themeContrastColor).toBe('#f7f9fd');
    expect(defaultConfig.chart.isFizzBranded).toBe(false);
  });

  it('is the free edition\'s purple when Fizz-branded, whatever the author set', () => {
    expect(themeColorValue(input({ isFizzBranded: true }))).toBe(FIZZ_BRANDED_THEME.themeColor);
    expect(themeColorValue(input({ isFizzBranded: true, value: '#ff0000' }))).toBe('#6f358d');
  });

  it('is the reader\'s own color when Fizz-branded, if they chose one', () => {
    expect(themeColorValue(input({ isFizzBranded: true, value: '#00ff00', isReaders: true }))).toBe('#00ff00');
  });

  it('defers to the page, then the default, when not branded and at the default', () => {
    expect(themeColorValue(input({}))).toBe(`var(--paracharts-theme-color, ${licensedDefault})`);
  });

  it('is the chosen color when not branded', () => {
    expect(themeColorValue(input({ value: '#123456' }))).toBe('#123456');
  });
});

describe('the toggle\'s icon by edition', () => {
  it('is the Fizz logo when Fizz-branded, which the page can\'t change', () => {
    expect(toggleIconValue(true, 'logo.svg', 'info.svg')).toBe('url(logo.svg)');
  });

  it('is the page\'s icon, else the circle-i, when not branded', () => {
    expect(toggleIconValue(false, 'logo.svg', 'info.svg')).toBe('var(--control-panel-icon, url(info.svg))');
  });
});

describe('authors can\'t set the branding', () => {
  it('drops chart.isFizzBranded from a manifest\'s settings', () => {
    const { style, chart } = readAuthorSettings({ settings: { 'chart.isFizzBranded': true } }, isPerChartSetting);
    expect(style?.settings?.['chart.isFizzBranded']).toBeUndefined();
    expect(chart['chart.isFizzBranded']).toBeUndefined();
  });

  it('ignores it in CSS, with a warning', () => {
    const name = cssPropertyName('chart.isFizzBranded');
    const read = readCssSettings(p => p === name ? 'false' : '');
    expect(read.settings['chart.isFizzBranded']).toBeUndefined();
    expect(read.problems).toEqual([{ property: name, value: 'false', reason: 'forbidden' }]);
  });
});
