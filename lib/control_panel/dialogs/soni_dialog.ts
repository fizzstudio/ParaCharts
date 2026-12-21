
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton, DIALOG_SLIDER_OPTIONS } from '../../ui';
import { resetViews } from './dialog_reset';
import { HERTZ } from '../../common/constants';
import { SONI_RIFF_SPEEDS } from '../../chart_types';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';



/**
 * @public
 */
@customElement('para-soni-settings-dialog')
export class SoniSettingsDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Audio tab): it shows the setting controls only.
  static rendersOnStateReads = true;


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
    paraState.settingControls.insert('sonification.isNotificationEnabled');
    paraState.settingControls.insert('sonification.hertzLower');
    paraState.settingControls.insert('sonification.hertzUpper');
    paraState.settingControls.insert('sonification.isRiffEnabled');
    paraState.settingControls.insert('sonification.isArpeggiateChords');
    paraState.settingControls.insert('sonification.riffSpeedIndex');
  }

  render() {
    return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="Sonification Options"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        <!-- Sliders show their label above the track, so every track starts
             at the left edge -->
        ${this._paraState.settingControls.getContent('controlPanel.tabs.audio.sonification.dialog',
          [], { slider: DIALOG_SLIDER_OPTIONS })}
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    resetViews(this._paraState, ['controlPanel.tabs.audio.sonification.dialog']);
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
    'para-soni-settings-dialog': SoniSettingsDialog;
  }

}