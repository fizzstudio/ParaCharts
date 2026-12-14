// ADDING A PALETTE (Colors.addPalette()): a palette from CSS
// (--para-series-N-color) has only the series colors, but drawing the chart
// and the Highlight dialog look up the palette's 'visit' color, and threw
// "no color named 'visit'" without one (Storybook Chart Styles, story 19).
import { describe, it, expect } from 'vitest';
import { Colors, VISIT_COLOR } from '../../../../lib/common/colors';
import { readCssSeries } from '../../../../lib/state/css_settings';
import type { ParaState } from '../../../../lib/state';

// Just enough of ParaState for Colors: the palette chosen, and the visited
// color setting ('' means the palette's own)
function makeColors(colorPalette: string, visitedColor = '') {
  const paraState = {
    config: {
      color: { colorPalette, colorVisionMode: 'normal', darkPalette: '', isDarkModeEnabled: false, colorMap: '' },
      highlight: { visitedColor },
    },
  } as unknown as ParaState;
  return new Colors(paraState);
}

// Story 19's CSS, as computed style gives it
const css: Record<string, string> = {
  '--para-palette': '"brand", "Our colors"',
  '--para-series-0-color': 'hsl(38, 96%, 58%), "orange"',
  '--para-series-1-color': 'hsl(82, 77%, 40%), "green"',
};
const cssPalette = () => readCssSeries(property => css[property] ?? '').palette!;

describe('Colors.addPalette()', () => {
  it('gives a palette from CSS the visit color, so looking it up works', () => {
    const colors = makeColors('brand');
    colors.addPalette(cssPalette());
    expect(colors.colorValue('visit')).toBe(VISIT_COLOR.value);
    expect(colors.colorValue('orange')).toBe('hsl(38, 96%, 58%)');
  });

  it('uses Highlight Options\' visited color over it, as for built-in palettes', () => {
    const colors = makeColors('brand', '#00ff00');
    colors.addPalette(cssPalette());
    expect(colors.colorValue('visit')).toBe('#00ff00');
  });

  it('keeps a palette\'s own visit color', () => {
    const colors = makeColors('brand');
    const palette = cssPalette();
    palette.colors.push({ value: 'hsl(200, 100%, 50%)', name: 'visit' });
    colors.addPalette(palette);
    expect(colors.colorValue('visit')).toBe('hsl(200, 100%, 50%)');
    expect(colors.palette.colors.filter(c => c.name === 'visit')).toHaveLength(1);
  });

  it('replaces a palette with the same key (CSS read again after a change)', () => {
    const colors = makeColors('brand');
    const count = colors.palettes.length;
    colors.addPalette(cssPalette());
    const changed = cssPalette();
    changed.colors[0] = { value: 'hsl(0, 0%, 0%)', name: 'black' };
    colors.addPalette(changed);
    expect(colors.palettes).toHaveLength(count + 1);
    expect(colors.colorValue('black')).toBe('hsl(0, 0%, 0%)');
    expect(colors.colorValue('visit')).toBe(VISIT_COLOR.value);
  });
});
