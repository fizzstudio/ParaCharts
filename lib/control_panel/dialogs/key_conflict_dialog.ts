// RESOLVE KEY CONFLICT: opened from the Keyboard controls dialog when the
// user chooses a key that's already used for something else (each key
// belongs to one action, so there's one conflict at a time). It lists the
// actions involved: the one getting the key, then the one that has it, each
// with its keys as they'll be (the key it gives up struck through, in red
// on pink). An action that would be left without a key says "no key", and
// recording starts there at once, so the user can just press its new key;
// "Change key" records one at any time. If that key is taken too, its
// action joins the list. A default key a row no longer has is a gray
// "<key> ↺" button that gives it back; its owner, if any, joins the list
// the same way. On the row getting the key, it means "use my default
// instead", so the pressed key, and the action that had it, drop out. An action
// may be left without a key: OK then turns
// red, and asks "Leave <action> with no assigned key?" before closing.
// Nothing is saved until OK; Cancel drops the whole chain. Either way, the
// caller puts focus back on the key the user was changing.

import { ParaComponent } from '../../components';
import { dialogLayoutStyles, panelButtonStyles } from '../../ui';
import { type ActionArgumentMap } from '../../state/action_map';
import { keyIdFromEvent, splitKeyId } from '../../state/key_combo';

import { Dialog, type ConfirmDialog } from '../../ui';
import '../../ui';

import { html, css, nothing, type TemplateResult } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/** A key binding being edited: a key ID and its arguments */
export interface DraftBinding {
  keyId: string;
  args?: ActionArgumentMap;
}

/** What the conflict dialog needs from the Keyboard controls dialog */
export interface KeyConflictContext {
  /** The action's keys as they are now */
  keysFor(action: string): DraftBinding[];
  /** The action's default keys */
  defaultKeysFor(action: string): DraftBinding[];
  /** The action a key belongs to now, if any, with its arguments */
  ownerOf(keyId: string): { action: string; args?: ActionArgumentMap } | undefined;
  /** A row's label, e.g. "Move the cursor: left" */
  label(action: string, args?: ActionArgumentMap): string;
  /** A key for people, e.g. "Shift+[" */
  formatKey(keyId: string): string;
  /** A key for screen readers, punctuation named, e.g. "Shift+left bracket" */
  spokenKey(keyId: string): string;
  /** A string from the Keyboard controls dialog's strings */
  text(key: string, values?: Record<string, string>): string;
}

/** The change the user asked for: a key for a row, perhaps replacing one */
export interface KeyRequest {
  action: string;
  args?: ActionArgumentMap;
  keyId: string;
  replace?: string;
}

// An action (row) that loses a key, and the key the user gives it instead
interface Loss {
  action: string;
  args?: ActionArgumentMap;
  lost: string;
  newKey?: string;
}

/**
 * The Key already in use dialog (see the top of this file). Its state is
 * the request and the chain of losses; the keys as they'd be after OK (the
 * draft) are worked out again from those on every render, so they never
 * go stale. The live keys aren't changed: resolve() returns the changes.
 * @internal
 */
