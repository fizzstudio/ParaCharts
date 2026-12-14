// CSS SETTINGS: chart settings from CSS custom properties
// (lib/state/css_settings.ts). Computed style is stood in for by a plain
// map, so the names, the value checks, and the series colors and symbols
// are tested without a browser.
import { describe, it, expect } from 'vitest';
import {
  cssPropertyName, parseCssValue, readCssSettings, readCssSeries, describeCssProblem,
  cssSettingsReport,
} from '../../../../lib/state/css_settings';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ConfigGroup } from '../../../../lib/config/config_types';

const allPaths = Object.keys(SettingsManager.getAllSettings(defaultConfig as unknown as ConfigGroup));
const defaultOf = (path: string) => SettingsManager.get(path, defaultConfig as unknown as ConfigGroup);
// Computed style, as a map of custom properties
const css = (values: Record<string, string>) => (property: string) => values[property] ?? '';

describe('cssPropertyName', () => {
  it('names each setting from its path, in kebab case', () => {
    expect(cssPropertyName('chart.fontFamily')).toBe('--para-chart-font-family');
    expect(cssPropertyName('type.line.lineWidth')).toBe('--para-type-line-line-width');
    expect(cssPropertyName('axis.horiz.ticks.labels.fontSize'))
      .toBe('--para-axis-horiz-ticks-labels-font-size');
    expect(cssPropertyName('controlPanel.isMDRAnnotationsVisible'))
      .toBe('--para-control-panel-is-mdr-annotations-visible');
  });

  it('gives every setting its own name', () => {
    const byName = new Map<string, string>();
    for (const path of allPaths) {
      const name = cssPropertyName(path);
      expect(byName.get(name), `${path} and ${byName.get(name)} are both ${name}`).toBeUndefined();
      byName.set(name, path);
    }
  });
});

describe('parseCssValue', () => {
  const parse = (path: string, raw: string) => parseCssValue(path, raw, defaultOf(path));

  it('reads a number, plain or in px, and rejects other units and other text', () => {
    expect(parse('chart.fontSize', '14')).toEqual({ ok: true, value: 14 });
    expect(parse('chart.fontSize', '14px')).toEqual({ ok: true, value: 14 });
    expect(parse('chart.fontSize', '1.5')).toEqual({ ok: true, value: 1.5 });
    expect(parse('chart.fontSize', '2em')).toEqual({ ok: false, reason: 'unit' });
    expect(parse('chart.fontSize', '50%')).toEqual({ ok: false, reason: 'unit' });
    // Not read as 3, as the old reader did
    expect(parse('chart.fontSize', '3 4')).toEqual({ ok: false, reason: 'type' });
    expect(parse('chart.fontSize', 'large')).toEqual({ ok: false, reason: 'type' });
  });

  it('reads true or false, and nothing else, for a true or false setting', () => {
    expect(parse('chart.isDrawSymbols', 'false')).toEqual({ ok: true, value: false });
    expect(parse('chart.isDrawSymbols', 'true')).toEqual({ ok: true, value: true });
    expect(parse('chart.isDrawSymbols', 'yes')).toEqual({ ok: false, reason: 'type' });
  });

  it('reads text as written, without quotes, and any font, not only the dropdown\'s', () => {
    expect(parse('chart.fontFamily', '"Georgia"')).toEqual({ ok: true, value: 'Georgia' });
    expect(parse('chart.fontFamily', "'Times New Roman'")).toEqual({ ok: true, value: 'Times New Roman' });
    expect(parse('chart.fontFamily', 'Roboto')).toEqual({ ok: true, value: 'Roboto' });
  });

  it('keeps a setting with literal choices to them', () => {
    expect(parse('color.themeMode', 'dark')).toEqual({ ok: true, value: 'dark' });
    expect(parse('color.themeMode', '"light"')).toEqual({ ok: true, value: 'light' });
    expect(parse('color.themeMode', 'purple')).toEqual({ ok: false, reason: 'choice' });
  });

  it('reads a number or "unset" for a y-range', () => {
    expect(parse('type.line.minYValue', '0')).toEqual({ ok: true, value: 0 });
    expect(parse('type.line.minYValue', 'unset')).toEqual({ ok: true, value: 'unset' });
    expect(parse('type.line.minYValue', 'low')).toEqual({ ok: false, reason: 'type' });
  });
});

describe('readCssSettings', () => {
  it('reads the settings CSS sets, and lists the ones it ignores', () => {
    const { settings, problems } = readCssSettings(css({
      '--para-chart-font-family': ' "Georgia"',
      '--para-type-line-line-width': '3px',
      '--para-chart-font-size': '2em',
      '--para-color-theme-mode': 'purple',
    }));
    expect(settings).toEqual({ 'chart.fontFamily': 'Georgia', 'type.line.lineWidth': 3 });
    expect(problems).toEqual([
      { property: '--para-color-theme-mode', value: 'purple', reason: 'choice' },
      { property: '--para-chart-font-size', value: '2em', reason: 'unit' },
    ].sort((a, b) => allPaths.findIndex(p => cssPropertyName(p) === a.property)
      - allPaths.findIndex(p => cssPropertyName(p) === b.property)));
  });

  it('never lets CSS hide the focus ring', () => {
    const { settings, problems } = readCssSettings(css({ '--para-ui-is-hide-system-focus-ring': 'true' }));
    expect(settings).toEqual({});
    expect(problems).toEqual([
      { property: '--para-ui-is-hide-system-focus-ring', value: 'true', reason: 'forbidden' },
    ]);
  });

  it('reads nothing when CSS sets nothing', () => {
    expect(readCssSettings(css({}))).toEqual({ settings: {}, problems: [] });
  });

  it('describes an ignored setting with its property and what to do', () => {
    expect(describeCssProblem({ property: '--para-chart-font-size', value: '2em', reason: 'unit' }))
      .toBe('[ParaCharts] ignored CSS setting --para-chart-font-size: 2em (use a plain number or px (14 or 14px))');
  });
});

