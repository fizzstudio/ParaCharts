// KEY COMBINATIONS: the key IDs the key map uses (action_map.json,
// KeymapManager), how a KeyboardEvent becomes one, and how one is shown to
// people. Ideas from hotkeys.js (MIT), not its code.
//
// A key ID is any modifiers, in the order Alt, Ctrl, Shift, Meta, then the
// key, joined by "+": "Alt+Shift+arrowleft", "Ctrl+Shift+v", "[", " " (the
// space bar). A modifier on its own is a key ID too ("Ctrl").
//
// Which key was pressed:
// - Digits, punctuation and the space bar are matched by their position on
//   the keyboard (event.code), named by the character that position types on
//   a US keyboard. So "[" is the key right of P on any layout, even where it
//   types "ü", and Shift doesn't change it ("Shift+[", never "{").
// - Letters are matched by the letter typed, so a mnemonic like S for
//   sonification follows the user's layout. When the key doesn't type a Latin
//   letter (macOS Option+S types "ß"; Cyrillic and Greek layouts), the
//   letter's position is used instead.
// - Every other key (arrows, Home, Enter, Escape, F1…) by its name
//   (event.key), which doesn't depend on the layout.

/** The modifiers, in the order a key ID lists them */
export const MODIFIERS = ['Alt', 'Ctrl', 'Shift', 'Meta'] as const;
/** @internal */
export type Modifier = typeof MODIFIERS[number];

// Positions matched physically, and the character each types on a US keyboard
const CODE_TO_KEY: Record<string, string> = {
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.',
  Slash: '/', Space: ' ',
  Digit0: '0', Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4',
  Digit5: '5', Digit6: '6', Digit7: '7', Digit8: '8', Digit9: '9',
};
// And back: the position for each of those characters
const KEY_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(CODE_TO_KEY).map(([code, key]) => [key, code]));

// A US keyboard's shifted characters, by the key that types them, so a key
// ID written "Shift+{" means Shift+[
const SHIFTED: Record<string, string> = {
  '~': '`', '_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';',
  '"': "'", '<': ',', '>': '.', '?': '/', '!': '1', '@': '2', '#': '3',
  '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0',
};

// Other spellings of the modifiers, Mac names and symbols included, for key
// IDs written by hand (action_map.json, imported preference files)
const MODIFIER_ALIASES: Record<string, Modifier> = {
  alt: 'Alt', option: 'Alt', opt: 'Alt', '⌥': 'Alt',
  ctrl: 'Ctrl', control: 'Ctrl', '⌃': 'Ctrl',
  shift: 'Shift', '⇧': 'Shift',
  meta: 'Meta', cmd: 'Meta', command: 'Meta', '⌘': 'Meta', win: 'Meta', super: 'Meta',
};

// Other spellings of named keys. The standard spelling is event.key in
// lowercase ("arrowleft", "escape"), and " " for the space bar. "esc",
// "left" and the like are also what some older browsers report as
// event.key, so keyIdFromEvent uses this table too.
const KEY_ALIASES: Record<string, string> = {
  esc: 'escape', return: 'enter', space: ' ', spacebar: ' ',
  left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown',
  del: 'delete', ins: 'insert', pgup: 'pageup', pgdn: 'pagedown',
};

// event.key values for the modifier keys themselves
// (AltGraph is the AltGr key; OS is what older Firefox reports for the
// Windows key)
const MODIFIER_KEYS: Record<string, Modifier> = {
  Alt: 'Alt', AltGraph: 'Alt', Control: 'Ctrl', Shift: 'Shift', Meta: 'Meta', OS: 'Meta',
};

/**
 * A key ID in its one standard spelling, or null if it can't be read.
 * Accepts modifier aliases in any order and case ("cmd", "option", "⇧"),
 * key aliases ("esc", "space", "left"), and US shifted characters
 * ("Shift+{" and "{" are both "Shift+[").
 * @internal
 */
