// RESOLVE KEY CONFLICT: opened from the Keyboard controls dialog when the
// user chooses a key that's already used for something else (each key
// belongs to one action, so there's one conflict at a time). It lists the
// actions involved: the one getting the key, then the one that has it, each
// with its keys as they'll be. An action that would be left without a key
// says "no key" and needs another; "Change key" records one in place. If
// that key is taken too, its action joins the list. OK is enabled once no
// action in the list is left without a key (an action that only loses an
// extra key is fine). Nothing is saved until OK; Cancel drops the whole
// chain. Either way, the caller puts focus back on the key the user was
// changing.

import { ParaComponent } from '../../components';
import { dialogLayoutStyles } from '../../ui';
import { type ActionArgumentMap } from '../../state/action_map';
import { keyIdFromEvent, splitKeyId } from '../../state/key_combo';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css, nothing } from 'lit';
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
  /** The action a key belongs to now, if any, with its arguments */
  ownerOf(keyId: string): { action: string; args?: ActionArgumentMap } | undefined;
  /** A row's label, e.g. "Move the cursor: left" */
  label(action: string, args?: ActionArgumentMap): string;
  /** A key for people, e.g. "Shift+[" */
  formatKey(keyId: string): string;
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
 * @internal
 */
@customElement('para-key-conflict-dialog')
export class KeyConflictDialog extends ParaComponent {
  protected _dialogRef = createRef<Dialog>();
  @state() protected _request: KeyRequest | null = null;
  @state() protected _losses: Loss[] = [];
  // The loss being given a new key
  @state() protected _recording: number | null = null;
  @state() protected _problem = '';
  protected _context: KeyConflictContext | null = null;

  static styles = [dialogLayoutStyles, css`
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
      border-color: var(--fizz-theme-color, currentColor);
      font-weight: bold;
    }
    del kbd {
      opacity: 0.6;
    }
    .no-key {
      font-weight: bold;
      color: var(--para-warning-color, #b00020);
    }
    .recording {
      padding: 0.1rem 0.45rem;
      border: 1px dashed currentColor;
      border-radius: 0.3em;
      font-style: italic;
      white-space: nowrap;
    }
    .recording:focus {
      outline: 2px solid var(--fizz-theme-color, currentColor);
      outline-offset: 1px;
    }
    button::first-letter {
      text-transform: capitalize;
    }
    .problem {
      margin: 0;
      min-height: 1.2em;
    }
  `];

