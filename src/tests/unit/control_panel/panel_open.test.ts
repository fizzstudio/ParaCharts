// CONTROL PANEL STARTS OPEN (lib/control_panel/panel_open.ts): the panel
// follows controlPanel.isControlPanelDefaultOpen when it arrives or changes,
// unless the reader has opened or closed it themselves
import { describe, it, expect } from 'vitest';
import { followDefaultOpen } from '../../../../lib/control_panel/panel_open';

describe('followDefaultOpen', () => {
  it('opens or closes to match the setting the first time', () => {
    expect(followDefaultOpen({ open: false, applied: undefined }, true)).toEqual({ open: true, applied: true });
    expect(followDefaultOpen({ open: true, applied: undefined }, false)).toEqual({ open: false, applied: false });
  });

  it('follows a default that arrives later, such as the page\'s config', () => {
    expect(followDefaultOpen({ open: false, applied: false }, true)).toEqual({ open: true, applied: true });
  });

  it('keeps the reader\'s own choice when the default changes', () => {
    // The reader opened it; the default turns to closed
    expect(followDefaultOpen({ open: true, applied: false }, false)).toEqual({ open: true, applied: false });
    expect(followDefaultOpen({ open: true, applied: false }, true)).toEqual({ open: true, applied: true });
    // The reader closed it; the default turns to open
    expect(followDefaultOpen({ open: false, applied: true }, false)).toEqual({ open: false, applied: false });
  });

  it('changes nothing when the default is the same', () => {
    const state = { open: false, applied: true };
    expect(followDefaultOpen(state, true)).toBe(state);
  });
});
