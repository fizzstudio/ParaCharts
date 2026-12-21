// IMPORT PREFERENCES: confirms an import before it changes anything. It
// lists every saved preference the file would change, as "current →
// imported", each with a checkbox (all checked to start), so the user can
// choose which to take; unchecked ones keep their current value. Opened from
// the "Your preferences" group in Advanced Settings.
// RESET ALL uses it too (Advanced Settings' Reset all group), with its own
// strings (stringsKey 'reset_dialog'), listing "current → default".

import { ParaComponent } from '../../components';
import { dialogLayoutStyles } from '../../ui';
import { type PreferenceChange } from '../../state/preference_manager';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * The Import Preferences dialog. Used through confirm(), which fills in the
 * changes, shows the dialog and resolves with the user's choice; it holds
 * no state between imports.
 * @public
 */
@customElement('para-import-preferences-dialog')
export class ImportPreferencesDialog extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Controls tab): it shows only its own properties,
  // set by Advanced Controls.
  static rendersOnStateReads = true;


  protected _dialogRef = createRef<ui.Dialog>();

  /** The changes to list, from UserPreferenceManager.previewImport() */
  @property({ attribute: false }) changes: readonly PreferenceChange[] = [];
  /** Entries in the file that weren't recognized */
  @property({ type: Number }) skipped = 0;
  /**
   * Where its strings are, under cpanel.tabs.controls: 'import_dialog', or
   * 'reset_dialog' for Reset all. Each has title, intro, select_all,
   * select_none, confirm, cancel, default, on and off.
   */
  @property() stringsKey = 'import_dialog';
  // The keys of the checked changes. Replaced, never changed in place, so
  // Lit sees each change and re-renders (the Import button's disabled state
  // depends on it).
  @state() protected _selected = new Set<string>();

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 0.75rem;
    }
    p {
      margin: 0;
      max-width: 32rem;
    }
    .select-buttons {
      display: flex;
      gap: 0.5rem;
    }
    .select-buttons button::first-letter {
      text-transform: capitalize;
    }
    /* The list scrolls on its own, so a long import keeps the intro and the
       buttons in view */
    ul {
      list-style: none;
      margin: 0;
      padding: 0.25rem 0.5rem;
      max-height: 18rem;
      overflow-y: auto;
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
      min-width: 20rem;
    }
    li + li {
      margin-top: 0.35rem;
    }
    /* Checkbox beside a label that can wrap; aligned on the first line */
    label {
      display: flex;
      align-items: baseline;
      gap: 0.4rem;
    }
    input[type="checkbox"] {
      margin-inline-start: 0;
    }
    /* Setting labels are lowercase strings; ::first-letter needs a block
       or inline-block box to apply */
    .label::first-letter {
      text-transform: uppercase;
    }
    .label {
      display: inline-block;
    }
    .values {
      opacity: 0.8;
    }
  `];

  // The intro, the skipped count (if any), Select all / Select none, and
  // the list of changes; Cancel and Import are fizz-dialog's footer buttons
  render() {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.controls.${this.stringsKey}.${k}`);
    // The footer button strings are lowercase; capitalized here, since
    // fizz-dialog renders them itself, out of reach of ::first-letter
    const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
    // Import is disabled with nothing checked, so it can't mean "change
    // nothing" (Cancel does that)
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${key('title')}
        .buttons=${[
          { tag: 'cancel', text: cap(key('cancel')), secondary: true },
          { tag: 'confirm', text: cap(key('confirm')), disabled: !this._selected.size },
        ]}
      >
        <p>${key('intro')}</p>
        ${this.skipped
          ? html`<p>${key('skipped').replace('{count}', String(this.skipped))}</p>`
          : nothing}
        <div class="select-buttons">
          <button @click=${() => this._selectAll(true)}>${key('select_all')}</button>
          <button @click=${() => this._selectAll(false)}>${key('select_none')}</button>
        </div>
        <ul>
          <!-- One row per change: checkbox, label, "current → imported" -->
          ${this.changes.map(change => html`
            <li>
              <label>
                <input
                  type="checkbox"
                  .checked=${this._selected.has(change.key)}
                  @change=${(e: Event) => this._toggle(change.key, (e.target as HTMLInputElement).checked)}
                >
                <span>
                  <span class="label">${change.label}</span>:
                  <span class="values">
                    ${this._formatValue(change.from, change.defaultValue)}
                    → ${this._formatValue(change.to, change.defaultValue)}
                  </span>
                </span>
              </label>
            </li>
          `)}
        </ul>
      </fizz-dialog>
    `;
  }

  // A value for people: on/off for booleans; "default", with the default
  // value where it's known, for a value at its default
  protected _formatValue(value: unknown, defaultValue: unknown): string {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.controls.${this.stringsKey}.${k}`);
    const format = (v: unknown) => typeof v === 'boolean' ? key(v ? 'on' : 'off') : String(v);
    if (value === undefined) {
      return defaultValue === undefined
        ? key('default')
        : `${key('default')} (${format(defaultValue)})`;
    }
    return format(value);
  }

  // One checkbox changed: a new Set with the key added or removed
  protected _toggle(key: string, on: boolean) {
    const selected = new Set(this._selected);
    if (on) selected.add(key); else selected.delete(key);
    this._selected = selected;
  }

  // Select all (every listed change) or Select none
  protected _selectAll(on: boolean) {
    this._selected = on ? new Set(this.changes.map(change => change.key)) : new Set();
  }

  /**
   * Show the changes, all selected. Resolves with the keys of the changes
   * to apply, or null if the user cancels.
   */
  async confirm(changes: readonly PreferenceChange[], skipped: number): Promise<string[] | null> {
    this.changes = changes;
    this.skipped = skipped;
    // Every change checked to start
    this._selected = new Set(changes.map(change => change.key));
    // Render the new list before the dialog opens
    await this.updateComplete;
    // Resolves with the tag of the button that closed the dialog
    // Focus starts on the close button (×), at the top, so the list of
    // changes is read before reaching Import
    const tag = await this._dialogRef.value!.show();
    // Anything but Import, or Reset (Cancel, Escape, the close button) is
    // a cancel
    return tag === 'confirm' ? [...this._selected] : null;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-import-preferences-dialog': ImportPreferencesDialog;
  }
}