export function normalizeKeyId(id: string): string | null {
  if (!id) return null;
  // The key itself may be "+" (written "++" at the end) or the space bar
  const parts = id === ' ' || id === '+' ? [id]
    : id.endsWith('++') ? [...id.slice(0, -2).split('+'), '+']
    : id.split('+');
  const keyPart = parts.pop()!;
  // Every part before the last must be a modifier
  const mods = new Set<Modifier>();
  for (const part of parts) {
    const mod = MODIFIER_ALIASES[part.trim().toLowerCase()];
    if (!mod) return null;
    mods.add(mod);
  }
  let key: string;
  // The last part may be a modifier too ("Shift+Ctrl"): then the ID is
  // modifiers only. The space bar is checked first, because trimming it
  // would leave nothing.
  const lastMod = keyPart === ' ' ? undefined : MODIFIER_ALIASES[keyPart.trim().toLowerCase()];
  if (lastMod) {
    mods.add(lastMod);
    key = '';
  } else if (keyPart === ' ') {
    key = ' ';
  } else {
    const name = keyPart.trim().toLowerCase();
    if (!name) return null;
    key = KEY_ALIASES[name] ?? name;
  }
  // A US shifted character is its unshifted key plus Shift, so "{",
  // "Shift+{" and "Shift+[" are all the same ID
  if (key.length === 1 && SHIFTED[key]) {
    key = SHIFTED[key];
    mods.add('Shift');
  }
  // Modifiers in the standard order, then the key. With no key, the
  // modifiers alone are the ID; with neither, it's unreadable.
  const ordered = MODIFIERS.filter(mod => mods.has(mod));
  return key ? [...ordered, key].join('+') : ordered.join('+') || null;
}

/**
 * The key ID for a key press, or null for a press that isn't a shortcut
 * (while an input method is composing text). See the top of this file for
 * how the key is identified.
 * @internal
 */
export function keyIdFromEvent(event: KeyboardEvent): string | null {
  if (event.isComposing) return null;
  // AltGr types characters; it isn't a shortcut modifier. Windows reports
  // it as Ctrl+Alt, so only that pair counts as AltGr: some browsers also
  // report AltGraph for macOS Option, which must stay Alt.
  const altGraph = event.ctrlKey && event.altKey && (event.getModifierState?.('AltGraph') ?? false);
  const mods = new Set<Modifier>();
  if (event.altKey && !altGraph) mods.add('Alt');
  if (event.ctrlKey && !altGraph) mods.add('Ctrl');
  if (event.shiftKey) mods.add('Shift');
  if (event.metaKey) mods.add('Meta');

  // The branches run in this order on purpose: position for digits and
  // punctuation wins over the character typed, and the letter typed wins
  // over the letter's position.
  let key: string;
  const modifierKey = MODIFIER_KEYS[event.key];
  if (modifierKey) {
    // A modifier pressed on its own is the whole ID ("Ctrl"). It's added
    // here in case the event doesn't set its own flag. AltGr adds nothing
    // (see above).
    key = '';
    if (event.key !== 'AltGraph') mods.add(modifierKey);
  } else if (CODE_TO_KEY[event.code] !== undefined) {
    // Digits, punctuation and the space bar: by position
    key = CODE_TO_KEY[event.code];
  } else if (/^[a-z]$/i.test(event.key)) {
    // A Latin letter typed: by the letter, so the layout decides
    key = event.key.toLowerCase();
  } else if (/^Key[A-Z]$/.test(event.code)) {
    // A letter key that typed something else (Option+S, Cyrillic): by
    // position
    key = event.code.slice(3).toLowerCase();
  } else if (event.key.length === 1 && SHIFTED[event.key]) {
    // No position given (a synthetic event): the US key for the character
    key = SHIFTED[event.key];
  } else {
    // Named keys, by name. Numeric keypad digits land here too (their code
    // is Numpad1, not Digit1), so they act as the digit they type.
    key = KEY_ALIASES[event.key.toLowerCase()] ?? event.key.toLowerCase();
  }
  const ordered = MODIFIERS.filter(mod => mods.has(mod));
  return key ? [...ordered, key].join('+') : ordered.join('+') || null;
}

/**
 * The parts of a key ID: its modifiers, and its key ('' for a lone modifier)
 * @internal
 */
export function splitKeyId(id: string): { mods: Modifier[]; key: string } {
  const normal = normalizeKeyId(id) ?? id;
  // Normalized, the key is never "+" (it's Shift+=), so "+" only separates
  const parts = normal === ' ' ? [' '] : normal.split('+');
  const last = parts.at(-1)!;
  if ((MODIFIERS as readonly string[]).includes(last)) {
    return { mods: parts as Modifier[], key: '' };
  }
  return { mods: parts.slice(0, -1) as Modifier[], key: last };
}

