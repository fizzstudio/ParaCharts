// KEYBOARD PRESETS: ready-made key changes for screen reader users, one per
// screen reader (its platform comes with it: JAWS and NVDA on Windows,
// VoiceOver on a Mac). Applying one is like the user changing those keys
// themselves: it becomes their saved key changes (the overlay on the
// ParaCharts defaults), so the changed actions are marked, the defaults
// show as reset buttons, and Reset to defaults undoes it. Presets add keys;
// a key a preset adds is taken from any action that had it.

import { type ActionMap, type ActionArgumentMap } from './action_map';
import { type KeyBinding, type KeymapOverlay } from './keymap_manager';
import { normalizeKeyId } from './key_combo';

/** The presets, in the order they're offered */
export const KEYMAP_PRESETS = ['jaws', 'nvda', 'voiceover'] as const;
export type KeymapPreset = typeof KEYMAP_PRESETS[number];

/** Keys a preset adds, by action */
type PresetKeys = Partial<Record<string, KeyBinding[]>>;

// The arguments of a move key, e.g. dir('left')
const dir = (direction: string): ActionArgumentMap => ({ direction });

// Control+Alt+arrows move by table cell in JAWS, NVDA and Narrator, and
// Control+Alt+Home/End go to the first and last cell (confirmed for JAWS)
const TABLE_CELL_KEYS: PresetKeys = {
  move: [
    { keyID: 'Ctrl+Alt+arrowleft', args: dir('left') },
    { keyID: 'Ctrl+Alt+arrowright', args: dir('right') },
    { keyID: 'Ctrl+Alt+arrowup', args: dir('up') },
    { keyID: 'Ctrl+Alt+arrowdown', args: dir('down') },
  ],
  goFirst: ['Ctrl+Alt+home'],
  goLast: ['Ctrl+Alt+end'],
};

// The keys each preset adds
const PRESETS: Record<KeymapPreset, PresetKeys> = {
  jaws: TABLE_CELL_KEYS,
  nvda: TABLE_CELL_KEYS,
  // VO+arrows belong to VoiceOver, and the defaults don't use
  // Control+Option. On a Mac: Command+Left/Right, the start and end of a
  // line, for the first and last point, and with Shift to play.
  voiceover: {
    goFirst: ['Meta+arrowleft'],
    goLast: ['Meta+arrowright'],
    playLeft: ['Meta+Shift+arrowleft'],
    playRight: ['Meta+Shift+arrowright'],
  },
};

// A binding's key in its standard spelling, for comparing
const keyOf = (binding: KeyBinding) => normalizeKeyId(typeof binding === 'string' ? binding : binding.keyID);

/**
 * A preset as key changes over the given defaults: every action whose keys
 * it changes, with its whole new list (the defaults plus the preset's keys,
 * without keys the preset gives to another action)
 */
export function presetOverlay(defaults: ActionMap, preset: KeymapPreset): KeymapOverlay {
  // Each touched action's new list: a copy of its defaults, made the first
  // time it's needed, so the defaults themselves are never changed
  const lists = new Map<string, KeyBinding[]>();
  const listOf = (action: string) => {
    if (!lists.has(action)) {
      lists.set(action, [...(defaults[action as keyof ActionMap]?.hotkeys ?? []) as KeyBinding[]]);
    }
    return lists.get(action)!;
  };
  for (const [action, bindings] of Object.entries(PRESETS[preset])) {
    // An action these defaults don't have is skipped
    if (!(action in defaults) || !bindings) continue;
    for (const binding of bindings) {
      const keyId = keyOf(binding);
      if (!keyId) continue;
      // Take the key from any action that has it
      for (const other of Object.keys(defaults)) {
        if (listOf(other).some(b => keyOf(b) === keyId)) {
          lists.set(other, listOf(other).filter(b => keyOf(b) !== keyId));
        }
      }
      listOf(action).push(binding);
    }
  }
  // Only the actions that changed
  // (their keys compared in order; an action that only lost a key counts)
  const overlay: KeymapOverlay = {};
  for (const [action, list] of lists) {
    const before = (defaults[action as keyof ActionMap]?.hotkeys ?? []) as KeyBinding[];
    if (JSON.stringify(list.map(keyOf)) !== JSON.stringify(before.map(keyOf))) overlay[action] = list;
  }
  return overlay;
}
