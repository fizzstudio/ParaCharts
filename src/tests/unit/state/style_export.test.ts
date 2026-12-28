// CHART STYLE EXPORT (lib/state/style_export.ts): a style as a manifest
// snippet and as CSS, and a snippet read back
import { describe, it, expect } from 'vitest';
import {
  styleSnippet, readStyleSnippet, styleCss, styleFileName, type StyleDefinition,
} from '../../../../lib/state/style_export';
import { readCssSettings } from '../../../../lib/state/css_settings';
import { isPerChartSetting } from '../../../../lib/state/preference_manager';

const calm: StyleDefinition = {
  name: 'Calm',
  basis: 'minimal',
  settings: {
    'color.colorPalette': 'warm',
    'chart.fontFamily': 'Atkinson Hyperlegible',
    'chart.fontSize': 16,
    'chart.isDimOtherSeriesOnVisit': false,
    'grid.horizStrokeWidth': '0 2',
  },
};

describe('styleSnippet', () => {
  it('gives the shape a manifest uses', () => {
    expect(styleSnippet(calm)).toEqual({
      extensions: { paracharts: { style: { name: 'Calm', basedOn: 'minimal' }, settings: calm.settings } },
    });
  });
});

describe('readStyleSnippet', () => {
  it('reads back what styleSnippet() gives', () => {
    expect(readStyleSnippet(styleSnippet(calm), isPerChartSetting)).toEqual(calm);
  });

  it('reads extensions.paracharts alone, or a whole manifest', () => {
    const { paracharts } = styleSnippet(calm).extensions;
    expect(readStyleSnippet({ paracharts }, isPerChartSetting)).toEqual(calm);
    expect(readStyleSnippet({ datasets: [], ...styleSnippet(calm) }, isPerChartSetting)).toEqual(calm);
  });

  it('drops what a style can\'t hold: unknown settings, the guarded focus ring, the style choice, and per-chart settings', () => {
    const style = readStyleSnippet({ extensions: { paracharts: {
      style: { name: 'X', basedOn: 'standard' },
      settings: { 'no.such': 1, 'ui.isHideSystemFocusRing': true, 'chart.style': 'minimal',
        'chart.width': 800, 'chart.fontSize': 18 },
    } } }, isPerChartSetting);
    expect(style).toEqual({ name: 'X', basis: 'standard', settings: { 'chart.fontSize': 18 } });
  });

  it('finds no style in something that isn\'t one', () => {
    expect(readStyleSnippet(null, isPerChartSetting)).toBeUndefined();
    expect(readStyleSnippet([1, 2], isPerChartSetting)).toBeUndefined();
    expect(readStyleSnippet({ format: 'paracharts-preferences' }, isPerChartSetting)).toBeUndefined();
  });
});

describe('styleCss', () => {
  it('writes each setting as its custom property, the basis first, and quotes only what needs it', () => {
    expect(styleCss(calm)).toBe([
      '/* ParaCharts chart style: Calm, based on Minimal */',
      'para-chart {',
      '  --para-chart-style-basis: minimal;',
      '  --para-color-color-palette: warm;',
      '  --para-chart-font-family: "Atkinson Hyperlegible";',
      '  --para-chart-font-size: 16;',
      '  --para-chart-is-dim-other-series-on-visit: false;',
      '  --para-grid-horiz-stroke-width: "0 2";',
      '}',
      '',
    ].join('\n'));
  });

  it('names a Sketchbook basis, in CSS and in a snippet', () => {
    const drawn: StyleDefinition = { name: 'Drawn', basis: 'sketchbook', settings: { 'sketching.wobble': 2 } };
    expect(styleCss(drawn)).toContain('/* ParaCharts chart style: Drawn, based on Sketchbook */');
    expect(styleCss(drawn)).toContain('  --para-chart-style-basis: sketchbook;');
    expect(readStyleSnippet(styleSnippet(drawn), isPerChartSetting)).toEqual(drawn);
  });

  it('is read back by the chart as the same settings', () => {
    const props = new Map([...styleCss(calm).matchAll(/^\s+(--[\w-]+): (.*);$/gm)].map(m => [m[1], m[2]]));
    const { settings, problems } = readCssSettings(property => props.get(property) ?? '');
    expect(problems).toEqual([]);
    expect(settings).toEqual({ ...calm.settings, 'chart.styleBasis': 'minimal' });
  });

  it('leaves out what CSS can\'t set, and keeps a comment in the name from ending the comment', () => {
    const css = styleCss({ name: 'a */ b', basis: 'standard', settings: { 'ui.isHideSystemFocusRing': true } });
    expect(css).toBe('/* ParaCharts chart style: a * / b, based on Standard */\npara-chart {\n\n}\n');
  });
});

describe('styleFileName', () => {
  it('names the file for the style', () => {
    expect(styleFileName(calm)).toBe('calm.paracharts-style.json');
    expect(styleFileName({ ...calm, name: 'Acme Calm!' })).toBe('acme-calm.paracharts-style.json');
    expect(styleFileName({ ...calm, name: '' })).toBe('chart-style.paracharts-style.json');
  });
});
