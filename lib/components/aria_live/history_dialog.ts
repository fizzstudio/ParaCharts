import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { type Ref, ref, createRef } from 'lit/directives/ref.js';
import * as ui from '../../ui';
import { ParaComponent } from '../../components';

@customElement('para-aria-live-history-dialog')
export class AriaLiveHistoryDialog extends ParaComponent {
  protected _dialogRef: Ref<ui.Dialog> = createRef();

  /**
   * Status bar history.
   */
  @property({type: Array}) history: readonly string[] = [];

  static styles = css`
    .history {
      align-self: stretch;
    }
  `;

  render() {
    const buttons = [{tag: 'ok', text: this._okText}];
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)} 
        .closeLabel=${this._closeText}
        heading=${this._globalState.l10n.localize('cpanel.tabs.description.history_title')} 
        .buttons=${buttons}
      >
        <ul class="history"
        >
          ${
            this.history.map(item => html`
              <li>${item}</li>
            `)
          }
        </ul>
      </fizz-dialog>
    `;
  }

  /**
   * Show the dialog
   */
  async show() {
    //this.history = history;
    // Even though `history` is reactive, the container's `ccHistory` is just
    // getting mutated, so the above assignment won't trigger an update on its own.
    //this.requestUpdate();
    // Focus starts on the close button (×), as in every fizz-dialog (see
    // Dialog.show() in lib/ui/dialog.ts)
    await this._dialogRef.value!.show();
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'para-aria-live-history-dialog': AriaLiveHistoryDialog;
  }

}