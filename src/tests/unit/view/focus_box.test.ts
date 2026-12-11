// FOCUS BOX (lib/view/layers/focus/focus_layer.ts): whether the focused data
// point's focus box is drawn, and whether focus is inside the chart (where
// Minimal mode hides its outline around the chart, the visited highlight
// showing focus instead).
import { describe, it, expect } from 'vitest';
import { isFocusBoxShown, isFocusInsideChart } from '../../../../lib/view/layers/focus/focus_layer';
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

describe('isFocusInsideChart', () => {
  it('is true on a point, chord, series or sequence', () => {
    for (const type of ['datapoint', 'chord', 'series', 'sequence']) {
      expect(isFocusInsideChart(type)).toBe(true);
    }
  });

  it("is false at the chart's top level, or before there's a cursor", () => {
    expect(isFocusInsideChart('top')).toBe(false);
    expect(isFocusInsideChart(undefined)).toBe(false);
  });
});
