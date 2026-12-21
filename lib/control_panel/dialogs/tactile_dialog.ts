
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
@customElement('para-tactile-settings-dialog')
export class TactileSettingsDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Chart tab): it shows the setting controls; stale_renders.mjs
  // found nothing stale.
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
    paraState.settingControls.insert('chart.isTactileEnabled');
    paraState.settingControls.insert('chart.tactileBrailleGrade');
    paraState.settingControls.insert('chart.tactileLabelMode');
    // Tactile mode's own page size; chart.pageSize applies only outside
    // tactile mode, and isn't in this dialog
    paraState.settingControls.insert('chart.tactilePageSize');
    paraState.settingControls.insert('chart.pageMarginLeft');
    paraState.settingControls.insert('chart.pageMarginRight');
    paraState.settingControls.insert('chart.pageMarginTop');
    paraState.settingControls.insert('chart.pageMarginBottom');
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