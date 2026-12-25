
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';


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

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    paraState.settingControls.insert('controlPanel.sparkBrailleCellLayout');
    paraState.settingControls.insert('controlPanel.sparkBrailleFill');
    paraState.settingControls.insert('controlPanel.sparkBrailleLabelPosition');
    paraState.settingControls.insert('controlPanel.sparkBrailleLabelGap');
    paraState.settingControls.insert('controlPanel.isSparkBrailleSixDot');
    paraState.settingControls.insert('controlPanel.sparkBrailleCellCount');
  }

  render() {
    const controls = this._paraState.settingControls;
    const isLabelOff = this._paraState.config.controlPanel.sparkBrailleLabelPosition === 'none';
    return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${this._globalState.l10n.localize('cpanel.tabs.chart.sparkbraille_dialog.title')}
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        ${controls.info('controlPanel.sparkBrailleCellLayout')?.render()}
        ${controls.info('controlPanel.sparkBrailleFill')?.render()}
        ${controls.info('controlPanel.sparkBrailleLabelPosition')?.render()}
        <!-- Disabled with the series label off, where it has no effect -->
        ${controls.info('controlPanel.sparkBrailleLabelGap')?.render({ disabled: isLabelOff })}
        ${controls.info('controlPanel.isSparkBrailleSixDot')?.render()}
        ${controls.info('controlPanel.sparkBrailleCellCount')?.render()}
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