describe('readCssSeries', () => {
  it('reads a palette of series colors, with names, in order until one isn\'t set', () => {
    const { palette } = readCssSeries(css({
      '--para-palette': '"brand", "Our colors"',
      '--para-series-0-color': '#663399, "Purple"',
      '--para-series-1-color': 'rgb(0, 128, 0), "Green"',
      '--para-series-3-color': '#ff0000, "Never read"',
    }));
    expect(palette).toEqual({
      key: 'brand', title: 'Our colors',
      colors: [{ value: '#663399', name: 'Purple' }, { value: 'rgb(0, 128, 0)', name: 'Green' }],
    });
  });

  it('names a palette with no --para-palette, and takes a color with no name', () => {
    const { palette } = readCssSeries(css({ '--para-series-0-color': 'teal' }));
    expect(palette).toEqual({ key: 'custom-0', title: 'Custom palette', colors: [{ value: 'teal', name: '' }] });
  });

  it('reads the series symbols', () => {
    const { symbols } = readCssSeries(css({
      '--para-series-0-symbol': '"circle", "solid"',
      '--para-series-1-symbol': 'square, outline',
    }));
    expect(symbols).toEqual(['circle.solid', 'square.outline']);
  });

  it('draws a shape with no fill in outline, like the default symbol', () => {
    const { symbols, problems } = readCssSeries(css({ '--para-series-0-symbol': '"star"' }));
    expect(symbols).toEqual(['star.outline']);
    expect(problems).toEqual([]);
  });

  it('leaves out a symbol it can\'t draw, and lists it, so that series gets the default', () => {
    const { symbols, problems } = readCssSeries(css({
      '--para-series-0-symbol': '"starr", "solid"',
      '--para-series-1-symbol': '"diamond", "filled"',
      '--para-series-2-symbol': '"x", "solid", "big"',
      '--para-series-3-symbol': '"plus", "solid"',
    }));
    // Series 0 to 2 have none (a hole), so DataSymbols.symbolAt() gives them the default
    expect(symbols).toEqual([undefined, undefined, undefined, 'plus.solid']);
    expect(0 in symbols!).toBe(false);
    expect(problems).toEqual([
      { property: '--para-series-0-symbol', value: '"starr", "solid"', reason: 'symbol' },
      { property: '--para-series-1-symbol', value: '"diamond", "filled"', reason: 'symbol' },
      { property: '--para-series-2-symbol', value: '"x", "solid", "big"', reason: 'symbol' },
    ]);
  });

  it('has no symbols at all when none is valid', () => {
    const { symbols, problems } = readCssSeries(css({ '--para-series-0-symbol': 'hexagon' }));
    expect(symbols).toBeUndefined();
    expect(problems).toHaveLength(1);
  });

  it('says which shapes and fills to use in its warning', () => {
    expect(describeCssProblem({ property: '--para-series-0-symbol', value: 'hexagon', reason: 'symbol' }))
      .toBe('[ParaCharts] ignored CSS setting --para-series-0-symbol: hexagon (use a shape '
        + '(circle, square, triangle_up, triangle_down, diamond, plus, star, x), '
        + 'then optionally a fill (outline, solid, empty))');
  });

  it('has neither when CSS sets neither', () => {
    expect(readCssSeries(css({}))).toEqual({ problems: [] });
  });
});

describe('cssSettingsReport', () => {
  // A config with some settings changed from the defaults
  const configWith = (values: Record<string, string | number | boolean>) => {
    const config = structuredClone(defaultConfig) as unknown as ConfigGroup;
    for (const [path, value] of Object.entries(values)) SettingsManager.set(path, value, config);
    return config;
  };

  it('marks each setting from CSS as used, beaten by the chart\'s own settings, or changed since', () => {
    const css = { 'chart.fontFamily': 'Georgia', 'color.colorPalette': 'cold', 'chart.fontSize': 15 };
    // The manifest chose Warm over CSS's Cold; the reader then chose 20 over CSS's 15
    const authored = configWith({ 'chart.fontFamily': 'Georgia', 'color.colorPalette': 'warm', 'chart.fontSize': 15 });
    const now = configWith({ 'chart.fontFamily': 'Georgia', 'color.colorPalette': 'warm', 'chart.fontSize': 20 });
    expect(cssSettingsReport(css, [], authored, now).settings).toEqual([
      // Sorted by property
      { property: '--para-chart-font-family', path: 'chart.fontFamily', value: 'Georgia', status: 'used' },
      { property: '--para-chart-font-size', path: 'chart.fontSize', value: 15, status: 'reader' },
      { property: '--para-color-color-palette', path: 'color.colorPalette', value: 'cold', status: 'author' },
    ]);
  });

  it('lists the settings ignored, as given', () => {
    const ignored = [{ property: '--para-chart-font-size', value: '2em', reason: 'unit' as const }];
    const config = configWith({});
    const report = cssSettingsReport({}, ignored, config, config);
    expect(report).toEqual({ settings: [], ignored });
    expect(report.ignored).not.toBe(ignored);
  });

  it('is empty when CSS sets nothing, so the dialog leaves the section out', () => {
    const config = configWith({});
    expect(cssSettingsReport({}, [], config, config)).toEqual({ settings: [], ignored: [] });
  });
});
