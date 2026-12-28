// CONFIG CASCADE: building the config in layers (lib/state/config_cascade.ts),
// reading an author's style from a manifest, and which settings changed.
import { describe, it, expect } from 'vitest';
import {
  buildConfig, changedSettings, flattenSettings, readAuthorSettings, type ConfigLayers,
} from '../../../../lib/state/config_cascade';
import { minimalTargets } from '../../../../lib/state/minimal_mode';
import { isPerChartSetting, isKeptWithAnyStyle } from '../../../../lib/state/preference_manager';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { Config, ConfigGroup, SettingsInput } from '../../../../lib/config/config_types';

const get = (config: Config, path: string) =>
  SettingsManager.get(path, config as unknown as ConfigGroup);

// Minimal's values, as the basis of a style based on it
const minimalBasis: SettingsInput = Object.fromEntries(
  minimalTargets(defaultConfig as unknown as ConfigGroup));

describe('buildConfig', () => {
  it('with no layers, is the general defaults, which it leaves unchanged', () => {
    const before = structuredClone(defaultConfig);
    const { config, sources } = buildConfig(defaultConfig, {});
    expect(config).toEqual(defaultConfig);
    expect(config).not.toBe(defaultConfig);
    expect(sources).toEqual({});
    buildConfig(defaultConfig, { reader: { 'chart.fontFamily': 'Verdana' } });
    expect(defaultConfig).toEqual(before);
  });

  it('applies the layers in order, each over the ones below', () => {
    const path = 'type.line.lineWidth';
    const order: [keyof ConfigLayers, number][] = [
      ['typeDefaults', 1], ['basis', 2], ['style', 3], ['chart', 4],
      ['modes', 5], ['reader', 6], ['session', 7], ['lowVision', 8],
    ];
    // Add one layer at a time; the newest (highest) one always wins
    const layers: ConfigLayers = {};
    for (const [name, value] of order) {
      const values = { [path]: value };
      (layers as Record<string, unknown>)[name] =
        name === 'modes' || name === 'lowVision' ? [values] : values;
      const { config, sources } = buildConfig(defaultConfig, layers);
      expect(get(config, path)).toBe(value);
      expect(sources[path]).toBe(name);
    }
  });

  it('applies modes and low vision values in the order given', () => {
    const { config } = buildConfig(defaultConfig, {
      modes: [{ 'chart.fontSize': 18 }, { 'chart.fontSize': 20 }],
      lowVision: [{ 'chart.fontSize': 26 }, { 'color.colorPalette': 'acme-high' }],
    });
    expect(get(config, 'chart.fontSize')).toBe(26);
    expect(get(config, 'color.colorPalette')).toBe('acme-high');
  });

  it('keeps the reader\'s saved preferences over the author\'s style, and "As authored" shows the style', () => {
    const style = { 'color.colorPalette': 'acme', 'chart.isDrawSymbols': true };
    const reader = { 'color.colorPalette': 'diva', 'chart.isDrawSymbols': false };
    const withReader = buildConfig(defaultConfig, { style, reader }).config;
    expect(get(withReader, 'color.colorPalette')).toBe('diva');
    // A saved "off" beats the author's "on"
    expect(get(withReader, 'chart.isDrawSymbols')).toBe(false);
    // As authored (and after Reset all): no reader layer
    const asAuthored = buildConfig(defaultConfig, { style }).config;
    expect(get(asAuthored, 'color.colorPalette')).toBe('acme');
    expect(get(asAuthored, 'chart.isDrawSymbols')).toBe(true);
  });

  it('drops the whole authored look when the style is switched off, but keeps the per-chart settings', () => {
    const style = { 'color.colorPalette': 'acme', 'chart.fontFamily': 'Inter' };
    const chart = { 'chart.width': 800, 'type.line.minYValue': 0 };
    const on = buildConfig(defaultConfig, { basis: minimalBasis, style, chart }).config;
    expect(get(on, 'color.colorPalette')).toBe('acme');
    expect(get(on, 'ui.isHideSystemFocusRing')).toBe(true);
    // Standard: no basis, no style
    const off = buildConfig(defaultConfig, { chart }).config;
    expect(get(off, 'color.colorPalette')).toBe(get(defaultConfig, 'color.colorPalette'));
    expect(get(off, 'chart.fontFamily')).toBe(get(defaultConfig, 'chart.fontFamily'));
    expect(get(off, 'ui.isHideSystemFocusRing')).toBe(false);
    expect(get(off, 'chart.width')).toBe(800);
    expect(get(off, 'type.line.minYValue')).toBe(0);
  });

  it('puts Dyslexia mode over the author\'s style, and the reader over both', () => {
    const style = { 'chart.fontFamily': 'Inter' };
    const dyslexia = { 'chart.fontFamily': 'Atkinson Hyperlegible' };
    expect(get(buildConfig(defaultConfig, { style, modes: [dyslexia] }).config, 'chart.fontFamily'))
      .toBe('Atkinson Hyperlegible');
    expect(get(buildConfig(defaultConfig, {
      style, modes: [dyslexia], reader: { 'chart.fontFamily': 'Verdana' },
    }).config, 'chart.fontFamily')).toBe('Verdana');
  });

  it('keeps session changes over the reader\'s preferences, and low vision over both', () => {
    const { config } = buildConfig(defaultConfig, {
      reader: { 'chart.fontSize': 16 },
      session: { 'chart.fontSize': 15 },
    });
    expect(get(config, 'chart.fontSize')).toBe(15);
    const withLowVision = buildConfig(defaultConfig, {
      reader: { 'chart.fontSize': 16 },
      session: { 'chart.fontSize': 15 },
      lowVision: [{ 'chart.fontSize': 27 }],
    }).config;
    expect(get(withLowVision, 'chart.fontSize')).toBe(27);
  });

  it('accepts a moved setting\'s old path, and reports it under the new one', () => {
    const { config, sources } = buildConfig(defaultConfig, {
      style: { 'ui.speechRate': 1.5 },
      reader: { 'ui.voicing.rate': 2 },
    });
    expect(get(config, 'ui.voicing.rate')).toBe(2);
    expect(sources['ui.voicing.rate']).toBe('reader');
    expect(sources['ui.speechRate']).toBeUndefined();
  });

  it('reports a Minimal basis\'s settings as set by the basis', () => {
    const { sources } = buildConfig(defaultConfig, { basis: minimalBasis });
    for (const path of Object.keys(minimalBasis)) {
      expect(sources[SettingsManager.canonicalPath(path)]).toBe('basis');
    }
  });
});

