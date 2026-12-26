// PALETTE CARDS: the Colors tab's palette cards (lib/control_panel/
// palette_cards.ts), built from plain palettes and color settings: which
// cards appear, in what order, and with what labels and swatches.
import { describe, it, expect } from 'vitest';
import {
  paletteCards, paletteChoices, brandName, hasBrandPalette, NEW_PALETTE_KEY,
  type PaletteCardSettings, type PaletteCardText,
} from '../../../../lib/control_panel/palette_cards';
import { type Palette } from '../../../../lib/common/colors';

const text: PaletteCardText = {
  brand: 'brand', newPalette: 'Make a palette of your own', edit: 'edit palette {name}',
  choice: name => name,
};

// A palette of these color values, each named, as Colors.palettes holds them
function palette(key: string, title: string, values: string[], extra: Partial<Palette> = {}): Palette {
  return { key, title, colors: values.map((value, i) => ({ value, name: `${key}-${i}` })), ...extra };
}

const DIVA = palette('diva', 'Diva', ['#111', '#222', '#333', '#444', '#555']);
const WARM = palette('warm', 'Warm', ['#a00', '#b00', '#c00', '#d00']);
const DEUTAN = palette('deutan', 'Deutan', ['#00a', '#00b', '#00c', '#00d'], { cvd: true });
const USERS = palette('user-1', 'Ocean colors for the report', ['#036', '#088', '#0aa', '#0cc']);

// No author colors, unless given
function settings(colors: Partial<PaletteCardSettings> = {}): PaletteCardSettings {
  return {
    custom1: '', custom2: '', custom3: '', custom4: '',
    custom5: '', custom6: '', custom7: '', custom8: '',
    customPaletteName: '', ...colors,
  };
}

describe('paletteCards', () => {
  it('without author colors: built-in, then the user\'s, then the Custom button; no Brand card', () => {
    const cards = paletteCards([DIVA, WARM, DEUTAN, USERS], settings(), text);
    // Color-vision palettes are left out (they have their own cards)
    expect(Object.keys(cards)).toEqual(['diva', 'warm', 'user-1', NEW_PALETTE_KEY]);
    expect(cards[NEW_PALETTE_KEY]).toMatchObject({ isAction: true, title: 'Make a palette of your own' });
  });

  it('with author colors, puts Brand between the built-in palettes and the user\'s', () => {
    const cards = paletteCards([DIVA, WARM, USERS], settings({ custom1: '#f00', custom2: '#0f0' }), text);
    expect(Object.keys(cards)).toEqual(['diva', 'warm', 'custom', 'user-1', NEW_PALETTE_KEY]);
    // An unset author color is drawn from the first palette, as the chart draws it
    expect(cards['custom']).toMatchObject({
      label: 'Brand', title: 'Brand', swatches: ['#f00', '#0f0', '#333', '#444'],
    });
  });

  it('names the Brand card with the author\'s name, cut to fit the card', () => {
    const color = settings({ custom1: '#f00', customPaletteName: 'Fizz Studio Colors' });
    const cards = paletteCards([DIVA], color, text);
    expect(cards['custom']).toMatchObject({ label: 'Fizz Studio ', title: 'Fizz Studio Colors' });
  });

  it('gives the user\'s palettes a shortened label and an edit button', () => {
    const cards = paletteCards([DIVA, USERS], settings(), text);
    expect(cards['user-1']).toMatchObject({
      label: 'Ocean colors', title: 'Ocean colors for the report',
      editLabel: 'edit palette Ocean colors for the report',
    });
    expect(cards['diva'].editLabel).toBeUndefined();
  });

  it('labels built-in palettes from their keys, with short labels where needed', () => {
    const lowVision = palette('low-vision', 'Low vision', ['#000', '#111', '#222', '#333']);
    const cards = paletteCards([DIVA, lowVision], settings(), text);
    expect(cards['diva'].label).toBe('Diva');
    expect(cards['low-vision'].label).toBe('Low-Vis');
  });
});

describe('palette names in another language', () => {
  const german: PaletteCardText = { ...text, choice: name => ({ Warm: 'Warme Farben', Custom: 'Eigene' })[name] ?? name };

  it('translates built-in palettes and the Custom button, not the user\'s own names', () => {
    const mine = palette('user-1', 'Warm', ['#036', '#088', '#0aa', '#0cc']);
    const cards = paletteCards([DIVA, WARM, mine], settings(), german);
    expect(cards['warm']).toMatchObject({ label: 'Warme Farben', title: 'Warme Farben' });
    expect(cards['diva'].label).toBe('Diva');
    expect(cards['user-1']).toMatchObject({ label: 'Warm', title: 'Warm' });
    expect(cards[NEW_PALETTE_KEY].label).toBe('Eigene');
    expect(paletteChoices([DIVA, WARM, mine], settings(), german).labels).toEqual(['Diva', 'Warme Farben', 'Warm']);
  });
});

describe('the author\'s palette', () => {
  it('exists only with at least one author color', () => {
    expect(hasBrandPalette(settings())).toBe(false);
    expect(hasBrandPalette(settings({ custom8: '#123' }))).toBe(true);
  });

  it('is called "Brand", in the strings\' language, unless the author names it', () => {
    expect(brandName(settings(), text)).toBe('Brand');
    expect(brandName(settings(), { ...text, brand: 'ブランド' })).toBe('ブランド');
    expect(brandName(settings({ customPaletteName: 'Acme' }), text)).toBe('Acme');
  });
});

// The list the Colors tab's dropdown and Color Preference Options' light
// and dark pickers offer
describe('paletteChoices', () => {
  it('lists every palette but the color-vision ones, user palettes included', () => {
    const { labels, keys } = paletteChoices([DIVA, DEUTAN, WARM, USERS], settings(), text);
    expect(keys).toEqual(['diva', 'warm', 'user-1']);
    expect(labels).toEqual(['Diva', 'Warm', 'Ocean colors for the report']);
  });

  it('adds the author\'s palette last, under its name, when the author set its colors', () => {
    const { labels, keys } = paletteChoices([DIVA], settings({ custom1: '#123', customPaletteName: 'Acme' }), text);
    expect(keys).toEqual(['diva', 'custom']);
    expect(labels).toEqual(['Diva', 'Acme']);
  });
});
