
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
// FONT UNIFICATION (Plan A): defaults for the Reset button
import { defaultConfig } from '../../config/config_defaults';



/**
 * @public
 */
@customElement('para-font-settings-dialog')
export class FontSettingsDialog extends SettingControlContainer {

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
    this._paraState.settingControls.insert('chart.fontFamily');
    this._paraState.settingControls.insert('chart.fontScale');
  }

  render() {
    // FONT UNIFICATION (Plan A): title localized (was the literal
    // "Font Settings"). btnText stays unlocalized ('OK'), as in the other
    // dialogs; localizing it is a separate, cross-dialog change.
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.font_dialog.title')}
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'cancel', text: this.btnText }]}
      >
        ${this._paraState.settingControls.getContent('controlPanel.tabs.chart.font.dialog')}
      </fizz-dialog>
    `;
  }

  // FONT UNIFICATION (Plan A): back to the defaults. At the default family,
  // --chart-font-family hands control back to page CSS
  // (--paracharts-chart-font-family; see parachart.ts).
  protected _resetToDefaults() {
    this._paraState.updateConfig(draft => {
      draft.chart.fontFamily = defaultConfig.chart.fontFamily;
      draft.chart.fontScale = defaultConfig.chart.fontScale;
    });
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
    'para-font-settings-dialog': FontSettingsDialog;
  }

}