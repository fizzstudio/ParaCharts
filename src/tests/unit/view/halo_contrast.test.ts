// HALO CONTRAST: Minimal mode's default halo opacity (ui.minimal.haloOpacity)
// is the lowest, in the slider's 0.05 steps, at which the halo around a
// visited point still meets the chart's data color checks (WCAG non-text
// 3:1 and APCA spot Lc 30, as muted_palettes.test.ts checks the colors
// themselves) for every color of the mode's palettes: Om on white, and Aum,
// its dark set, on the dark background. The halo is the series color at that
// opacity over the background, mixed per channel as the browser composites
// it. If a palette color or the default changes, this says whether the
// default is still enough, and still the lowest.
import { describe, it, expect } from 'vitest';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';
import { checkContrast, cssColorToHex } from '../../../../lib/common/contrast';
import { defaultConfig } from '../../../../lib/config/config_defaults';
// The halo as drawn: the series color at the opacity over the background
import { blendOver } from '../../../../lib/view/highlight_contrast';

const palettes = new ParaState(new GlobalState({}), {}).colors.palettes;
// The same backgrounds as muted_palettes.test.ts
const backgrounds = { 'om': '#ffffff', 'aum': '#0a0a0a' };
const defaultOpacity = defaultConfig.ui.minimal.haloOpacity;
// The slider's step (ui/minimal.json)
const STEP = 0.05;

// The palette's series colors (the last is the visit color, not a series
// color) whose halo fails the checks at this opacity
function failing(key: string, opacity: number): string[] {
  const background = backgrounds[key as keyof typeof backgrounds];
  return palettes.find(p => p.key === key)!.colors.slice(0, -1)
    .filter(color => {
      const halo = blendOver(cssColorToHex(color.value)!, background, opacity);
      const result = checkContrast(halo, background, 'non-text', 'spot');
      return !(result.wcag.AA && result.apca.pass);
    })
    .map(color => color.name);
}

describe("Minimal mode's halo opacity", () => {
  it('is enough for every Om and Aum color', () => {
    for (const key of Object.keys(backgrounds)) {
      expect(failing(key, defaultOpacity), key).toEqual([]);
    }
  });

  it('is the lowest that is enough: one step less fails for some color', () => {
    const lower = Math.round((defaultOpacity - STEP) * 100) / 100;
    const anyFailing = Object.keys(backgrounds).some(key => failing(key, lower).length > 0);
    expect(anyFailing).toBe(true);
  });
});
