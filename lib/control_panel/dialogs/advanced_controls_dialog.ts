
import { ParaComponent } from '../../components';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';
import { Logger, getLogger } from '@fizz/logger';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * The Control Panel Settings dialog (the tab label style), opened by the
 * Controls tab's "Control Panel" button. The class and tag keep their
 * "advanced controls" names.
 * @public
 */
@customElement('para-advanced-control-settings-dialog')
export class AdvancedControlSettingsDialog extends ParaComponent {
  private log: Logger = getLogger("AdvancedControlSettingsDialog");
  protected _dialogRef = createRef<Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    this._paraState.settingControls.insert('controlPanel.tabLabelStyle');
    // The caption and exploration bar settings are in Advanced Caption
    // Settings (advanced_captions_dialog.ts), opened from the Captions dialog
  }

  render() {
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.title')}
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), {tag: 'close', text: this.btnText}]}
      >
        <div>
          ${this._paraState.settingControls.getContent('controlPanel.tabs.controls.dialog.tabLabels')}
        </div>
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    resetViews(this._paraState, ['controlPanel.tabs.controls.dialog.tabLabels']);
  }

  /**
   * Show the dialog
   */
  async show() {
    await this._dialogRef.value!.show(() => this._dialogRef.value!.button('close')!.focus());
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'para-advanced-control-settings-dialog': AdvancedControlSettingsDialog;
  }

}