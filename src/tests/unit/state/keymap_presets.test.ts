import { describe, it, expect } from 'vitest';
import { presetOverlay, KEYMAP_PRESETS } from '../../../../lib/state/keymap_presets';
import { actionMap, type ActionMap } from '../../../../lib/state/action_map';
import { normalizeKeyId } from '../../../../lib/state/key_combo';
import { type KeyBinding } from '../../../../lib/state/keymap_manager';

// A preset list's keys, normalized, in order (arguments dropped)
const keysOf = (list: KeyBinding[] | undefined) =>
  (list ?? []).map(b => normalizeKeyId(typeof b === 'string' ? b : b.keyID));

describe('keyboard presets', () => {
  it('are JAWS, NVDA and VoiceOver', () => {
    expect([...KEYMAP_PRESETS]).toEqual(['jaws', 'nvda', 'voiceover']);
  });

  it('add table-cell keys for JAWS and NVDA, with their directions, keeping the defaults', () => {
    for (const preset of ['jaws', 'nvda'] as const) {
      const overlay = presetOverlay(actionMap, preset);
      expect(Object.keys(overlay).sort()).toEqual(['goFirst', 'goLast', 'move']);
      expect(overlay.move).toContainEqual({ keyID: 'Ctrl+Alt+arrowleft', args: { direction: 'left' } });
      expect(overlay.move).toContainEqual({ keyID: 'arrowleft', args: { direction: 'left' } });
      expect(keysOf(overlay.goFirst)).toEqual(['home', ';', 'Alt+Ctrl+home']);
      expect(keysOf(overlay.goLast)).toEqual(['end', "'", 'Alt+Ctrl+end']);
    }
  });

  it("add the Mac's Command+arrows for VoiceOver", () => {
    const overlay = presetOverlay(actionMap, 'voiceover');
    expect(Object.keys(overlay).sort()).toEqual(['goFirst', 'goLast', 'playLeft', 'playRight']);
    expect(keysOf(overlay.goFirst)).toEqual(['home', ';', 'Meta+arrowleft']);
    expect(keysOf(overlay.playRight)).toEqual(['Shift+end', 'Shift+Meta+arrowright']);
  });

  it('never change the defaults they start from', () => {
    const before = JSON.stringify(actionMap);
    for (const preset of KEYMAP_PRESETS) presetOverlay(actionMap, preset);
    expect(JSON.stringify(actionMap)).toBe(before);
  });

  it('take a key they add from any action that had it', () => {
    // No default uses Ctrl+Alt+Home, so one is given to dark mode here
    const defaults = { ...actionMap, toggleDarkMode: { ...actionMap.toggleDarkMode, hotkeys: ['k', 'Ctrl+Alt+home'] } } as ActionMap;
    const overlay = presetOverlay(defaults, 'jaws');
    expect(keysOf(overlay.toggleDarkMode)).toEqual(['k']);
    expect(keysOf(overlay.goFirst)).toContain('Alt+Ctrl+home');
  });
});