/**
 * The physical key (a KeyboardEvent code) a key is matched by, or undefined
 * for keys matched by name or by letter
 * @internal
 */
export function physicalCode(key: string): string | undefined {
  return KEY_TO_CODE[key];
}

/** Whether this page is on a Mac (or iPhone or iPad), for key names */
export function isApplePlatform(): boolean {
  // userAgentData is the newer API (Chromium only); navigator.platform is
  // deprecated but the only one elsewhere. There's no navigator in Node.
  const nav = globalThis.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined;
  const platform = nav?.userAgentData?.platform ?? nav?.platform ?? '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** Whether this page is on Windows, where the Meta key is the Windows key */
export function isWindowsPlatform(): boolean {
  const nav = globalThis.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined;
  const platform = nav?.userAgentData?.platform ?? nav?.platform ?? '';
  // 'Windows' from userAgentData, 'Win32' (even on 64-bit) from platform
  return /^win/i.test(platform);
}

/** Looks up a key's name, e.g. `keys.arrowleft`, or undefined if there's none */
export type KeyNameLookup = (name: string) => string | undefined;

/**
 * A key ID for people: modifier names for the platform (Option and Command
 * on a Mac), in the platform's usual order, and named keys spelled out
 * ("Left Arrow", "Space"). Letters are shown in capitals. Spoken (for
 * screen readers' names and announcements), punctuation is named too
 * ("left bracket"), since screen readers often skip punctuation at their
 * usual settings.
 */
export function formatKeyId(id: string, lookup: KeyNameLookup, apple = isApplePlatform(), spoken = false): string {
  const { mods, key } = splitKeyId(id);
  // The usual order on both: Control, Option/Alt, Shift, Command/Windows
  const order: Modifier[] = ['Ctrl', 'Alt', 'Shift', 'Meta'];
  // The Mac name (keys.apple_alt: "Option") on a Mac, the Windows key's
  // name (keys.windows_meta) on Windows, else the general name, else the
  // ID's own spelling
  const prefix = apple ? 'apple_' : isWindowsPlatform() ? 'windows_' : '';
  const modName = (mod: Modifier) =>
    (prefix ? lookup(`${prefix}${mod.toLowerCase()}`) : undefined) ?? lookup(mod.toLowerCase()) ?? mod;
  const names = order.filter(mod => mods.includes(mod)).map(modName);
  if (key) {
    // The key's name: Space and named keys from the locale; when spoken,
    // punctuation by its position (keys.spoken_BracketLeft). Digits need no
    // name. Otherwise letters in capitals, and anything the locale doesn't
    // name as it is.
    const code = KEY_TO_CODE[key];
    const named = key === ' ' ? lookup('space')
      : key.length > 1 ? lookup(key)
      : spoken && code && !/^Digit/.test(code) ? lookup(`spoken_${code}`)
      : undefined;
    names.push(named ?? (key.length === 1 ? key.toUpperCase() : key));
  }
  return names.join('+');
}

// Not used yet: for showing, beside a key matched by position, the character
// it types on the user's keyboard (planned: in italics in the Keyboard
// controls dialog).

/** What a physical key types on the user's keyboard, where the browser can tell */
export type KeyboardLayoutMap = { get(code: string): string | undefined };

/**
 * The browser's map of physical keys to the characters they type on the
 * user's keyboard layout, or null where it isn't available (it's in
 * Chromium-based browsers only, and not in every context)
 */
export async function getKeyboardLayoutMap(): Promise<KeyboardLayoutMap | null> {
  const keyboard = (globalThis.navigator as (Navigator & {
    keyboard?: { getLayoutMap?: () => Promise<KeyboardLayoutMap> };
  }) | undefined)?.keyboard;
  try {
    return await keyboard?.getLayoutMap?.() ?? null;
  } catch {
    return null;
  }
}

/**
 * The character a key ID's key types on the user's keyboard, for keys
 * matched by position: from the layout map when there is one, otherwise the
 * US character (the name it's matched by). Undefined for keys matched by
 * name or by letter.
 */
export function typedCharacter(id: string, layout: KeyboardLayoutMap | null): string | undefined {
  const { key } = splitKeyId(id);
  const code = physicalCode(key);
  if (!code || key === ' ') return undefined;
  return layout?.get(code) ?? key;
}
