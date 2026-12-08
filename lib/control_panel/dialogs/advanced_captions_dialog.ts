// ADVANCED CAPTION SETTINGS: the caption and exploration bar settings:
// caption visible, exploration bar visible, caption outside the chart when
// the Control Panel is closed, and exploration bar beside the caption.
// Opened from the Advanced button in the Captions dialog, and hosted by the
// Control Panel. The settings' labels keep their cpanel.tabs.controls.
// advanced_dialog.* keys.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

const ADVANCED_CAPTIONS_VIEW = 'controlPanel.tabs.audio.captions.advanced.dialog';

/**
 * @public
 */
@customElement('para-advanced-captions-dialog')
export class AdvancedCaptionsDialog extends SettingControlContainer {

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
    // The Audio tab also inserts controlPanel.isCaptionVisible, for its
    // Captions checkbox. insert() is keyed by setting, so a second insert
    // replaces the first rather than adding a duplicate.
    this._paraState.settingControls.insert('controlPanel.isCaptionVisible');
    this._paraState.settingControls.insert('controlPanel.isExplorationBarVisible');
    this._paraState.settingControls.insert('controlPanel.caption.isCaptionExternalWhenControlPanelClosed');
    this._paraState.settingControls.insert('controlPanel.caption.isExplorationBarBeside');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.audio.captions_dialog.advanced_title')}
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'cancel', text: this.btnText }]}
      >
        ${this._paraState.settingControls.getContent(ADVANCED_CAPTIONS_VIEW)}
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    resetViews(this._paraState, [ADVANCED_CAPTIONS_VIEW]);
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
    'para-advanced-captions-dialog': AdvancedCaptionsDialog;
  }
}