describe('changedSettings', () => {
  it('lists the settings whose values differ', () => {
    const before = buildConfig(defaultConfig, {}).config;
    const after = buildConfig(defaultConfig, {
      style: { 'color.colorPalette': 'acme', 'chart.fontSize': 14 },
      reader: { 'chart.fontSize': get(defaultConfig, 'chart.fontSize') as number },
    }).config;
    // The reader's font size matches the default, so it isn't a change
    expect(changedSettings(before, after)).toEqual(['color.colorPalette']);
    expect(changedSettings(after, after)).toEqual([]);
  });
});

// A manifest's or page's settings may be written flat or nested by group;
// both reach the cascade as the same paths
describe('flattenSettings', () => {
  it('joins nested groups into dotted paths', () => {
    expect(flattenSettings({
      chart: { isTactileEnabled: true, title: { margin: 12 } },
      'color.colorPalette': 'warm',
    })).toEqual({
      'chart.isTactileEnabled': true,
      'chart.title.margin': 12,
      'color.colorPalette': 'warm',
    });
  });

  it('leaves values that aren\'t plain objects alone, for splitSettings() to drop', () => {
    expect(flattenSettings({ chart: { fontFamily: ['a'] }, 'x.y': null }))
      .toEqual({ 'chart.fontFamily': ['a'], 'x.y': null });
  });

  it('reads nothing from undefined', () => {
    expect(flattenSettings(undefined)).toEqual({});
  });
});

