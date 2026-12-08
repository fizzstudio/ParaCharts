// KEY BINDINGS TABLE: the keyboard controls, in the "Keyboard controls"
// dialog from the Controls tab. Actions are grouped (navigation, selection,
// sound, display, other), each with its keys spelled out for the platform
// (Option and Command on a Mac). An action whose keys take different
// arguments (Move: one key per direction) gets a row per meaning.
//
// Keys are edited in place. Each key is a keycap button: activating it
// records a replacement in its place ("Press keys…"; Escape cancels, Tab
// leaves, so focus is never trapped), and Delete or Backspace removes it
// (so does its small ×, for the mouse). + records a key to add, and ↺, on a
// changed action, puts its default keys back. The recording field has
// role="application", so screen readers pass the keys through. A shortcut
// needs a key besides its modifiers. A combination already used elsewhere
// opens the Key already in use dialog (key_conflict_dialog.ts), which
// lists what it would be taken from and lets the user give those actions
// other keys, or cancel. The user's keys are saved through the preference manager as
// an overlay on the defaults (setActionKeys).

import { ParaComponent } from '../components';
import { ACTION_GROUPS, actionMap, type ActionArgumentMap, type ActionGroup } from '../state/action_map';
import { type KeyBinding } from '../state/keymap_manager';
import { formatKeyId, keyIdFromEvent, splitKeyId, isApplePlatform, normalizeKeyId } from '../state/key_combo';
import { panelButtonStyles } from '../ui';
import { fuzzyMatches } from './fuzzy_match';
import { KEYMAP_PRESETS, type KeymapPreset } from '../state/keymap_presets';
import { type ConfirmDialog } from '../ui';
import {
  type KeyConflictDialog, type KeyConflictContext, type DraftBinding,
} from './dialogs/key_conflict_dialog';
import './dialogs/key_conflict_dialog';

import { html, css, nothing } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// One row of the table: an action, or one meaning of an action whose keys
// take arguments ("Move the cursor: left"). Rows are told apart by their
// label, so the id is "<action>|<label>".
interface Row {
  id: string;
  action: string;
  label: string;
  /** The arguments the row's keys pass (for keys added to this row) */
  args?: ActionArgumentMap;
  keyIds: string[];
}

// A binding as the keymap manager lists it, and the same list in the form
// the preference manager saves (keyID, or a plain string without arguments)
type Binding = { keyId: string; args?: ActionArgumentMap };

const toKeyBindings = (list: Binding[]): KeyBinding[] =>
  list.map(b => b.args ? { keyID: b.keyId, args: b.args } : b.keyId);

/**
 * The browser or a screen reader may also use this key combination, or
 * undefined. Not a full list: the common ones.
 */
// Only a warning in the status line after the key is chosen; the key is
// still used. The browser usually keeps its own keys anyway.
function reservedBy(keyId: string, apple: boolean): 'browser' | 'screen_reader' | undefined {
  const { mods, key } = splitKeyId(keyId);
  const primary = apple ? 'Meta' : 'Ctrl';
  if (mods.length === 1 && mods[0] === primary
    && ['w', 't', 'n', 'q', 'r', 'l', 'f', 'p', 's', 'o', 'd', 'h', 'j', 'tab'].includes(key)) {
    return 'browser';
  }
  if (['f5', 'f11', 'f12'].includes(key)) return 'browser';
  if (!apple && mods.length === 1 && mods[0] === 'Alt' && ['arrowleft', 'arrowright', 'f4'].includes(key)) {
    return 'browser';
  }
  if (apple && mods.length === 1 && mods[0] === 'Meta' && ['[', ']'].includes(key)) return 'browser';
  // VoiceOver's keys are Control+Option; JAWS and NVDA use Insert and Caps Lock
  if (apple && mods.includes('Ctrl') && mods.includes('Alt')) return 'screen_reader';
  if (['insert', 'capslock'].includes(key)) return 'screen_reader';
  return undefined;
}

/**
 * The keyboard controls table (see the top of this file). It keeps no copy
 * of the keys: every render reads them from the keymap manager, and every
 * change is saved through the preference manager, which applies it at once.
 * Without a preference manager the table is read-only.
 * @internal
 */
