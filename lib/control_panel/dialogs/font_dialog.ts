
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
    // Whether the chart's font and the caption's follow each other (no
    // matching, match caption, set caption; font_link.ts), under the family
    this._paraState.settingControls.insert('chart.fontLink');
    this._paraState.settingControls.insert('chart.fontScale');
    // The text's weight, thin to black (Minimal mode sets a light 300)
    this._paraState.settingControls.insert('chart.fontWeight');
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
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        <!-- The chart's font family first, disabled while the chart matches
             the caption's font (chart.fontLink 'matchCaption'), when it has
             no effect; then the rest, the caption font link among them -->
        ${this._paraState.settingControls.info('chart.fontFamily')?.render({
          disabled: this._paraState.config.chart.fontLink === 'matchCaption',
        })}
        ${this._paraState.settingControls.getContent('controlPanel.tabs.chart.font.dialog',
          ['chart.fontFamily'])}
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
      draft.chart.fontWeight = defaultConfig.chart.fontWeight;
      draft.chart.fontLink = defaultConfig.chart.fontLink;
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