  // The keys of every action involved, with the requested key, the keys
  // taken from their owners, and the replacements chosen
  protected _draft(): Map<string, DraftBinding[]> {
    const ctx = this._context!;
    const request = this._request!;
    const draft = new Map<string, DraftBinding[]>();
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
    const requestLabel = ctx.label(request.action, request.args);
    draft.set(request.action, [
      ...keys(request.action).filter(b => b.keyId !== request.keyId
        && !(request.replace && b.keyId === request.replace && ctx.label(request.action, b.args) === requestLabel)),
      { keyId: request.keyId, args: request.args },
    ]);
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
    const add = (keyId: string, except: { action: string; args?: ActionArgumentMap }) => {
      const owner = ctx.ownerOf(keyId);
      if (!owner) return;
      // The key the requested row gives up is free
      if (keyId === request.replace && owner.action === request.action) return;
      if (owner.action === except.action
        && ctx.label(owner.action, owner.args) === ctx.label(except.action, except.args)) return;
      if (losses.some(loss => loss.lost === keyId)) return;
      const previous = this._losses.find(loss => loss.lost === keyId && loss.action === owner.action);
      losses.push({ action: owner.action, args: owner.args, lost: keyId, newKey: previous?.newKey });
    };
    add(request.keyId, request);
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

  // OK once no action in the list is left without a key
  protected _canApply(): boolean {
    if (!this._context || !this._request) return false;
    const draft = this._draft();
    return this._losses.every(loss => this._rowKeys(draft, loss.action, loss.args).length > 0);
  }

  // Keys already used in this dialog, which can't be chosen again here
  protected _chosen(): string[] {
    return [this._request!.keyId, ...this._losses.flatMap(loss => loss.newKey ? [loss.newKey] : [])];
  }

  protected async _focus(selector: string) {
    await this.updateComplete;
    (this.shadowRoot?.querySelector(selector) as HTMLElement | null)?.focus();
  }

  protected _startRecording(index: number) {
    this._recording = index;
    this._problem = '';
    this._focus('.recording');
  }

  protected _onRecordingKeydown(event: KeyboardEvent, index: number) {
    if (event.key === 'Tab') {
      this._recording = null;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') {
      this._recording = null;
      this._focus(`button[data-change="${index}"]`);
      return;
    }
    if (event.repeat) return;
    const keyId = keyIdFromEvent(event);
    if (!keyId || !splitKeyId(keyId).key) return;
    const ctx = this._context!;
    if (this._chosen().includes(keyId)) {
      this._problem = ctx.text('conflict_dialog.chosen_here', { keys: ctx.formatKey(keyId) });
      return;
    }
    const losses = [...this._losses];
    losses[index] = { ...losses[index], newKey: keyId };
    this._losses = losses;
    this._recording = null;
    this._computeLosses();
    this._focusNext();
  }

  // OK if it's enabled; otherwise the first action that still needs a key
  protected async _focusNext() {
    await this.updateComplete;
    await this._dialogRef.value?.updateComplete;
    if (this._canApply()) {
      this._dialogRef.value?.button('apply')?.focus();
      return;
    }
    const draft = this._draft();
    const index = this._losses.findIndex(loss => !this._rowKeys(draft, loss.action, loss.args).length);
    (this.shadowRoot?.querySelector(`button[data-change="${index}"]`) as HTMLElement | null)?.focus();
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
    `;
  }

  protected _buttons() {
    const t = (key: string) => this._context?.text(`conflict_dialog.${key}`) ?? key;
    return [
      { tag: 'cancel', text: t('cancel'), secondary: true },
      { tag: 'apply', text: t('ok'), disabled: !this._canApply() },
    ];
  }

  protected _renderKeys(draft: Map<string, DraftBinding[]>, action: string, args: ActionArgumentMap | undefined,
    removed: string[], added: string[]) {
    const ctx = this._context!;
    const keys = this._rowKeys(draft, action, args);
    return html`
      <div class="keys">
        ${removed.map(keyId => html`
          <del aria-label=${`${ctx.text('conflict_dialog.removed')}: ${ctx.formatKey(keyId)}`}>
            <kbd>${ctx.formatKey(keyId)}</kbd>
          </del>
        `)}
        ${keys.map(b => html`<kbd class=${added.includes(b.keyId) ? 'new' : ''}>${ctx.formatKey(b.keyId)}</kbd>`)}
        ${keys.length ? nothing : html`<span class="no-key">${ctx.text('conflict_dialog.no_key')}</span>`}
      </div>
    `;
  }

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
              <td>${this._renderKeys(draft, loss.action, loss.args, [loss.lost], loss.newKey ? [loss.newKey] : [])}</td>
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
      <p class="problem" role="status">${this._problem}</p>
    `;
  }

  /**
   * Show the conflict for a requested key. Resolves with every changed
   * action's keys if the user presses OK (the requested row's action, the
   * actions that lose a key, and their new keys), or null if they cancel.
   */
  async resolve(context: KeyConflictContext, request: KeyRequest): Promise<Map<string, DraftBinding[]> | null> {
    this._context = context;
    this._request = request;
    this._losses = [];
    this._recording = null;
    this._problem = '';
    this._computeLosses();
    await this.updateComplete;
    // The dialog renders its new buttons before it's shown
    await this._dialogRef.value!.updateComplete;
    const tag = await this._dialogRef.value!.show(() => this._focusNext());
    const result = tag === 'apply' ? this._draft() : null;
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
