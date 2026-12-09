// FOCUS BOX (lib/view/layers/focus/focus_layer.ts): whether the focused data
// point's focus box is drawn. Minimal mode hides the chart's own focus ring
// while it is, so exactly one focus indicator shows.
import { describe, it, expect } from 'vitest';
import { isFocusBoxShown } from '../../../../lib/view/layers/focus/focus_layer';
import type { ParaState } from '../../../../lib/state/parastate';

// A stand-in with only what isFocusBoxShown() reads
function state(shouldDrawFocusRing: boolean, isFocusRingEnabled: boolean, isLowVisionModeEnabled = false) {
  return {
    chartInfo: { shouldDrawFocusRing },
    config: { ui: { isFocusRingEnabled, isLowVisionModeEnabled } },
  } as unknown as ParaState;
}

describe('isFocusBoxShown', () => {
  it('shows the box when something in the chart is focused and the focus ring is on', () => {
    expect(isFocusBoxShown(state(true, true))).toBe(true);
  });

  it('shows none with nothing in the chart focused', () => {
    expect(isFocusBoxShown(state(false, true))).toBe(false);
  });

  it('shows none with the focus ring off, except in low-vision mode', () => {
    expect(isFocusBoxShown(state(true, false))).toBe(false);
    expect(isFocusBoxShown(state(true, false, true))).toBe(true);
  });
});