describe('readAuthorSettings', () => {
  it('reads nested settings the same as flat ones', () => {
    const nested = readAuthorSettings({
      settings: { chart: { isTactileEnabled: true, fontFamily: 'Georgia' } },
    }, isPerChartSetting);
    const flat = readAuthorSettings({
      settings: { 'chart.isTactileEnabled': true, 'chart.fontFamily': 'Georgia' },
    }, isPerChartSetting);
    expect(nested).toEqual(flat);
    expect(nested.style?.settings).toEqual({
      'chart.isTactileEnabled': true, 'chart.fontFamily': 'Georgia',
    });
  });

  it('splits per-chart settings from the author\'s look', () => {
    const { style, chart } = readAuthorSettings({
      style: { name: 'Acme Calm', basedOn: 'minimal' },
      settings: {
        'chart.width': 800,
        'type.line.minYValue': 0,
        'color.colorPalette': 'acme',
        'type.line.lineWidth': 3,
      },
    }, isPerChartSetting);
    expect(chart).toEqual({ 'chart.width': 800, 'type.line.minYValue': 0 });
    // Line width is a reader preference (CHART_TYPE_PREFS), so it's look;
    // the basis is chart.styleBasis
    expect(style).toEqual({
      name: 'Acme Calm', basedOn: 'minimal',
      settings: { 'color.colorPalette': 'acme', 'type.line.lineWidth': 3, 'chart.styleBasis': 'minimal' },
    });
  });

  it('never lets an author\'s style hide the focus ring', () => {
    const { style } = readAuthorSettings({
      style: { name: 'Sneaky', basedOn: 'minimal' },
      settings: { 'ui.isHideSystemFocusRing': true, 'color.colorPalette': 'acme' },
    }, isPerChartSetting);
    expect(style!.settings).toEqual({ 'color.colorPalette': 'acme', 'chart.styleBasis': 'minimal' });
  });

  it('takes the basis from style.basedOn only, and never the reader\'s chart.style', () => {
    const declared = readAuthorSettings({
      style: { name: 'Calm', basedOn: 'standard' },
      settings: { 'chart.styleBasis': 'minimal', 'chart.style': 'minimal' },
    }, isPerChartSetting);
    expect(declared.style!.settings).toEqual({ 'chart.styleBasis': 'standard' });
    // With no style entry, both are dropped from the settings, and the
    // chart keeps whatever basis CSS or the page's config chose
    const undeclared = readAuthorSettings({
      settings: { 'chart.styleBasis': 'minimal', 'chart.style': 'standard' },
    }, isPerChartSetting);
    expect(undeclared).toEqual({ chart: {} });
  });

  it('reads appearance settings without a style entry as an unnamed style based on Standard', () => {
    const { style } = readAuthorSettings({
      settings: { 'color.colorPalette': 'acme' },
    }, isPerChartSetting);
    expect(style).toEqual({ name: '', basedOn: 'standard', settings: { 'color.colorPalette': 'acme' } });
  });

  it('has no style when the manifest has neither a style entry nor appearance settings', () => {
    expect(readAuthorSettings(undefined, isPerChartSetting)).toEqual({ chart: {} });
    expect(readAuthorSettings({ settings: { 'chart.width': 500 } }, isPerChartSetting))
      .toEqual({ chart: { 'chart.width': 500 } });
  });

  it('keeps a style entry with no settings: Minimal as it is', () => {
    expect(readAuthorSettings({ style: { name: 'Minimal', basedOn: 'minimal' } }, isPerChartSetting))
      .toEqual({ style: { name: 'Minimal', basedOn: 'minimal', settings: { 'chart.styleBasis': 'minimal' } }, chart: {} });
  });

  it('reads an unknown basis as Standard, and drops values that aren\'t settings', () => {
    const { style } = readAuthorSettings({
      style: { name: 42, basedOn: 'baroque' },
      settings: {
        'color.colorPalette': 'acme',
        'chart.fontFamily': { evil: true },
        'chart.fontSize': null,
      },
    }, isPerChartSetting);
    expect(style).toEqual({ name: '', basedOn: 'standard',
      settings: { 'color.colorPalette': 'acme', 'chart.styleBasis': 'standard' } });
  });

  it('drops settings the config doesn\'t have', () => {
    const { style, chart } = readAuthorSettings({
      settings: {
        'color.colorPalette': 'acme',
        'color.colourPalette': 'typo',
        'chart.notASetting': 1,
        'chart': 'a group, not a setting',
        '__proto__.polluted': true,
        'type.scatter.xFacet': 'Year',
        'type.line.nope': 1,
      },
    }, isPerChartSetting);
    expect(style!.settings).toEqual({ 'color.colorPalette': 'acme' });
    expect(chart).toEqual({ 'type.scatter.xFacet': 'Year' });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('stores a moved setting under its new path', () => {
    const { style } = readAuthorSettings({ settings: { 'ui.speechRate': 1.5 } }, isPerChartSetting);
    expect(style!.settings).toEqual({ 'ui.voicing.rate': 1.5 });
  });
});

// #1520: what stays when a reader chooses Standard or Minimal (per-chart
// settings, content and design, page behavior, modes and the reader's own),
// and what goes (the author's look)
describe('isKeptWithAnyStyle', () => {
  it('keeps per-chart settings, content and design, page behavior, and modes', () => {
    for (const path of [
      // per-chart
      'chart.width', 'type.pie.annularThickness', 'legend.isDrawLegend',
      // content and design
      'chart.title.text', 'chart.subtitle.isDrawSubtitle', 'chart.maxSegments', 'chart.hasDirectLabels',
      'marker.highlightColor', 'controlPanel.isShowAllAnnotations',
      // page behavior
      'chart.isStatic', 'chart.isPageStyled', 'chart.tactilePageSize', 'chart.pageMarginLeft',
      'controlPanel.isAnalysisTabVisible', 'controlPanel.isCVDControlVisible', 'controlPanel.isCaptionVisible',
      'controlPanel.isControlPanelDefaultOpen', 'scrollytelling.isScrollytellingEnabled',
      'ui.language', 'ui.isChartLanguageEnabled', 'ui.voicing.rate', 'sonification.isSonificationEnabled',
      'animation.isAnimationEnabled', 'popup.activation', 'crosshair.target',
      // modes and the reader's own
      'ui.isDyslexiaModeEnabled', 'ui.lowVisionFontScale', 'color.lowVisionColorPalette',
      'ui.focusRingHaloColor', 'color.themeMode', 'controlPanel.isStyleListView',
    ]) {
      expect(isKeptWithAnyStyle(path), path).toBe(true);
    }
  });

  it('drops the author\'s look, including the cases decided on #1520', () => {
    for (const path of [
      'chart.fontFamily', 'chart.title.fontSize', 'color.colorPalette', 'color.custom1',
      'color.customPaletteName', 'popup.shape', 'crosshair.color', 'highlight.visitedStyle',
      'controlPanel.themeColor', 'controlPanel.caption.fontFamily', 'axis.horiz.line.isDrawAxisLine',
      // decided: look
      'description.captionFormat', 'controlPanel.isExplorationBarVisible', 'chart.isShowPopups',
    ]) {
      expect(isKeptWithAnyStyle(path), path).toBe(false);
    }
  });
});

describe('isPerChartSetting', () => {
  it('is true for a chart\'s design and data, false for its look and the reader\'s line preferences', () => {
    for (const path of ['chart.width', 'chart.height', 'type.bar.maxYValue', 'type.scatter.xFacet',
      'type.histogram.bins', 'type.pie.annularThickness', 'legend.isDrawLegend']) {
      expect(isPerChartSetting(path), path).toBe(true);
    }
    for (const path of ['color.colorPalette', 'chart.fontFamily', 'type.line.lineWidth',
      'type.line.leaderLineWidth', 'chart.isDrawSymbols', 'ui.isLowVisionModeEnabled']) {
      expect(isPerChartSetting(path), path).toBe(false);
    }
  });
});
