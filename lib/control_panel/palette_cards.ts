// PALETTE CARDS: the cards the Colors tab shows for choosing a palette,
// built from the chart's palettes and color settings. Kept apart from the
// Colors tab panel (tab_panels/colors.ts), a Lit component, so the rules
// can be tested on plain data: which cards appear, in what order, with
// what labels and swatches (src/tests/unit/control_panel/
// palette_cards.test.ts). For the same reason, nothing here reads the chart's
// state or the string tables: the panel passes in the palettes, the color
// settings and the localized strings (PaletteCardText).
//
// The order: the built-in palettes, then the author's palette (Brand), then
// the user's own palettes, then the Custom button, which makes a new one.

import { svg } from 'lit';
import { type Palette, USER_PALETTE_PREFIX } from '../common/colors';
import { type ColorConfig } from '../config/config_types';
import { type CardDescriptor } from '../components/settings/card_selector';

/** How many characters of a palette's name its card shows */
export const PALETTE_CARD_LABEL_LENGTH = 12;

/** The key of the Custom button: not a palette's key, so never "chosen" */
export const NEW_PALETTE_KEY = 'new-palette';

/** The settings the cards read: the author's colors and their name */
export type PaletteCardSettings = Pick<ColorConfig,
  'custom1' | 'custom2' | 'custom3' | 'custom4' | 'custom5' | 'custom6' | 'custom7' | 'custom8'
  | 'customPaletteName'>;

/** The localized text the cards use */
export interface PaletteCardText {
  /** The author's palette's name when the author gives none ("brand") */
  brand: string;
  /** The Custom button's tooltip ("Make a palette of your own") */
  newPalette: string;
  /** A user palette's edit button name, with {name} ("edit palette {name}") */
  edit: string;
  /** A built-in palette's name in the controls language (Localization.localizeChoice()) */
  choice: (name: string) => string;
}

// Short labels for palettes whose keys don't fit a card
const SHORT_LABELS: Record<string, string> = {
  'low-vision': 'Low-Vis',
};

/** A built-in palette's card label from its key ('low-vision' → "Low-Vis") */
export function paletteLabel(key: string): string {
  return SHORT_LABELS[key] ?? key.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * A palette's full name, in the controls language if it's a built-in one. The
 * user's own names for their palettes stay as they wrote them, even if one is
 * also a word in the language files ("Warm").
 */
export function paletteTitle(palette: Pick<Palette, 'key' | 'title'>, choice: (name: string) => string): string {
  return palette.key.startsWith(USER_PALETTE_PREFIX) ? palette.title : choice(palette.title);
}

/**
 * BRAND PALETTE: the author's own colors, color.custom1–8, in order ('' for
 * one not set). Chosen with color.colorPalette 'custom' and drawn by
 * Colors._makeCustomPalette().
 */
export function authorColors(color: PaletteCardSettings): string[] {
  return [color.custom1, color.custom2, color.custom3, color.custom4,
    color.custom5, color.custom6, color.custom7, color.custom8];
}

/** Whether the author set any of those colors, so their palette exists */
export function hasBrandPalette(color: PaletteCardSettings): boolean {
  return authorColors(color).some(Boolean);
}

/** The author's palette's name: theirs (customPaletteName), else "Brand" */
export function brandName(color: PaletteCardSettings, text: PaletteCardText): string {
  return color.customPaletteName || paletteLabel(text.brand);
}

/**
 * The palettes a reader can choose from a list, as labels and keys in the
 * same order: every palette but the color-vision ones (those have their
 * own cards), then the author's palette ('custom', under its name) when
 * the author set its colors. The Colors tab's palette dropdown and Color
 * Preference Options' light and dark pickers use it.
 */
export function paletteChoices(
  palettes: readonly Palette[], color: PaletteCardSettings, text: PaletteCardText,
): { labels: string[], keys: string[] } {
  const nonCvd = palettes.filter(p => !p.cvd);
  const brand = hasBrandPalette(color);
  return {
    labels: [...nonCvd.map(p => paletteTitle(p, text.choice)), ...(brand ? [brandName(color, text)] : [])],
    keys: [...nonCvd.map(p => p.key), ...(brand ? ['custom'] : [])],
  };
}

/**
 * Every palette card, by key, in the Colors tab's order. `palettes` is the
 * chart's palette list (Colors.palettes), whose first palette also stands
 * in for any author color left unset, as the chart draws it.
 */
export function paletteCards(
  palettes: readonly Palette[], color: PaletteCardSettings, text: PaletteCardText,
): Record<string, CardDescriptor> {
  const builtIn: Record<string, CardDescriptor> = {};
  const users: Record<string, CardDescriptor> = {};
  // Color-vision palettes are chosen by the color vision cards instead
  for (const palette of palettes.filter(p => !p.cvd)) {
    if (palette.isPattern) {
      // A pattern palette's first four patterns, drawn as swatches
      const p = palette.patterns!;
      builtIn[palette.key] = {
        label: text.choice(paletteLabel(palette.key)),
        title: text.choice(palette.title),
        svgSwatches: svg`
          <svg viewBox="0 0 62 14" xmlns="http://www.w3.org/2000/svg">
            <defs>
              ${p[0].value}${p[1].value}${p[2].value}${p[3].value}
            </defs>
            <rect x="0"  y="0" width="14" height="14" rx="2" fill="url(#Pattern0)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
            <rect x="16" y="0" width="14" height="14" rx="2" fill="url(#Pattern1)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
            <rect x="32" y="0" width="14" height="14" rx="2" fill="url(#Pattern2)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
            <rect x="48" y="0" width="14" height="14" rx="2" fill="url(#Pattern3)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
          </svg>
        `,
      };
      continue;
    }
    const swatches = palette.colors.slice(0, 4).map(c => c.value);
    if (palette.key.startsWith(USER_PALETTE_PREFIX)) {
      // The user's own palettes show the start of their names, and have an
      // edit button
      users[palette.key] = {
        label: palette.title.slice(0, PALETTE_CARD_LABEL_LENGTH),
        title: palette.title,
        swatches,
        editLabel: text.edit.replace('{name}', palette.title),
      };
    } else {
      builtIn[palette.key] = {
        label: text.choice(paletteLabel(palette.key)), title: text.choice(palette.title), swatches,
      };
    }
  }
  // The author's palette, only if it exists. Its first four colors, as the
  // other cards show; one the author left unset is the first palette's.
  const brand: Record<string, CardDescriptor> = {};
  if (hasBrandPalette(color)) {
    const fallback = palettes[0].colors;
    const name = brandName(color, text);
    brand['custom'] = {
      label: name.slice(0, PALETTE_CARD_LABEL_LENGTH),
      title: name,
      swatches: authorColors(color).slice(0, 4).map((c, i) => c || fallback[i].value),
    };
  }
  // Last, Custom: not a palette but a button that makes one (the Custom
  // Palette dialog), with placeholder swatches, since it has no colors
  const PLACEHOLDER = '#ccc';
  const newPalette: CardDescriptor = {
    label: text.choice('Custom'),
    title: text.newPalette,
    swatches: [PLACEHOLDER, PLACEHOLDER, PLACEHOLDER, PLACEHOLDER],
    isAction: true,
  };
  // Spread in order: an object keeps its keys in insertion order (none of
  // these keys is an array index)
  return { ...builtIn, ...brand, ...users, [NEW_PALETTE_KEY]: newPalette };
}
