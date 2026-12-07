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
export class KeymapManager extends EventTarget {
  protected log: Logger = getLogger("KeymapManager");
  protected _keyDetails: {
    [keyId: string]: KeyDetails;
  } = {};
  // The bindings as registered, in order (without the implicit Shift+letter
  // ones), for listing
  protected _registered: { keyId: string; action: string; args?: ActionArgumentMap }[] = [];

  constructor(actionMap: ActionMap) {
    super();
    this.registerHotkeys(actionMap);
  }

  /**
   * Register a hotkey.
   * @param keyInfo - the key ID string or key with args object
   * @param action - the action to perform if the key is pressed
   */
  registerHotkey(keyInfo: string | HotkeyWithArgument, action: string) {
    const written = typeof keyInfo === 'string' ? keyInfo : keyInfo.keyID;
    const keyId = normalizeKeyId(written);
    if (!keyId) {
      this.log.warn(`can't read key '${written}' for action '${action}'`);
      return;
    }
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
    return this._registered
      .filter(binding => binding.action === action && this._keyDetails[binding.keyId]?.action === action)
      .map(({ keyId, args }) => ({ keyId, args }));
  }

  onKeydown(key: string) {
    const details = this._keyDetails[normalizeKeyId(key) ?? key];
    if (details) {
      this.dispatchEvent(new HotkeyEvent(key, details.action, details.args));
      return true;
    }
    return false;
  }

}
