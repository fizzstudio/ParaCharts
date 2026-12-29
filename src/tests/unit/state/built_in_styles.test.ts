// THE BUILT-IN STYLES (lib/state/built_in_styles.ts): the table's values are
// real settings, and every style has a name.
import { describe, it, expect } from 'vitest';
import {
  BASE_STYLES, baseStylePaths, baseStyleValues, isBaseStyle, isTableStyle, styleEditsKey, styleOfEditsKey,
} from '../../../../lib/state/built_in_styles';
import { FONT_FAMILIES } from '../../../../lib/common/fonts';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ConfigGroup } from '../../../../lib/config/config_types';
import en from '../../../../lib/assets/locales/en.json';

const defaults = defaultConfig as unknown as ConfigGroup;

describe('the built-in styles', () => {
  it.each(BASE_STYLES.filter(isTableStyle))('%s sets only settings that exist, with values of their kind', (style) => {
    const values = Object.entries(baseStyleValues(style, defaults));
    expect(values.length).toBeGreaterThan(0);
    for (const [path, value] of values) {
      expect(typeof value, path).toBe(typeof SettingsManager.get(path, defaults));
    }
    expect([...baseStylePaths(style)]).toEqual(values.map(([path]) => path));
  });

  it('Sketchbook lists every setting in Sketching Options', () => {
    const all = Object.keys(SettingsManager.getAllSettings(defaults)).filter(path => path.startsWith('sketching.'));
    expect([...baseStylePaths('sketchbook')]).toEqual(expect.arrayContaining(all));
  });

  it('Sketchbook\'s font is one that\'s offered', () => {
    expect(FONT_FAMILIES).toContain(baseStyleValues('sketchbook', defaults)['chart.fontFamily']);
  });

  it('all have names in the dropdown', () => {
    const names = JSON.stringify(en);
    for (const style of BASE_STYLES) expect(names).toContain(`"style_${style}":`);
  });

  it('Standard sets nothing, and an unknown style isn\'t one', () => {
    expect(baseStyleValues('standard', defaults)).toEqual({});
    expect(baseStylePaths('standard').size).toBe(0);
    expect(isBaseStyle('sketchy')).toBe(false);
    expect(isBaseStyle(undefined)).toBe(false);
  });

  it('keep the reader\'s changes under a name of their own', () => {
    expect(styleOfEditsKey(styleEditsKey('sketchbook'))).toBe('sketchbook');
    // An author's style that happens to be called Sketchbook
    expect(styleOfEditsKey('sketchbook')).toBeUndefined();
    expect(styleOfEditsKey('built-in:minimal')).toBeUndefined();
  });
});