@customElement('para-key-bindings-table')
export class KeyBindingsTable extends ParaComponent {
  // The row (and key, when changing one) being recorded
  @state() protected _capture: { rowId: string; replace?: string } | null = null;
  protected _conflictRef = createRef<KeyConflictDialog>();
  protected _confirmRef = createRef<ConfirmDialog>();
  @state() protected _status = '';
  // The status as spoken, when it differs (punctuation keys named)
  @state() protected _statusSpoken = '';
  // Find's count, announced after a pause in typing, not on every key
  @state() protected _countAnnounced = '';
  protected _countTimer?: ReturnType<typeof setTimeout>;
  // What the user typed in Find
  @state() protected _query = '';

  // The panel's button style, then the keycaps' own look over it
  static styles = [panelButtonStyles, css`
    :host {
      display: block;
      /* Fills the room the dialog has (its content column is capped at the
         window's height; see Overlay in lib/ui/dialog.ts) and scrolls, so
         the dialog itself doesn't scroll too */
      min-height: 0;
      overflow-y: auto;
      /* The containing block for the .visually-hidden text (position:
         absolute), so the scroll clips it. Otherwise its containing block is
         the dialog's content box, outside this scroll, and the hidden status
         text below the table stretches the dialog's scroll area to the
         table's full height. */
      position: relative;
    }
    table {
      border-collapse: collapse;
    }
    th, td {
      text-align: start;
      padding: 0.2rem 0.75rem 0.2rem 0;
      vertical-align: middle;
    }
    thead th {
      text-transform: capitalize;
      border-bottom: 1px solid color-mix(in srgb, currentColor 30%, transparent);
    }
    tbody th[scope="rowgroup"] {
      padding-top: 0.75rem;
      font-size: 1.05em;
    }
    tbody th[scope="row"] {
      font-weight: normal;
    }
    /* A changed action's rows: the highlight color behind them ("(changed)"
       in the label says it in words) */
    tr.changed-row > * {
      background: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
      /* A little space above and below, so changed rows stand apart: a
         transparent border, with the color kept inside it */
      border-block: 0.25rem solid transparent;
      background-clip: padding-box;
    }
    .none, .changed {
      opacity: 0.7;
    }
    .changed {
      font-style: italic;
      margin-inline-start: 0.4em;
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .keys {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem;
    }
    /* A key: a keycap button (activate it to change the key) and, beside
       it, a small round × (remove it). "none", for an action without keys,
       is a keycap too (activate it to add one). On a changed action, a gray
       pill comes first with its default keys and ↺: activating it puts the
       defaults back. Selectors start with .keys so they win over the
       panel's button style. */
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
    }
    /* The panel's button look (white face, faint edge, soft shadow),
       sized to the key */
    .keys button.keycap, .keys button.none-key, .keys button.default {
      min-width: 0;
      padding: 0.1rem 0.45rem;
      white-space: nowrap;
    }
    .keys button.none-key {
      font-style: italic;
      border-style: dashed;
    }
    /* A key that isn't one of the row's defaults (added by the user or a
       preset): outlined in the theme color */
    .keys button.keycap.added {
      border: 2px solid var(--fizz-theme-color, navy);
    }
    /* Reset: a button like the others, the default keys in gray */
    .keys button.default .default-keys {
      color: GrayText;
    }
    .keys button.keycap:hover, .keys button.none-key:hover, .keys button.default:hover {
      background: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
      color: var(--fizz-theme-color, navy);
    }
    .keys button.remove {
      display: inline-grid;
      place-items: center;
      width: 1.1em;
      height: 1.1em;
      min-width: 0;
      padding: 0;
      font-size: 0.8em;
      line-height: 1;
      color: white;
      background: GrayText;
      border: none;
      border-radius: 50%;
      box-shadow: none;
      cursor: pointer;
    }
    .keys button.remove:hover {
      color: white;
      background: var(--fizz-warning-color, #b00020);
    }
    .recording {
      padding: 0.1rem 0.45rem;
      border: 1px dashed currentColor;
      border-radius: 0.3em;
      white-space: nowrap;
      font-style: italic;
    }
    .keys button:focus-visible, .recording:focus, .row-buttons button:focus-visible {
      outline: 2px solid var(--fizz-theme-color, currentColor);
      outline-offset: 1px;
    }
    .row-buttons {
      display: flex;
      gap: 0.3rem;
      white-space: nowrap;
    }
    /* + : a round button */
    .row-buttons button {
      display: inline-grid;
      place-items: center;
      width: 1.8em;
      height: 1.8em;
      min-width: 0;
      padding: 0;
      border-radius: 50%;
    }
    /* Screen reader presets: a labeled row of buttons above Find; the one
       in effect is pressed */
    .presets {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      padding: 0.3rem 0.3rem 0;
    }
    .presets .presets-label::first-letter {
      text-transform: capitalize;
    }
    .presets button {
      min-width: 0;
      padding: 0.1em 0.7em;
    }
    .presets button[aria-pressed="true"] {
      background: var(--fizz-theme-color, navy);
      color: var(--fizz-theme-contrast-color, ghostwhite);
      border-color: var(--fizz-theme-color, navy);
    }
    /* Find: a labeled search field above the table, with the match count */
    .find {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 0.5rem;
      /* Room for the field's focus halo, which the scrolling table would
         otherwise cut off */
      padding: 0.3rem 0.3rem 0;
    }
    .find label::first-letter {
      text-transform: capitalize;
    }
    .find input {
      font: inherit;
      padding: 0.15rem 0.4rem;
      min-width: 16rem;
      border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
      border-radius: 0.3em;
    }
    .find input:focus-visible {
      outline: 2px solid var(--fizz-theme-color, navy);
      outline-offset: 1px;
    }
    .count {
      font-style: italic;
      color: var(--fizz-theme-color, navy);
    }
    /* Messages: centered, italic, in the theme color */
    .status {
      margin: 0.5rem 0 0;
      min-height: 1.2em;
      text-align: center;
      font-style: italic;
      color: var(--fizz-theme-color, navy);
    }
  `];