@customElement('para-key-conflict-dialog')
export class KeyConflictDialog extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Controls tab): it shows only its own state.
  static rendersOnStateReads = true;

  protected _dialogRef = createRef<Dialog>();
  protected _confirmRef = createRef<ConfirmDialog>();
  @state() protected _request: KeyRequest | null = null;
  @state() protected _losses: Loss[] = [];
  // The loss being given a new key
  @state() protected _recording: number | null = null;
  // A key that can't be chosen again here, for the message under the list
  @state() protected _alreadyHere: string | null = null;
  protected _context: KeyConflictContext | null = null;

  static styles = [dialogLayoutStyles, panelButtonStyles, css`
    fizz-dialog {
      --item-gap: 0.5rem;
    }
    table {
      border-collapse: collapse;
    }
    th, td {
      text-align: start;
      padding: 0.3rem 0.75rem 0.3rem 0;
      vertical-align: middle;
    }
    th {
      font-weight: normal;
    }
    .keys {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem;
    }
    kbd {
      font: inherit;
      padding: 0.05rem 0.4rem;
      border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
      border-bottom-width: 2px;
      border-radius: 0.3em;
      white-space: nowrap;
    }
    kbd.new {
      border-color: var(--theme-color, currentColor);
      font-weight: bold;
    }
    /* The action's default keys, in gray, with ↺ where activating it gives
       the action its default key back */
    /* A button like the others (the panel's look), the key in gray */
    td button.default {
      min-width: 0;
      padding: 0.05rem 0.4rem;
      white-space: nowrap;
    }
    td button.default .default-keys {
      color: GrayText;
    }
    /* The key an action gives up */
    del kbd {
      color: var(--warning-color, #b00020);
      background: var(--warning-color-light, #fde0e4);
      border-color: var(--warning-color, #b00020);
    }
    .recording {
      padding: 0.1rem 0.45rem;
      border: 1px dashed currentColor;
      border-radius: 0.3em;
      font-style: italic;
      white-space: nowrap;
    }
    .recording:focus {
      outline: 2px solid var(--theme-color, currentColor);
      outline-offset: 1px;
    }
    button::first-letter {
      text-transform: capitalize;
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    /* Messages: across the dialog, centered, italic, in the theme color */
    .problem {
      align-self: stretch;
      margin: 0;
      min-height: 1.2em;
      text-align: center;
      font-style: italic;
      color: var(--theme-color);
    }
    /* "no key" is a dashed keycap: activate it to record a key. (td button
       wins over the panel's button style.) */
    td .no-key, td button.no-key {
      font: inherit;
      font-weight: bold;
      color: var(--warning-color, #b00020);
      background: none;
      min-width: 0;
      padding: 0.05rem 0.4rem;
      border: 1px dashed var(--warning-color, #b00020);
      border-radius: 0.3em;
      box-shadow: none;
      cursor: pointer;
    }
  `];

  // The keys of every action involved, with the requested key, the keys
  // taken from their owners, and the replacements chosen
  protected _draft(): Map<string, DraftBinding[]> {
    const ctx = this._context!;
    const request = this._request!;
    const draft = new Map<string, DraftBinding[]>();
    // An action's draft list, copied from its keys now the first time
    const keys = (action: string) => {
      if (!draft.has(action)) draft.set(action, ctx.keysFor(action).map(b => ({ ...b })));
      return draft.get(action)!;
    };
    // Take a key from the action that loses it
    const take = (keyId: string) => {
      for (const loss of this._losses) {
        if (loss.lost === keyId) draft.set(loss.action, keys(loss.action).filter(b => b.keyId !== keyId));
      }
    };
    take(request.keyId);
    // The requested row: drop the key it replaces (from that row only) and
    // the requested key wherever this action had it, then add the key with
    // the row's arguments
    const requestLabel = ctx.label(request.action, request.args);
    draft.set(request.action, [
      ...keys(request.action).filter(b => b.keyId !== request.keyId
        && !(request.replace && b.keyId === request.replace && ctx.label(request.action, b.args) === requestLabel)),
      { keyId: request.keyId, args: request.args },
    ]);
    // Each replacement chosen: taken from the action that had it, and given
    // to the action that lost a key
    for (const loss of this._losses) {
      if (!loss.newKey) continue;
      take(loss.newKey);
      keys(loss.action).push({ keyId: loss.newKey, args: loss.args });
    }
    return draft;
  }

  // The losses that follow from the request and the replacements, keeping
  // the replacements already chosen
  protected _computeLosses() {
    const ctx = this._context!;
    const request = this._request!;
    const losses: Loss[] = [];
    // A key given to `except` (the requested row, or a loss getting a new
    // key): whoever owns it now loses it, unless one of these holds
    const add = (keyId: string, except: { action: string; args?: ActionArgumentMap }) => {
      const owner = ctx.ownerOf(keyId);
      // A free key: no one loses it
      if (!owner) return;
      // The key the requested row gives up is free
      if (keyId === request.replace && owner.action === request.action) return;
      // The row getting it is its owner already
      if (owner.action === except.action
        && ctx.label(owner.action, owner.args) === ctx.label(except.action, except.args)) return;
      // Already listed
      if (losses.some(loss => loss.lost === keyId)) return;
      // A replacement already chosen for this loss is kept
      const previous = this._losses.find(loss => loss.lost === keyId && loss.action === owner.action);
      losses.push({ action: owner.action, args: owner.args, lost: keyId, newKey: previous?.newKey });
    };
    add(request.keyId, request);
    // Follow the chain: a loss's new key may have an owner of its own, who
    // joins the list. The list grows inside the loop, so this is an index
    // loop, not for…of over a copy.
    for (let i = 0; i < losses.length; i++) {
      if (losses[i].newKey) add(losses[i].newKey!, losses[i]);
    }
    this._losses = losses;
  }

  // A row's keys in the draft (an action with arguments has a row per meaning)
  protected _rowKeys(draft: Map<string, DraftBinding[]>, action: string, args?: ActionArgumentMap) {
    const ctx = this._context!;
    const label = ctx.label(action, args);
    return (draft.get(action) ?? ctx.keysFor(action)).filter(b => ctx.label(action, b.args) === label);
  }

  // A localized message with one value in bold, e.g. "<b>U</b> is already
  // used here."
  protected _emphasize(key: string, name: string, value: string): TemplateResult {
    const [before, after = ''] = this._context!.text(key).split(`{${name}}`);
    return html`${before}<strong>${value}</strong>${after}`;
  }

  // The listed actions that would be left without a key
  protected _withoutKey(): Loss[] {
    if (!this._context || !this._request) return [];
    const draft = this._draft();
    return this._losses.filter(loss => !this._rowKeys(draft, loss.action, loss.args).length);
  }

  // OK's check before closing: leaving actions without a key needs a yes
  protected async _confirmNoKey(): Promise<boolean> {
    const ctx = this._context!;
    const names = this._withoutKey().map(loss => ctx.label(loss.action, loss.args));
    if (!names.length) return true;
    // "A", or "A, B and C"
    const and = ctx.text('conflict_dialog.and');
    const actions = names.length === 1 ? names[0]
      : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`;
    return this._confirmRef.value!.show(
      this._emphasize('conflict_dialog.confirm_no_key', 'actions', actions),
      ctx.text('conflict_dialog.cancel'), ctx.text('conflict_dialog.ok'));
  }

  // Keys already used in this dialog, which can't be chosen again here
  protected _chosen(): string[] {
    return [this._request!.keyId, ...this._losses.flatMap(loss => loss.newKey ? [loss.newKey] : [])];
  }

  // Focus an element once Lit has rendered it
  protected async _focus(selector: string) {
    await this.updateComplete;
    (this.shadowRoot?.querySelector(selector) as HTMLElement | null)?.focus();
  }

  // Record a new key for a listed action: its Change key button turns into
  // the recording field, which takes focus
  protected _startRecording(index: number) {
    this._recording = index;
    this._alreadyHere = null;
    this._focus('.recording');
  }

  // Keys in the recording field, as in the Keyboard controls table: Tab
  // leaves (focus is never trapped), Escape cancels back to Change key,
  // and any other combination with a key besides modifiers is the choice
  protected _onRecordingKeydown(event: KeyboardEvent, index: number) {
    if (event.key === 'Tab') {
      this._recording = null;
      return;
    }
    // Kept from the page, the browser and the dialog (Escape would close it)
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      this._recording = null;
      this._alreadyHere = null;
      this._focus(`button[data-change="${index}"]`);
      return;
    }
    // A held key repeats; only the first press counts
    if (event.repeat) return;
    const keyId = keyIdFromEvent(event);
    // Modifiers alone aren't a shortcut: wait for the key
    if (!keyId || !splitKeyId(keyId).key) return;
    this._acceptKey(index, keyId);
  }

  // A new key for a listed action, recorded or its default: refused if
  // already used in this dialog, otherwise used (its owner, if any, joins
  // the list)
  protected _acceptKey(index: number, keyId: string) {
    if (this._chosen().includes(keyId)) {
      this._alreadyHere = keyId;
      return;
    }
    this._alreadyHere = null;
    const losses = [...this._losses];
    losses[index] = { ...losses[index], newKey: keyId };
    this._losses = losses;
    this._recording = null;
    this._computeLosses();
    this._focusNext();
  }

  // The requested row goes back to one of its default keys (its ↺
  // button): that key is used instead of the one the user pressed, so the
  // pressed key's owner leaves the list, and the default's owner, if any,
  // joins it
  protected _restoreDefault(keyId: string) {
    if (this._losses.some(loss => loss.newKey === keyId)) {
      this._alreadyHere = keyId;
      return;
    }
    this._alreadyHere = null;
    this._request = { ...this._request!, keyId };
    // The losses followed from the old key, so they start over
    this._losses = [];
    this._computeLosses();
    this._focusNext();
  }

  // Ready for the next step: recording a key for the first action left
  // without one, or OK when every action has a key
  protected async _focusNext() {
    // Wait for the dialog too: its buttons re-render (OK may turn red)
    await this.updateComplete;
    await this._dialogRef.value?.updateComplete;
    const needing = this._withoutKey()[0];
    if (needing) {
      this._startRecording(this._losses.indexOf(needing));
      return;
    }
    this._dialogRef.value?.button('apply')?.focus();
  }

  render() {
    // One fizz-dialog, always rendered (its contents change), so it's ready
    // to show when a conflict comes up
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${this._context ? this._context.text('conflict_dialog.title') : ''}
        .buttons=${this._buttons()}
      >
        ${this._renderContent()}
      </fizz-dialog>
      <fizz-conf-dialog ${ref(this._confirmRef)}></fizz-conf-dialog>
    `;
  }

  // Cancel, and OK: in the warning color while an action would be left
  // without a key, when its closeHook asks first (and stays open on no)
  protected _buttons() {
    const t = (key: string) => this._context?.text(`conflict_dialog.${key}`) ?? key;
    return [
      { tag: 'cancel', text: t('cancel'), secondary: true },
      {
        tag: 'apply', text: t('ok'), warning: this._withoutKey().length > 0,
        closeHook: () => this._confirmNoKey(),
      },
    ];
  }

  // A row's keys as they'll be: the defaults it lacks as "<key> ↺" buttons,
  // the key it gives up struck through, new keys in bold, the rest plain,
  // or "no key". The keycaps are aria-hidden, with hidden text that names
  // punctuation and says which key is removed or new. `index` is the loss's
  // row; undefined for the requested row, whose ↺ means "use this default
  // instead".
  protected _renderKeys(draft: Map<string, DraftBinding[]>, action: string, args: ActionArgumentMap | undefined,
    removed: string[], added: string[], index?: number) {
    const ctx = this._context!;
    const keys = this._rowKeys(draft, action, args);
    // Default keys the row no longer has (and isn't shown giving up), first
    const label = ctx.label(action, args);
    const defaults = ctx.defaultKeysFor(action)
      .filter(b => ctx.label(action, b.args) === label)
      .map(b => b.keyId)
      .filter(id => !keys.some(k => k.keyId === id) && !removed.includes(id));
    return html`
      <div class="keys">
        ${defaults.map(keyId => html`
          <button
            class="default"
            aria-label=${ctx.text('conflict_dialog.use_default_label', { action: label, keys: ctx.spokenKey(keyId) })}
            title=${ctx.text('conflict_dialog.use_default_label', { action: label, keys: ctx.formatKey(keyId) })}
            @click=${() => index === undefined ? this._restoreDefault(keyId) : this._acceptKey(index, keyId)}
          ><span class="default-keys">${ctx.formatKey(keyId)}</span> ↺</button>
        `)}
        ${removed.map(keyId => html`
          <del>
            <kbd aria-hidden="true">${ctx.formatKey(keyId)}</kbd>
            <span class="visually-hidden">${ctx.text('conflict_dialog.removed')}: ${ctx.spokenKey(keyId)}</span>
          </del>
        `)}
        ${keys.map(b => added.includes(b.keyId) ? html`
          <kbd class="new" aria-hidden="true">${ctx.formatKey(b.keyId)}</kbd>
          <span class="visually-hidden">${ctx.text('conflict_dialog.new')}: ${ctx.spokenKey(b.keyId)}</span>
        ` : html`
          <kbd aria-hidden="true">${ctx.formatKey(b.keyId)}</kbd>
          <span class="visually-hidden">${ctx.spokenKey(b.keyId)}</span>
        `)}
        ${keys.length ? nothing
          : index === undefined ? html`<span class="no-key">${ctx.text('conflict_dialog.no_key')}</span>`
          : html`
            <button
              class="no-key"
              aria-label=${ctx.text('conflict_dialog.change_key_label', { action: label })}
              @click=${() => this._startRecording(index)}
            >${ctx.text('conflict_dialog.no_key')}</button>
          `}
      </div>
    `;
  }

  // The table: the requested row first (no Change key: its key is the one
  // the user just chose), then a row per loss with Change key or the
  // recording field; under it, the "already chosen here" message
  protected _renderContent() {
    const ctx = this._context;
    const request = this._request;
    if (!ctx || !request) return nothing;
    const draft = this._draft();
    const t = (key: string, values?: Record<string, string>) => ctx.text(`conflict_dialog.${key}`, values);
    return html`
      <table>
        <tbody>
          <tr>
            <th scope="row">${ctx.label(request.action, request.args)}</th>
            <td>${this._renderKeys(draft, request.action, request.args,
              request.replace ? [request.replace] : [], [request.keyId])}</td>
            <td></td>
          </tr>
          ${this._losses.map((loss, index) => html`
            <tr>
              <th scope="row">${ctx.label(loss.action, loss.args)}</th>
              <td>${this._renderKeys(draft, loss.action, loss.args, [loss.lost],
                loss.newKey ? [loss.newKey] : [], index)}</td>
              <td>
                ${this._recording === index ? html`
                  <span
                    class="recording"
                    tabindex="0"
                    role="application"
                    aria-label=${ctx.text('capture', { action: ctx.label(loss.action, loss.args) })}
                    @keydown=${(e: KeyboardEvent) => this._onRecordingKeydown(e, index)}
                    @keyup=${(e: KeyboardEvent) => e.stopPropagation()}
                    @blur=${() => { if (this._recording === index) this._recording = null; }}
                  >${ctx.text('recording')}</span>
                ` : html`
                  <button
                    data-change=${index}
                    aria-label=${t('change_key_label', { action: ctx.label(loss.action, loss.args) })}
                    @click=${() => this._startRecording(index)}
                  >${t('change_key')}</button>
                `}
              </td>
            </tr>
          `)}
        </tbody>
      </table>
      <p class="problem" role="status">${this._alreadyHere
        ? html`<span aria-hidden="true">${this._emphasize('conflict_dialog.chosen_here', 'keys', ctx.formatKey(this._alreadyHere))}</span><span class="visually-hidden">${ctx.text('conflict_dialog.chosen_here', { keys: ctx.spokenKey(this._alreadyHere) })}</span>`
        : nothing}</p>
    `;
  }

  /**
   * Show the conflict for a requested key. Resolves, if the user presses
   * OK, with every changed action's keys (the requested row's action, the
   * actions that lose a key, and their new keys) and the key the requested
   * row ends up with (the one asked for, or a default the user went back
   * to); or with null if they cancel.
   */
  async resolve(context: KeyConflictContext, request: KeyRequest)
    : Promise<{ changes: Map<string, DraftBinding[]>; keyId: string } | null> {
    // A fresh start for this conflict
    this._context = context;
    this._request = request;
    this._losses = [];
    this._recording = null;
    this._alreadyHere = null;
    this._computeLosses();
    await this.updateComplete;
    // The dialog renders its new buttons before it's shown
    await this._dialogRef.value!.updateComplete;
    // Once open, focus goes to the first action left without a key
    // (recording), or to OK
    const tag = await this._dialogRef.value!.show(() => this._focusNext());
    // The result is read before the state is cleared
    const result = tag === 'apply' ? { changes: this._draft(), keyId: this._request!.keyId } : null;
    this._request = null;
    this._context = null;
    return result;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-key-conflict-dialog': KeyConflictDialog;
  }
}
