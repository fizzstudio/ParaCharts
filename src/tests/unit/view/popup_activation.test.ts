// POPUP ACTIVATION: popupsOn(), the one check of popup.activation
// (lib/view/popup_activation.ts).
import { describe, it, expect } from 'vitest';
import { popupsOn, type PopupTrigger } from '../../../../lib/view/popup_activation';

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
