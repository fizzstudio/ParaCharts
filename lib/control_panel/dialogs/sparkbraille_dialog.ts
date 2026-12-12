
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';


/**
 * @public
 */
@customElement('para-sparkbraille-settings-dialog')
export class SparkBrailleSettingsDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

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
    this._paraState.settingControls.insert('controlPanel.isSparkBrailleCompact');
  }

  render() {
    return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="SparkBraille Options"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        ${this._paraState.settingControls.getContent('controlPanel.tabs.chart.sparkbraille.dialog')}
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    resetViews(this._paraState, ['controlPanel.tabs.chart.sparkbraille.dialog']);
  }

  /**
   * Show the dialog
   */
  async show() {
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-sparkbraille-settings-dialog': SparkBrailleSettingsDialog;
  }

}