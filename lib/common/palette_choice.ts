// PALETTE CHOICE: which palette the chart draws with, and which setting a
// palette choice changes, now that dark mode can have a palette of its own
// (color.darkPalette, chosen in Color Preference Options). Kept apart from
// Colors so the rules can be tested on plain settings.
//
// color.colorPalette is the palette, used in light mode, and in dark mode
// too unless a dark palette is chosen; color.darkPalette '' means "same as
// light". So a reader who never picks a dark palette sees no change.

import { type ColorConfig } from '../config/config_types';

/** The settings these rules read */
export type PaletteChoiceSettings = Pick<ColorConfig,
  'colorVisionMode' | 'colorPalette' | 'darkPalette' | 'isDarkModeEnabled'>;

/**
 * The palette chosen for the theme showing, color vision aside: the dark
 * palette when dark mode is on and one is chosen, else the palette.
 */
export function chosenPaletteKey(color: PaletteChoiceSettings): string {
  return color.isDarkModeEnabled && color.darkPalette ? color.darkPalette : color.colorPalette;
}

/**
 * The palette the chart draws with: the color-vision palette (deutan,
 * protan, tritan, grayscale) when that mode isn't 'normal', else the one
 * chosen for the theme showing (chosenPaletteKey()).
 */
export function effectivePaletteKey(color: PaletteChoiceSettings): string {
  return color.colorVisionMode === 'normal' ? chosenPaletteKey(color) : color.colorVisionMode;
}

/**
 * The setting a palette choice on the Colors tab (or a new palette of the
 * reader's) changes: the dark palette when dark mode is on and one is
 * chosen, else the palette, which then serves both themes, as it always
 * has.
 */
export function palettePathForTheme(
  color: PaletteChoiceSettings,
): 'color.darkPalette' | 'color.colorPalette' {
  return color.isDarkModeEnabled && color.darkPalette ? 'color.darkPalette' : 'color.colorPalette';
}
