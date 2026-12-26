// SHADES OF A COLOR, whatever its format. A custom palette's colors are saved
// as #rrggbb, but were read as if they were hsl(): scatter plot symbols got the
// wrong light shades, and heat maps and light popups failed.
import { describe, it, expect } from 'vitest';
import { cssColorToHsl } from '../../../../lib/common/contrast';
import { GlobalState, ParaState } from '../../../../lib/state';

/** The colors of a chart that uses a custom palette of one color */
function colorsWith(value: string) {
  const state = new ParaState(new GlobalState({}));
  state.colors.setUserPalettes({ 'user-1': { name: 'Mine', colors: [{ name: 'a', value }] } });
  state.updateConfig(draft => { draft.color.colorPalette = 'user-1'; });
  return state.colors;
}

describe('cssColorToHsl()', () => {
  it('keeps the numbers of an hsl() color', () => {
    expect(cssColorToHsl('hsl(227, 26%, 52%)')).toEqual({ h: 227, s: 26, l: 52 });
    expect(cssColorToHsl('hsla(12.5, 30%, 40%, 0.5)')).toEqual({ h: 12.5, s: 30, l: 40 });
  });

  it('converts #rrggbb, for every part of the color wheel', () => {
    const colors: [string, number, number, number][] = [
      ['#ff0000', 0, 100, 50], ['#ffff00', 60, 100, 50], ['#00ff00', 120, 100, 50], ['#00ffff', 180, 100, 50],
      ['#0000ff', 240, 100, 50], ['#ff00ff', 300, 100, 50], ['#1a2b3c', 210, 40, 17], ['#ff0001', 0, 100, 50],
      ['#000000', 0, 0, 0], ['#808080', 0, 0, 50], ['#ffffff', 0, 0, 100],
    ];
    for (const [hex, h, s, l] of colors) expect(cssColorToHsl(hex), hex).toEqual({ h, s, l });
  });

  it('is null for what it can\'t read', () => {
    expect(cssColorToHsl('var(--mine)')).toBeNull();
  });
});

describe('a custom palette\'s shades', () => {
  it('are lighter versions of its colors', () => {
    const colors = colorsWith('#1a2b3c');
    expect(colors.paletteVars()['--color-palette-series-0-light']).toBe('hsl(210, 30%, 42%)');
    expect(colors.lighten(colors.colorValueAt(0), 6)).toBe('hsl(210, 40%, 47%)');
  });

  it('are the same however the color is written', () => {
    expect(colorsWith('hsl(210, 40%, 17%)').paletteVars()['--color-palette-series-0-light'])
      .toBe(colorsWith('#1a2b3c').paletteVars()['--color-palette-series-0-light']);
  });
});
