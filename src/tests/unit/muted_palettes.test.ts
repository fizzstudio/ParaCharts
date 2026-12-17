// MUTED PALETTES, Om and its dark set Aum (Minimal mode,
// lib/common/colors.ts): every series color meets the chart's own data color
// checks against the background it's for, WCAG non-text 3:1 and APCA spot
// Lc 30, as UserPreferenceManager checks them, so a later edit to a color
// can't quietly break that.
import { describe, it, expect } from 'vitest';
import { ParaState } from '../../../lib/state/parastate';
import { GlobalState } from '../../../lib/state';
import { checkContrast, cssColorToHex } from '../../../lib/common/contrast';

const palettes = new ParaState(new GlobalState({}), {}).colors.palettes;
// White, and the chart's dark background at normal contrast
// (UserPreferenceManager._computeBackgroundOklch(true, 0.6): L 4%)
const backgrounds = { 'om': '#ffffff', 'aum': '#0a0a0a' };

describe('muted palettes', () => {
  for (const [key, background] of Object.entries(backgrounds)) {
    it(`${key}: every series color meets the contrast checks on ${background}`, () => {
      const palette = palettes.find(p => p.key === key)!;
      expect(palette).toBeDefined();
      // The last color is the visited-point color, not a series color
      const series = palette.colors.slice(0, -1);
      expect(series).toHaveLength(8);
      for (const color of series) {
        const result = checkContrast(cssColorToHex(color.value)!, background, 'non-text', 'spot');
        expect(result.wcag.AA, `${color.name} WCAG ${result.wcag.ratio.toFixed(2)}:1`).toBe(true);
        expect(result.apca.pass, `${color.name} APCA Lc ${result.apca.lc.toFixed(1)}`).toBe(true);
      }
    });
  }

  it('has the same colors, in the same order, in both', () => {
    const names = (key: string) => palettes.find(p => p.key === key)!.colors.map(c => c.name);
    expect(names('aum')).toEqual(names('om'));
  });
});
