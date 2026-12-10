// POPUP ACTIVATION: popupsOn(), the one check of popup.activation, and
// pointerCrosshairOn() (lib/view/popup_activation.ts).
import { describe, it, expect } from 'vitest';
import { popupsOn, pointerCrosshairOn, type PopupTrigger } from '../../../../lib/view/popup_activation';

const TRIGGERS: PopupTrigger[] = ['onHover', 'onFocus', 'onSelect'];
// Only popup.activation is read, so a small object stands in for the config
const config = (activation: PopupTrigger) => ({ popup: { activation } });

describe('popupsOn', () => {
  it('is true only for the trigger that is set', () => {
    // Every pair of (setting, input asked about): 9 cases
    for (const set of TRIGGERS) {
      for (const asked of TRIGGERS) {
        expect(popupsOn(config(set), asked)).toBe(set === asked);
      }
    }
  });
});

describe('pointerCrosshairOn', () => {
  // The three settings it reads, as a small object
  const settings = (activation: PopupTrigger, isShowPopups: boolean, isShown: boolean) =>
    ({ popup: { activation }, chart: { isShowPopups }, crosshair: { isShown } });

  it('is false whenever the crosshair is off', () => {
    for (const activation of TRIGGERS) {
      expect(pointerCrosshairOn(settings(activation, true, false))).toBe(false);
      expect(pointerCrosshairOn(settings(activation, false, false))).toBe(false);
    }
  });

  it('is false in focus mode with popups on, so only the keyboard\'s crosshair shows', () => {
    expect(pointerCrosshairOn(settings('onFocus', true, true))).toBe(false);
  });

  it('is true in hover and selection modes', () => {
    expect(pointerCrosshairOn(settings('onHover', true, true))).toBe(true);
    expect(pointerCrosshairOn(settings('onSelect', true, true))).toBe(true);
  });

  it('is true with popups off, whatever the popup mode', () => {
    // The crosshair is then a tool of its own, not part of any popups
    for (const activation of TRIGGERS) {
      expect(pointerCrosshairOn(settings(activation, false, true))).toBe(true);
    }
  });
});