  // A string from the locale file, or undefined if there's none
  protected _lookup(path: string): string | undefined {
    try {
      const text = this._globalState.l10n.localize(path);
      return typeof text === 'string' ? text : undefined;
    } catch {
      return undefined;
    }
  }

  // A Keyboard controls string, its {name} placeholders filled in (the
  // first of each), or the key itself if the locale has no such string
  protected _text(key: string, values: Record<string, string> = {}): string {
    let text = this._lookup(`cpanel.tabs.controls.keys_dialog.${key}`) ?? key;
    for (const [name, value] of Object.entries(values)) text = text.replace(`{${name}}`, value);
    return text;
  }

  // A key for the screen, with the platform's names ("Option+Left Arrow")
  protected _formatKey(keyId: string) {
    return formatKeyId(keyId, name => this._lookup(`keys.${name}`));
  }

  // A key for screen readers: punctuation named ("Shift+left bracket")
  protected _spokenKey(keyId: string) {
    return formatKeyId(keyId, name => this._lookup(`keys.${name}`), undefined, true);
  }

  // A list of keys for screen readers, or "none" (_formatKeys below: for
  // the screen)
  protected _spokenKeys(keyIds: string[]) {
    return keyIds.length ? keyIds.map(id => this._spokenKey(id)).join(', ') : this._text('none');
  }

  // Show a status message, with a spoken version for screen readers
  protected _setStatus(text: string, spoken = text) {
    this._status = text;
    this._statusSpoken = spoken;
  }

  // A list of keys for the screen, or "none"
  protected _formatKeys(keyIds: string[]) {
    return keyIds.length ? keyIds.map(id => this._formatKey(id)).join(', ') : this._text('none');
  }

  // An action's name: localized, else the action map's English label, else
  // the action's ID
  protected _actionLabel(action: string): string {
    return this._lookup(`cpanel.tabs.controls.keys_dialog.actions.${action}`)
      ?? actionMap[action as keyof typeof actionMap]?.label ?? action;
  }

  // What an action's arguments mean, e.g. "left" for a move left, or
  // undefined if they need no explaining
  protected _describeArgs(action: string, args?: ActionArgumentMap): string | undefined {
    if (!args) return undefined;
    const parts = Object.entries(args)
      .map(([name, value]) => this._lookup(`cpanel.tabs.controls.keys_dialog.args.${action}.${name}.${value}`))
      .filter((text): text is string => !!text);
    return parts.length ? parts.join(', ') : undefined;
  }

  // A row's label: the action, with what its arguments mean after a colon.
  // This label is what tells rows apart, here and in the conflict dialog.
  protected _rowLabel(action: string, args?: ActionArgumentMap) {
    const detail = this._describeArgs(action, args);
    const label = this._actionLabel(action);
    return detail ? `${label}: ${detail}` : label;
  }

