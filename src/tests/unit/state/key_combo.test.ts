import { describe, it, expect, vi } from 'vitest';
import {
  normalizeKeyId, keyIdFromEvent, splitKeyId, formatKeyId, typedCharacter, physicalCode,
} from '../../../../lib/state/key_combo';
import { actionMap } from '../../../../lib/state/action_map';
import en from '../../../../lib/assets/locales/en.json' with { type: 'json' };

// Key names from the English locale, as formatKeyId looks them up
const keyNames = (en as any).en.keys as Record<string, string>;
const lookup = (name: string) => keyNames[name];

// A key press as the browser reports it
function press(key: string, code: string, mods: Partial<Record<'alt' | 'ctrl' | 'shift' | 'meta', boolean>> = {},
  extra: KeyboardEventInit = {}) {
  return new KeyboardEvent('keydown', {
    key, code, altKey: mods.alt, ctrlKey: mods.ctrl, shiftKey: mods.shift, metaKey: mods.meta, ...extra,
  });
}

describe('normalizeKeyId', () => {
  it('orders modifiers Alt, Ctrl, Shift, Meta and lowercases the key', () => {
    expect(normalizeKeyId('Shift+Alt+ArrowLeft')).toBe('Alt+Shift+arrowleft');
    expect(normalizeKeyId('meta+ctrl+K')).toBe('Ctrl+Meta+k');
  });

  it('accepts modifier and key aliases', () => {
    expect(normalizeKeyId('cmd+option+esc')).toBe('Alt+Meta+escape');
    expect(normalizeKeyId('⌘+⇧+left')).toBe('Shift+Meta+arrowleft');
    expect(normalizeKeyId('control+return')).toBe('Ctrl+enter');
    expect(normalizeKeyId('space')).toBe(' ');
  });

  it('keeps the space bar, alone and with modifiers', () => {
    expect(normalizeKeyId(' ')).toBe(' ');
    expect(normalizeKeyId('Shift+ ')).toBe('Shift+ ');
  });

  it('writes US shifted characters as Shift plus their key', () => {
    expect(normalizeKeyId('Shift+{')).toBe('Shift+[');
    expect(normalizeKeyId('}')).toBe('Shift+]');
    expect(normalizeKeyId('?')).toBe('Shift+/');
    expect(normalizeKeyId('Ctrl++')).toBe('Ctrl+Shift+=');
  });

  it('accepts a modifier on its own', () => {
    expect(normalizeKeyId('Ctrl')).toBe('Ctrl');
    expect(normalizeKeyId('control')).toBe('Ctrl');
    expect(normalizeKeyId('Shift+Ctrl')).toBe('Ctrl+Shift');
  });

  it('rejects what it can\'t read', () => {
    expect(normalizeKeyId('')).toBeNull();
    expect(normalizeKeyId('Hyper+a')).toBeNull();
    expect(normalizeKeyId('Ctrl+')).toBeNull();
  });

  it('reads every key in the default key map', () => {
    for (const [action, info] of Object.entries(actionMap)) {
      for (const hotkey of info.hotkeys) {
        const id = typeof hotkey === 'string' ? hotkey : hotkey.keyID;
        expect(normalizeKeyId(id), `${action}: '${id}'`).not.toBeNull();
      }
    }
  });
});

describe('keyIdFromEvent', () => {
  it('reads letters by the letter typed, with Shift', () => {
    expect(keyIdFromEvent(press('s', 'KeyS'))).toBe('s');
    expect(keyIdFromEvent(press('G', 'KeyG', { shift: true }))).toBe('Shift+g');
    // AZERTY: the key where QWERTY has Q types A
    expect(keyIdFromEvent(press('a', 'KeyQ'))).toBe('a');
  });

  it('reads a letter by position when the key doesn\'t type a Latin letter', () => {
    // macOS Option+S types ß
    expect(keyIdFromEvent(press('ß', 'KeyS', { alt: true }))).toBe('Alt+s');
    // Cyrillic layout
    expect(keyIdFromEvent(press('ы', 'KeyS'))).toBe('s');
  });

  it('reads punctuation and digits by position, whatever they type', () => {
    // German layout: the key right of P types ü
    expect(keyIdFromEvent(press('ü', 'BracketLeft'))).toBe('[');
    // Shift doesn't change the key: Shift+[ types { on a US keyboard
    expect(keyIdFromEvent(press('{', 'BracketLeft', { shift: true }))).toBe('Shift+[');
    // AZERTY: the 1 key types & unshifted
    expect(keyIdFromEvent(press('&', 'Digit1'))).toBe('1');
    expect(keyIdFromEvent(press(';', 'Semicolon'))).toBe(';');
  });

  it('reads the space bar and named keys', () => {
    expect(keyIdFromEvent(press(' ', 'Space'))).toBe(' ');
    expect(keyIdFromEvent(press(' ', 'Space', { shift: true }))).toBe('Shift+ ');
    expect(keyIdFromEvent(press('ArrowLeft', 'ArrowLeft', { alt: true, shift: true }))).toBe('Alt+Shift+arrowleft');
    expect(keyIdFromEvent(press('Home', 'Home', { shift: true }))).toBe('Shift+home');
    expect(keyIdFromEvent(press('Escape', 'Escape'))).toBe('escape');
  });

  it('reads a modifier pressed on its own', () => {
    expect(keyIdFromEvent(press('Control', 'ControlLeft', { ctrl: true }))).toBe('Ctrl');
    expect(keyIdFromEvent(press('Meta', 'MetaLeft', { meta: true }))).toBe('Meta');
  });

  it('reads a synthetic event without a position by its character', () => {
    expect(keyIdFromEvent(press('}', '', { shift: true }))).toBe('Shift+]');
    expect(keyIdFromEvent(press('q', ''))).toBe('q');
  });

  it('drops AltGr (Windows Ctrl+Alt with AltGraph) but keeps Option', () => {
    // A constructed event can't report AltGraph, so getModifierState is
    // replaced
    const altGr = press('ł', 'KeyL', { ctrl: true, alt: true });
    Object.defineProperty(altGr, 'getModifierState', { value: (k: string) => k === 'AltGraph' });
    expect(keyIdFromEvent(altGr)).toBe('l');
    const option = press('ArrowLeft', 'ArrowLeft', { alt: true });
    Object.defineProperty(option, 'getModifierState', { value: (k: string) => k === 'AltGraph' || k === 'Alt' });
    expect(keyIdFromEvent(option)).toBe('Alt+arrowleft');
  });

  it('ignores presses while an input method is composing', () => {
    expect(keyIdFromEvent(press('a', 'KeyA', {}, { isComposing: true }))).toBeNull();
  });

  it('produces key IDs the default key map uses', () => {
    expect(keyIdFromEvent(press('{', 'BracketLeft', { shift: true }))).toBe(
      normalizeKeyId(actionMap.goTotalMinimum.hotkeys[0] as string));
    expect(keyIdFromEvent(press('Control', 'ControlLeft', { ctrl: true }))).toBe(
      normalizeKeyId(actionMap.shutUp.hotkeys[0] as string));
  });
});

