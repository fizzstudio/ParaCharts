// KEYBOARD CONTROLS: the dialog opened by "Keyboard controls" on the Controls
// tab. It lists every keyboard control and lets the user change the keys
// (para-key-bindings-table); Reset to defaults, beside OK, puts every key
// back.

import { ParaComponent } from '../../components';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { type KeyBindingsTable } from '../key_bindings_table';
import '../key_bindings_table';

import { Dialog } from '../../ui';
import '../../ui';

import { html } from 'lit';
import { customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * The Keyboard controls dialog: a fizz-dialog around the key bindings table,
 * which does all the work. The dialog adds only Reset to defaults and OK.
 * @internal
 */
@customElement('para-keyboard-controls-dialog')
export class KeyboardControlsDialog extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Controls tab): it shows only l10n and the key
  // bindings table, which checks for itself.
  static rendersOnStateReads = true;

  protected _dialogRef = createRef<Dialog>();
  protected _tableRef = createRef<KeyBindingsTable>();

  static styles = [dialogLayoutStyles];

  // The table inside a dialog with Reset to defaults (secondary) and OK
  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.controls.keys_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._tableRef.value?.resetAll()),
          { tag: 'ok', text: 'OK' },
        ]}
      >
        <para-key-bindings-table
          ${ref(this._tableRef)}
          .globalState=${this._globalState}
        ></para-key-bindings-table>
      </fizz-dialog>
    `;
  }

  /**
   * Show the dialog
   */
  async show() {
    // The table reads the keys when it renders, so it re-renders here to
    // show keys changed since it was last open (by an import, for example)
    this._tableRef.value?.requestUpdate();
    // Focus starts on the close button (×), as in every fizz-dialog, not on
    // the first key in the table
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-keyboard-controls-dialog': KeyboardControlsDialog;
  }
}
