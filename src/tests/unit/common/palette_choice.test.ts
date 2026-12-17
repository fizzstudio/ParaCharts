// PALETTE CHOICE: the palette in effect, and which setting a choice changes,
// with a dark mode palette (lib/common/palette_choice.ts).
import { describe, it, expect } from 'vitest';
import {
  chosenPaletteKey, effectivePaletteKey, palettePathForTheme, type PaletteChoiceSettings,
} from '../../../../lib/common/palette_choice';

const color = (changes: Partial<PaletteChoiceSettings> = {}): PaletteChoiceSettings => ({
  colorVisionMode: 'normal',
  colorPalette: 'diva',
  darkPalette: '',
  isDarkModeEnabled: false,
  ...changes,
});

describe('chosenPaletteKey', () => {
  it('is the palette in light mode, dark palette or not', () => {
    expect(chosenPaletteKey(color())).toBe('diva');
    expect(chosenPaletteKey(color({ darkPalette: 'aum' }))).toBe('diva');
  });

  it('is the dark palette in dark mode when one is chosen', () => {
    expect(chosenPaletteKey(color({ isDarkModeEnabled: true, darkPalette: 'aum' }))).toBe('aum');
  });

  it('is the palette in dark mode with none chosen ("same as light")', () => {
    expect(chosenPaletteKey(color({ isDarkModeEnabled: true }))).toBe('diva');
  });
});

describe('effectivePaletteKey', () => {
  it('is the color-vision palette whenever that mode is on', () => {
    expect(effectivePaletteKey(color({ colorVisionMode: 'deutan' }))).toBe('deutan');
    expect(effectivePaletteKey(color({
      colorVisionMode: 'grayscale', isDarkModeEnabled: true, darkPalette: 'aum',
    }))).toBe('grayscale');
  });

  it('is the chosen palette with normal color vision', () => {
    expect(effectivePaletteKey(color({ isDarkModeEnabled: true, darkPalette: 'aum' }))).toBe('aum');
  });
});

describe('palettePathForTheme', () => {
  it('changes the palette in light mode', () => {
    expect(palettePathForTheme(color({ darkPalette: 'aum' }))).toBe('color.colorPalette');
  });

  it('changes the palette in dark mode with no dark palette, so both themes follow', () => {
    expect(palettePathForTheme(color({ isDarkModeEnabled: true }))).toBe('color.colorPalette');
  });

  it('changes the dark palette in dark mode when one is chosen', () => {
    expect(palettePathForTheme(color({ isDarkModeEnabled: true, darkPalette: 'aum' })))
      .toBe('color.darkPalette');
  });
});