  // An action's rows, built fresh from the keymap manager: one per meaning
  // of its keys, each with the keys it has now
  protected _rows(action: string): Row[] {
    const keymap = this._paraState.keymapManager;
    // Rows come from the default keys' meanings too, so a row whose keys
    // were all removed is still there to add a key to
    const rows = new Map<string, Row>();
    const rowFor = (args?: ActionArgumentMap) => {
      const label = this._rowLabel(action, args);
      const id = `${action}|${label}`;
      if (!rows.has(id)) rows.set(id, { id, action, label, args, keyIds: [] });
      return rows.get(id)!;
    };
    for (const binding of keymap.defaultKeysForAction(action)) rowFor(binding.args);
    for (const binding of keymap.keysForAction(action)) rowFor(binding.args).keyIds.push(binding.keyId);
    // An action with no keys at all, by default or now, still gets a row
    if (!rows.size) rowFor(undefined);
    // Default keys first, in their usual order, then added ones
    for (const row of rows.values()) {
      const defaults = keymap.defaultKeysForAction(action)
        .filter(b => this._rowLabel(action, b.args) === row.label).map(b => b.keyId);
      // A default key ranks by its place among the defaults; every added
      // key ranks after them, and the stable sort keeps their order
      const rank = (id: string) => defaults.includes(id) ? defaults.indexOf(id) : defaults.length;
      row.keyIds.sort((a, b) => rank(a) - rank(b));
    }
    return [...rows.values()];
  }

  // A row as it is now, by its id (rows are rebuilt after every change)
  protected _row(id: string): Row | undefined {
    return this._rows(id.split('|')[0]).find(row => row.id === id);
  }

  // Save an action's keys (undefined: its defaults). The preference manager
  // also applies them, so the keymap manager has them before the next render.
  protected _save(action: string, bindings: Binding[] | undefined) {
    this._paraState.preferences?.setActionKeys(action, bindings && toKeyBindings(bindings));
  }

  // Focus an element once Lit has rendered it
  protected async _focus(selector: string) {
    await this.updateComplete;
    (this.shadowRoot?.querySelector(selector) as HTMLElement | null)?.focus();
  }

  // Say what a row's keys are now ("<action>: <keys>"), with an extra
  // message after it (e.g. that the browser also uses the key)
  protected _announce(row: Row, extra = '', extraSpoken = extra) {
    const updated = this._row(row.id) ?? row;
    this._setStatus(
      [this._text('now', { action: updated.label, keys: this._formatKeys(updated.keyIds) }), extra]
        .filter(Boolean).join(' '),
      [this._text('now', { action: updated.label, keys: this._spokenKeys(updated.keyIds) }), extraSpoken]
        .filter(Boolean).join(' '));
    this.requestUpdate();
  }

  // Focus a key's keycap in a row, or, with no key, the row's + button.
  // CSS.escape, because ids and keys contain characters like "|" and "[".
  protected _focusRow(row: Row, keyId?: string) {
    const rowId = CSS.escape(row.id);
    this._focus(keyId
      ? `button.keycap[data-row="${rowId}"][data-key="${CSS.escape(keyId)}"]`
      : `button.add[data-row="${rowId}"]`);
  }

  // Start recording a key for a row, in place of `replace` or as a new key.
  // The recording field replaces the keycap (or follows the keys) and takes
  // focus. Cancelling puts focus back where it was.
  protected _startCapture(row: Row, replace?: string) {
    this._capture = { rowId: row.id, replace };
    this._focus('.recording');
  }

  // Stop recording without a change, and focus the key that was being
  // changed (or + for a new one)
  protected _cancelCapture(row: Row) {
    const replace = this._capture?.replace;
    this._capture = null;
    this._focusRow(row, replace);
  }

