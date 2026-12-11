//import type { translateEvaluators } from './translations';

import { Logger, getLogger } from '@fizz/logger';

import { ActionMap, ActionArgumentMap, HotkeyWithArgument } from './action_map';
import { normalizeKeyId } from './key_combo';

interface BaseKeyDetails {
  /**
   * Key ID: the key to be struck, possibly with modifiers held down. The
   * modifiers are `Alt`, `Ctrl`, `Shift` and `Meta` (Command on a Mac, the
   * Windows key on Windows), in that order, each followed by `+`. E.g.,
   *   Alt+Shift+arrowright
   *   Ctrl+home
   *   Alt+q
   * See key_combo.ts for how keys are named and matched; registered IDs are
   * normalized, so aliases such as `cmd`, `option` and `esc` are accepted.
   */
  key: string;
  /**
   * Used for generating descriptions of non-printing keys (e.g., 'spacebar' for ' ').
   */
  keyDescription?: string;
  /** Additional description for what this hotkey does (displayed in hotkey dialog) */
  description?: string;
  /** ID of action to associate with this hotkey. */
  action: string;
  args?: ActionArgumentMap;
}

/**
 * Details for a given hotkey
 */
export interface KeyDetails extends BaseKeyDetails {
  /* Title for what this hotkey does (displayed in hotkey dialog) */
  title?: string;
}

export class HotkeyEvent extends Event {
  constructor(
    public readonly key: string,
    public readonly action: string,
    public readonly args?: ActionArgumentMap
  ) {
    super('hotkeypress', {bubbles: true, cancelable: true, composed: true});
  }
}

/**
 * Keyboard event manager enables:
 * - registering/unregistering custom keyboard events
 * - generating documentations listing keyboard events
 * @internal
 */
/** A key binding as written in the action map: a key ID, or one with arguments */
export type KeyBinding = string | { keyID: string; args?: ActionArgumentMap };

/**
 * The user's own keys, by action. An action listed here uses these keys
 * instead of its defaults; an action not listed keeps its defaults.
 */
export type KeymapOverlay = Partial<Record<string, KeyBinding[]>>;

// KNOWN ISSUE: the class's JSDoc ("Keyboard event manager enables…") sits
// above KeyBinding, not here, because the two types were added between
// them, so doc tools attach it to KeyBinding. Moving it down fixes that.
export class KeymapManager extends EventTarget {
  protected log: Logger = getLogger("KeymapManager");
  protected _keyDetails: {
    [keyId: string]: KeyDetails;
  } = {};
  // The bindings as registered, in order (without the implicit Shift+letter
  // ones), for listing
  // (_keyDetails, keyed by key, loses the order and which action listed
  // which key, which keysForAction needs)
  protected _registered: { keyId: string; action: string; args?: ActionArgumentMap }[] = [];

  // The action map the keys started from, kept so setOverlay can rebuild
  // from it, and the user's changes on top of it
  protected _defaults: ActionMap;
  protected _overlay: KeymapOverlay = {};

  constructor(actionMap: ActionMap) {
    super();
    this._defaults = actionMap;
    this.registerHotkeys(actionMap);
  }

  /**
   * Use the user's own keys on top of the defaults (see KeymapOverlay). The
   * defaults themselves never change; an empty overlay restores them.
   */
  setOverlay(overlay: KeymapOverlay) {
    this._overlay = { ...overlay };
    // Rebuild every binding from scratch, in action-map order: each
    // action's overlay keys if it's listed (an empty list leaves it with
    // none), otherwise its defaults. As in registerHotkey, a key listed by
    // two actions goes to the one registered last. Overlay actions that
    // aren't in the defaults are ignored.
    this._keyDetails = {};
    this._registered = [];
    for (const [action, info] of Object.entries(this._defaults)) {
      for (const binding of this._overlay[action] ?? info.hotkeys) {
        this.registerHotkey(binding as string | HotkeyWithArgument, action);
      }
    }
  }

  /** The user's own keys, by action */
  get overlay(): Readonly<KeymapOverlay> {
    return this._overlay;
  }