describe('splitKeyId', () => {
  it('separates modifiers and key', () => {
    expect(splitKeyId('Alt+Shift+arrowleft')).toEqual({ mods: ['Alt', 'Shift'], key: 'arrowleft' });
    expect(splitKeyId('Shift+ ')).toEqual({ mods: ['Shift'], key: ' ' });
    expect(splitKeyId(' ')).toEqual({ mods: [], key: ' ' });
    expect(splitKeyId('Ctrl')).toEqual({ mods: ['Ctrl'], key: '' });
  });
});

describe('formatKeyId', () => {
  it('spells out keys, with Windows modifier names', () => {
    expect(formatKeyId('Alt+Shift+arrowleft', lookup, false)).toBe('Alt+Shift+Left Arrow');
    expect(formatKeyId('Ctrl+Shift+v', lookup, false)).toBe('Ctrl+Shift+V');
    expect(formatKeyId('Shift+ ', lookup, false)).toBe('Shift+Space');
    expect(formatKeyId('Ctrl', lookup, false)).toBe('Ctrl');
    expect(formatKeyId('Shift+[', lookup, false)).toBe('Shift+[');
  });

  it('names punctuation when spoken, for screen readers', () => {
    expect(formatKeyId('Shift+[', lookup, false, true)).toBe('Shift+left bracket');
    expect(formatKeyId(';', lookup, false, true)).toBe('semicolon');
    expect(formatKeyId('1', lookup, false, true)).toBe('1');
    expect(formatKeyId('Shift+[', lookup, false)).toBe('Shift+[');
  });

  it('uses Mac modifier names, in Control, Option, Shift, Command order', () => {
    expect(formatKeyId('Alt+Shift+arrowleft', lookup, true)).toBe('Option+Shift+Left Arrow');
    expect(formatKeyId('Alt+Ctrl+Shift+Meta+k', lookup, true)).toBe('Control+Option+Shift+Command+K');
  });

  it('calls Meta the Windows key on Windows, and Meta elsewhere', () => {
    // The platform is read from navigator on each call, so a stand-in
    // navigator picks it
    vi.stubGlobal('navigator', { platform: 'Win32' });
    try {
      expect(formatKeyId('Meta+k', lookup, false)).toBe('Windows+K');
      expect(formatKeyId('Ctrl+Shift+v', lookup, false)).toBe('Ctrl+Shift+V');
    } finally {
      vi.unstubAllGlobals();
    }
    vi.stubGlobal('navigator', { platform: 'Linux x86_64' });
    try {
      expect(formatKeyId('Meta+k', lookup, false)).toBe('Meta+K');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('typedCharacter', () => {
  const german = new Map([['BracketLeft', 'ü'], ['Semicolon', 'ö']]);

  it('shows what a positional key types on the user\'s keyboard', () => {
    expect(typedCharacter('Shift+[', german)).toBe('ü');
    expect(typedCharacter(';', german)).toBe('ö');
  });

  it('falls back to the US character without a layout map', () => {
    expect(typedCharacter('[', null)).toBe('[');
  });

  it('has nothing for keys matched by letter or name, or the space bar', () => {
    expect(typedCharacter('s', german)).toBeUndefined();
    expect(typedCharacter('arrowleft', german)).toBeUndefined();
    expect(typedCharacter(' ', german)).toBeUndefined();
    expect(physicalCode(']')).toBe('BracketRight');
  });
});