  // Delete or Backspace on a keycap removes that key (the keyboard's way to
  // do what the small × does)
  protected _onKeycapKeydown(event: KeyboardEvent, row: Row, keyId: string) {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      this._remove(row, keyId);
    }
  }

  // Keys pressed in the recording field: Tab, Escape, or the combination
  // to use
  protected _onCaptureKeydown(event: KeyboardEvent, row: Row) {
    // Tab leaves the recording field as usual; focus is never trapped
    if (event.key === 'Tab') {
      this._capture = null;
      return;
    }
    // Any other key is the user's choice: it mustn't scroll the page, run a
    // browser shortcut, or reach the dialog (Escape would close it)
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      this._cancelCapture(row);
      return;
    }
    // A key held down repeats; only the first press counts
    if (event.repeat) return;
    const keyId = keyIdFromEvent(event);
    // Modifiers alone aren't a shortcut: wait for the key
    if (!keyId || !splitKeyId(keyId).key) return;
    this._choose(row, keyId);
  }

  // A key combination was pressed for a row: use it, or, if it's used for
  // something else, settle that in the Key already in use dialog first
  protected async _choose(row: Row, keyId: string) {
    // Also called by a row's "<default> ↺" button, with no recording open;
    // then nothing is replaced
    const replace = this._capture?.replace;
    this._capture = null;
    // The row has this key already: nothing to change
    if (row.keyIds.includes(keyId)) {
      this._focusRow(row, keyId);
      return;
    }
    const owner = this._paraState.keymapManager.actionForKey(keyId);
    // (Shift+letter already answering for this row's own letter isn't
    // something else)
    if (owner && !(owner.action === row.action && this._rowLabel(owner.action, owner.args) === row.label)) {
      const result = await this._conflictRef.value!.resolve(this._conflictContext(),
        { action: row.action, args: row.args, keyId, replace });
      // Cancelled: nothing changes
      if (!result) {
        this._focusRow(row, replace);
        return;
      }
      // OK: save every action the dialog changed, this row's included
      for (const [action, bindings] of result.changes) this._save(action, bindings);
      // The key the row ended up with (the user may have gone back to a default)
      const reserved = reservedBy(result.keyId, isApplePlatform());
      this._announce(row,
        reserved ? this._text(`reserved_${reserved}`, { keys: this._formatKey(result.keyId) }) : '',
        reserved ? this._text(`reserved_${reserved}`, { keys: this._spokenKey(result.keyId) }) : '');
      this._focusRow(row, result.keyId);
      return;
    }
    this._apply(row, keyId, replace);
  }

  // What the conflict dialog may ask about the keys, and the strings and
  // key names to show, as functions over the live keymap. The dialog never
  // changes the keys itself; it returns its changes for _choose to save.
  protected _conflictContext(): KeyConflictContext {
    const keymap = this._paraState.keymapManager;
    return {
      keysFor: action => keymap.keysForAction(action) as DraftBinding[],
      defaultKeysFor: action => keymap.defaultKeysForAction(action) as DraftBinding[],
      ownerOf: keyId => keymap.actionForKey(keyId),
      label: (action, args) => this._rowLabel(action, args),
      formatKey: keyId => this._formatKey(keyId),
      spokenKey: keyId => this._spokenKey(keyId),
      text: (key, values) => this._text(key, values),
    };
  }

  // Give a row a key that no other action needs settling for: a free key,
  // or the Shift+letter the row's own letter already answers to
  protected _apply(row: Row, keyId: string, replace?: string) {
    const keymap = this._paraState.keymapManager;
    const owner = keymap.actionForKey(keyId);
    // KNOWN ISSUE: dead code. _choose, the only caller, sends every key
    // another action owns to the conflict dialog, so owner.action is never
    // another action here, and the branch below never runs.
    // Take the key from another action that lists it (an implicit
    // Shift+letter key isn't listed, so there's nothing to take)
    if (owner && owner.action !== row.action && keymap.keysForAction(owner.action).some(b => b.keyId === keyId)) {
      this._save(owner.action, keymap.keysForAction(owner.action).filter(b => b.keyId !== keyId));
    }
    // This action: drop the key being replaced (from this row) and the new
    // key wherever it is (another row of this action), then add it here
    const rowLabel = (args?: ActionArgumentMap) => this._rowLabel(row.action, args);
    const bindings = keymap.keysForAction(row.action)
      .filter(b => !(replace && b.keyId === replace && rowLabel(b.args) === row.label) && b.keyId !== keyId);
    bindings.push({ keyId, args: row.args });
    this._save(row.action, bindings);
    const reserved = reservedBy(keyId, isApplePlatform());
    this._announce(row,
      reserved ? this._text(`reserved_${reserved}`, { keys: this._formatKey(keyId) }) : '',
      reserved ? this._text(`reserved_${reserved}`, { keys: this._spokenKey(keyId) }) : '');
    this._focusRow(row, keyId);
  }

  // Remove a key from a row (the same key on another row of this action
  // stays), then focus the key now in its place, or + if none is left
  protected _remove(row: Row, keyId: string) {
    const bindings = this._paraState.keymapManager.keysForAction(row.action)
      .filter(b => !(b.keyId === keyId && this._rowLabel(row.action, b.args) === row.label));
    const index = row.keyIds.indexOf(keyId);
    this._save(row.action, bindings);
    this._announce(row);
    const remaining = row.keyIds.filter(id => id !== keyId);
    this._focusRow(row, remaining[Math.min(index, remaining.length - 1)]);
  }

  /** Every action's keys back to the defaults (the dialog's Reset to defaults) */
  resetAll() {
    this._paraState.preferences?.resetAllKeys();
    this._capture = null;
    this._setStatus(this._text('all_reset'));
    this.requestUpdate();
  }

  // The recording field: focusable, and role="application" so screen
  // readers send it the keys instead of acting on them. Leaving it (blur)
  // ends the recording without a change.
  protected _renderRecording(row: Row) {
    return html`
      <span
        class="recording"
        tabindex="0"
        role="application"
        aria-label=${this._text('capture', { action: row.label })}
        @keydown=${(e: KeyboardEvent) => this._onCaptureKeydown(e, row)}
        @keyup=${(e: KeyboardEvent) => e.stopPropagation()}
        @blur=${() => { if (this._capture?.rowId === row.id) this._capture = null; }}
      >${this._text('recording')}</span>
    `;
  }

  // The row's default keys it no longer has, first: one button each
  // ("Home ↺", the key in gray), which puts that key back in this row
  protected _renderDefaults(row: Row, editable: boolean) {
    if (!this._rowChanged(row)) return nothing;
    const missing = this._rowDefaults(row).filter(id => !row.keyIds.includes(id));
    if (!missing.length) return nothing;
    if (!editable) {
      return html`<span class="none">(${missing.map(id => this._formatKey(id)).join(', ')})</span>`;
    }
    return missing.map(keyId => {
      const text = this._text('restore_default_label', { keys: this._spokenKey(keyId), action: row.label });
      return html`
        <button class="default" data-reset=${row.id} aria-label=${text} title=${text}
          @click=${() => this._choose(row, keyId)}
        ><span class="default-keys">${this._formatKey(keyId)}</span> ↺</button>
      `;
    });
  }

  // The row's default keys
  protected _rowDefaults(row: Row): string[] {
    return this._paraState.keymapManager.defaultKeysForAction(row.action)
      .filter(b => this._rowLabel(row.action, b.args) === row.label)
      .map(b => b.keyId);
  }

  // A row's keys. Read-only: as text. Editable: the "<default> ↺" buttons,
  // then a keycap and × per key (the recording field in place of the key
  // being changed), the recording field for a new key, and "none" when the
  // row has no keys.
  protected _renderKeys(row: Row, editable: boolean) {
    const capture = this._capture?.rowId === row.id ? this._capture : null;
    // Keys that aren't among the row's defaults are marked as added
    const defaults = this._rowDefaults(row);
    if (!editable) {
      return html`
        <div class="keys">
          ${this._renderDefaults(row, editable)}
          ${row.keyIds.length
            ? this._formatKeys(row.keyIds)
            : html`<span class="none">${this._text('none')}</span>`}
        </div>
      `;
    }
    return html`
      <div class="keys">
        ${this._renderDefaults(row, editable)}
        ${row.keyIds.map(id => capture && capture.replace === id ? this._renderRecording(row) : html`
          <span class="chip">
            <button
              class=${defaults.includes(id) ? 'keycap' : 'keycap added'}
              data-row=${row.id}
              data-key=${id}
              aria-label=${this._text(defaults.includes(id) ? 'change_label' : 'added_label',
                { keys: this._spokenKey(id), action: row.label })}
              aria-keyshortcuts="Delete Backspace"
              aria-description=${this._text('delete_hint')}
              @click=${() => this._startCapture(row, id)}
              @keydown=${(e: KeyboardEvent) => this._onKeycapKeydown(e, row, id)}
            >${this._formatKey(id)}</button>
            <!-- Out of the tab order: keyboard users have Delete on the keycap -->
            <button
              class="remove"
              tabindex="-1"
              aria-label=${this._text('remove_label', { keys: this._spokenKey(id), action: row.label })}
              @click=${() => this._remove(row, id)}
            >×</button>
          </span>
        `)}
        ${capture && !capture.replace ? this._renderRecording(row) : nothing}
        ${!row.keyIds.length && !capture ? html`
          <button
            class="none-key"
            data-row=${row.id}
            aria-label=${this._text('add_label', { action: row.label })}
            @click=${() => this._startCapture(row)}
          >${this._text('none')}</button>
        ` : nothing}
      </div>
    `;
  }

  // The row's last column: + records a key to add
  protected _renderButtons(row: Row) {
    return html`
      <div class="row-buttons">
        <button
          class="add"
          data-row=${row.id}
          aria-label=${this._text('add_label', { action: row.label })}
          title=${this._text('add_label', { action: row.label })}
          @click=${() => this._startCapture(row)}
        >+</button>
      </div>
    `;
  }

  // Whether a row's keys differ from its defaults (another row of the same
  // action may have changed while this one didn't)
  protected _rowChanged(row: Row): boolean {
    if (!this._paraState.keymapManager.isCustomized(row.action)) return false;
    const defaults = this._rowDefaults(row);
    return defaults.length !== row.keyIds.length || defaults.some(id => !row.keyIds.includes(id));
  }

  // One table row: the label (with "(changed)"), the keys, and + when
  // editable
  protected _renderRow(row: Row, editable: boolean) {
    const changed = this._rowChanged(row);
    return html`
              <tr class=${changed ? 'changed-row' : ''}>
                <th scope="row">
                  ${row.label}${changed
                    ? html`<span class="changed">(${this._text('changed')})</span>` : nothing}
                </th>
                <td>${this._renderKeys(row, editable)}</td>
                ${editable ? html`<td>${this._renderButtons(row)}</td>` : nothing}
              </tr>
    `;
  }

  // What a row can be found by: its label, its group, and its keys (now
  // and by default); its action's everyday words are matched separately
  // (whole words; see fuzzy_match.ts)
  protected _searchText(row: Row, group: string): string[] {
    const keymap = this._paraState.keymapManager;
    return [
      row.label,
      this._text(`groups.${group}`),
      ...row.keyIds.map(id => this._formatKey(id)),
      // This row's own default keys (not every key of its action)
      ...keymap.defaultKeysForAction(row.action)
        .filter(b => this._rowLabel(row.action, b.args) === row.label)
        .map(b => this._formatKey(b.keyId)),
    ];
  }

  // An action's everyday words from the locale ("sound audio tones"), or none
  protected _keywords(row: Row): string {
    return this._lookup(`cpanel.tabs.controls.keys_dialog.keywords.${row.action}`) ?? '';
  }

  // The key the query names exactly, if it names one: as typed ("a",
  // "shift+[", "esc", "left") or as shown ("Left Arrow", "Shift+[")
  protected _queryKey(): string | null {
    const query = this._query.trim();
    if (!query) return null;
    const lower = query.toLowerCase();
    const shown = this._allKeyIds().find(id => this._formatKey(id).toLowerCase() === lower);
    if (shown) return shown;
    // As typed: spaces around "+" dropped, other spaces taken as "+"
    // ("shift home"). Anything that isn't a key gives null.
    return normalizeKeyId(query.replace(/\s*\+\s*/g, '+').replace(/\s+/g, '+'));
  }

  // Every key bound now, for matching what the user typed against how keys
  // are shown
  protected _allKeyIds(): string[] {
    return Object.keys(actionMap).flatMap(action =>
      this._paraState.keymapManager.keysForAction(action).map(b => b.keyId));
  }

  // The screen reader presets: a button each; the one the user's key
  // changes match is pressed
  protected _renderPresets() {
    const prefs = this._paraState.preferences;
    if (!prefs) return nothing;
    const active = prefs.activeKeymapPreset;
    return html`
      <div class="presets" role="group" aria-labelledby="presets-label">
        <span class="presets-label" id="presets-label">${this._text('presets.label')}</span>
        ${KEYMAP_PRESETS.map(preset => html`
          <button
            aria-pressed=${active === preset ? 'true' : 'false'}
            aria-label=${this._text('preset_label', { preset: this._text(`presets.${preset}`) })}
            @click=${() => this._applyPreset(preset)}
          >${this._text(`presets.${preset}`)}</button>
        `)}
      </div>
    `;
  }

  // Apply a preset: it replaces the user's key changes, so ask first if
  // they've made their own
  protected async _applyPreset(preset: KeymapPreset) {
    const prefs = this._paraState.preferences!;
    const name = this._text(`presets.${preset}`);
    const changed = Object.keys(this._paraState.keymapManager.overlay).length > 0;
    // Keys that are exactly another preset are nothing of the user's own to
    // lose, so switching presets doesn't ask
    if (changed && !prefs.activeKeymapPreset) {
      // The preset's name in bold: the string is split around {preset}
      const [before, after = ''] = this._text('preset_replace').split('{preset}');
      const ok = await this._confirmRef.value!.show(html`${before}<strong>${name}</strong>${after}`,
        this._text('conflict_dialog.cancel'), this._text('conflict_dialog.ok'));
      if (!ok) return;
    }
    prefs.applyKeymapPreset(preset);
    this._setStatus(this._text('preset_applied', { preset: name }));
    this.requestUpdate();
  }

  protected _onFindKeydown(event: KeyboardEvent) {
    // Escape clears the field first; only an empty field lets it close the
    // dialog
    if (event.key === 'Escape' && this._query) {
      event.preventDefault();
      event.stopPropagation();
      this._query = '';
    }
  }

  // The presets, Find with its count, the table (a tbody per group, after
  // an exact-key group when Find names a key), the status line, and the
  // two dialogs this table opens
  render() {
    // Changing keys needs somewhere to save them
    const editable = !!this._paraState.preferences;
    // Actions by group, in the action map's order within each
    const groups = new Map<ActionGroup, string[]>(ACTION_GROUPS.map(group => [group, []]));
    for (const [action, info] of Object.entries(actionMap)) {
      groups.get(info.group ?? 'other')!.push(action);
    }
    const columns = editable ? 3 : 2;
    // Finding: first the rows with exactly the key the user typed (if it
    // names a key), then every other match, by group; groups with none are
    // left out
    const searching = !!this._query.trim();
    const queryKey = searching ? this._queryKey() : null;
    const keyRows = queryKey
      ? [...groups.values()].flat().flatMap(action => this._rows(action)).filter(row => row.keyIds.includes(queryKey))
      : [];
    const keyRowIds = new Set(keyRows.map(row => row.id));
    const shown = [...groups].map(([group, actions]) => [group,
      actions.flatMap(action => this._rows(action)).filter(row => !keyRowIds.has(row.id)
        && (!searching || fuzzyMatches(this._query, this._searchText(row, group), this._keywords(row))))] as const)
      .filter(([, rows]) => rows.length);
    const count = keyRows.length + shown.reduce((n, [, rows]) => n + rows.length, 0);
    const countText = !searching ? ''
      : count === 0 ? this._text('no_matches')
      : count === 1 ? this._text('one_match')
      : this._text('matches', { count: String(count) });
    // Announce the count once typing pauses
    // (each keystroke in Find re-renders and restarts the timer, so only a
    // 700 ms pause announces; the visible count, aria-hidden, updates at once)
    clearTimeout(this._countTimer);
    if (countText !== this._countAnnounced) {
      this._countTimer = setTimeout(() => this._countAnnounced = countText, 700);
    }
    return html`
      ${this._renderPresets()}
      <div class="find">
        <label for="find">${this._text('find')}</label>
        <input
          id="find"
          type="search"
          aria-label=${this._text('find_label')}
          .value=${this._query}
          @input=${(e: Event) => this._query = (e.target as HTMLInputElement).value}
          @keydown=${(e: KeyboardEvent) => this._onFindKeydown(e)}
        >
        <span class="count" aria-hidden="true">${countText}</span>
        <span class="visually-hidden" role="status">${this._countAnnounced}</span>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">${this._text('action')}</th>
            <th scope="col">${this._text('keys')}</th>
            ${editable ? html`<th scope="col"><span class="visually-hidden">${this._text('change_column')}</span></th>` : nothing}
          </tr>
        </thead>
        ${keyRows.length ? html`
          <tbody>
            <tr>
              <th scope="rowgroup" colspan=${columns}>${this._text('key_heading', { keys: this._formatKey(queryKey!) })}</th>
            </tr>
            ${keyRows.map(row => this._renderRow(row, editable))}
          </tbody>
        ` : nothing}
        ${shown.map(([group, rows]) => html`
          <tbody>
            <tr>
              <th scope="rowgroup" colspan=${columns}>${this._text(`groups.${group}`)}</th>
            </tr>
            ${rows.map(row => this._renderRow(row, editable))}
          </tbody>
        `)}
      </table>
      <!-- Shown text for the eye, spoken text (punctuation named) for
           screen readers -->
      <p class="status" role="status">
        <span aria-hidden="true">${this._status}</span>
        <span class="visually-hidden">${this._statusSpoken}</span>
      </p>
      <para-key-conflict-dialog
        ${ref(this._conflictRef)}
        .globalState=${this._globalState}
      ></para-key-conflict-dialog>
      <fizz-conf-dialog ${ref(this._confirmRef)}></fizz-conf-dialog>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-key-bindings-table': KeyBindingsTable;
  }
}