  /** Whether the user has changed an action's keys */
  // An empty list counts: the user removed every key
  isCustomized(action: string): boolean {
    return this._overlay[action] !== undefined;
  }

  /** An action's default keys, normalized, each with its arguments */
  defaultKeysForAction(action: string): { keyId: string; args?: ActionArgumentMap }[] {
    const info = this._defaults[action as keyof ActionMap];
    // Keys that can't be read are left out, as registerHotkey leaves them out
    return (info?.hotkeys ?? []).flatMap(binding => {
      const keyId = normalizeKeyId(typeof binding === 'string' ? binding : binding.keyID);
      return keyId ? [{ keyId, args: typeof binding === 'string' ? undefined : binding.args }] : [];
    });
  }

  /** The action (and its arguments) a key is bound to, if any */
  actionForKey(key: string): { action: string; args?: ActionArgumentMap } | undefined {
    // Implicit Shift+letter keys count, so the Keyboard controls dialog's
    // conflict check sees them
    const details = this._keyDetails[normalizeKeyId(key) ?? key];
    return details ? { action: details.action, args: details.args } : undefined;
  }

  /**
   * Register a hotkey.
   * @param keyInfo - the key ID string or key with args object
   * @param action - the action to perform if the key is pressed
   */
  registerHotkey(keyInfo: string | HotkeyWithArgument, action: string) {
    // Every key is stored in its one standard spelling, so "Shift+{" and
    // "Shift+[" are the same key; one that can't be read is skipped
    const written = typeof keyInfo === 'string' ? keyInfo : keyInfo.keyID;
    const keyId = normalizeKeyId(written);
    if (!keyId) {
      this.log.warn(`can't read key '${written}' for action '${action}'`);
      return;
    }
    // Listed even if a later registration takes the key; keysForAction
    // filters those out
    this._registered.push({ keyId, action, args: typeof keyInfo === 'string' ? undefined : keyInfo.args });
    try {
      this._keyDetails[keyId] = {
        key: keyId,
        //title: this.todo.controller.translator.translate(titleId),
        //description,
        action,
        //keyDescription
      };
      if (typeof keyInfo !== 'string') {
        this._keyDetails[keyId].args = keyInfo.args;
      }
      // A letter also answers with Shift held, unless Shift+letter has a
      // binding of its own
      // (one registered later simply overwrites the implicit entry)
      const shifted = `Shift+${keyId}`;
      if (keyId.length === 1 && keyId.toLocaleUpperCase() !== keyId
        && !this._registered.some(binding => binding.keyId === shifted)) {
        this._keyDetails[shifted] = {
          key: keyId,
          //title: this.todo.controller.translator.translate(titleId),
          //description,
          action,
          //keyDescription
        };
      }
    } catch (e) {
      if (e instanceof Error) {
        this.log.warn(e.message);
      }
    }
  }

  /**
   * Register multiple hotkeys.
   * Effectively a shortcut to calling `.registerHotkey()` multiple times
   * @param keyRegistrations - hotkey registration info
   */
  registerHotkeys(actionMap: ActionMap) {
    for (const [action, info] of Object.entries(actionMap)) {
      for (const hotkeyInfo of info.hotkeys) {
        this.registerHotkey(hotkeyInfo, action);
      }
    }
  }

  /**
   * The key IDs bound to an action, in the order they were registered, each
   * with its arguments. The Shift+letter keys registered implicitly with a
   * letter aren't listed.
   */
  keysForAction(action: string): { keyId: string; args?: ActionArgumentMap }[] {
    // Only the keys this action still holds: a key registered again later
    // belongs to that later action
    return this._registered
      .filter(binding => binding.action === action && this._keyDetails[binding.keyId]?.action === action)
      .map(({ keyId, args }) => ({ keyId, args }));
  }

  onKeydown(key: string) {
    // The controller passes a standard ID already; other callers (the API,
    // tests) may use any spelling
    const details = this._keyDetails[normalizeKeyId(key) ?? key];
    if (details) {
      this.dispatchEvent(new HotkeyEvent(key, details.action, details.args));
      return true;
    }
    return false;
  }

}
