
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
@customElement('para-tactile-settings-dialog')
export class TactileSettingsDialog extends SettingControlContainer {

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
    this._paraState.settingControls.insert('chart.isTactileEnabled');
    this._paraState.settingControls.insert('chart.tactileBrailleGrade');
    this._paraState.settingControls.insert('chart.tactileLabelMode');
    // Tactile mode's own page size; chart.pageSize applies only outside
    // tactile mode, and isn't in this dialog
    this._paraState.settingControls.insert('chart.tactilePageSize');
    this._paraState.settingControls.insert('chart.pageMarginLeft');
    this._paraState.settingControls.insert('chart.pageMarginRight');
    this._paraState.settingControls.insert('chart.pageMarginTop');
    this._paraState.settingControls.insert('chart.pageMarginBottom');
  }

  render() {
    return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="Tactile Options"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        ${this._paraState.settingControls.getContent('controlPanel.tabs.chart.tactile.dialog')}
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    resetViews(this._paraState, ['controlPanel.tabs.chart.tactile.dialog']);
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
    'para-tactile-settings-dialog': TactileSettingsDialog;
  }

}