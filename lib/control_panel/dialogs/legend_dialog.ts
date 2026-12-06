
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
@customElement('para-legend-settings-dialog')
export class LegendSettingsDialog extends SettingControlContainer {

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
        document.addEventListener('paranotice', (e: CustomEvent<any>) => {
            if (e.detail.key === 'docView created') {
                if (!this._paraState._legends.length) {
                    const id = `legend-${0}`;
                    this._paraState.settingControls.insert('legend.isAlwaysDrawLegend', { instanceID: id });
                    this._paraState.settingControls.insert('legend.itemOrder', { instanceID: id });
                    this._paraState.settingControls.insert('legend.position', { instanceID: id });
                    if (['bar', 'column', 'line'].includes(this._paraState.type)) {
                        this._paraState.settingControls.insert('legend.useDirectLegends', { instanceID: id });
                    }
                }
                for (let legend of this._paraState._legends) {
                    this._paraState.settingControls.insert('legend.isAlwaysDrawLegend', { instanceID: legend.id });
                    this._paraState.settingControls.insert('legend.itemOrder', { instanceID: legend.id });
                    this._paraState.settingControls.insert('legend.position', { instanceID: legend.id });
                    if (['bar', 'column', 'line'].includes(this._paraState.type)) {
                        this._paraState.settingControls.insert('legend.useDirectLegends', { instanceID: legend.id });
                    }
                }
            }
        });
    }

    render() {
        return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="Legend Settings"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'cancel', text: this.btnText }]}
      >
        ${this._paraState.settingControls.getContent('controlPanel.tabs.chart.legend.dialog')}
      </fizz-dialog>
    `;
    }

    protected _resetToDefaults() {
      resetViews(this._paraState, ['controlPanel.tabs.chart.legend.dialog']);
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
        'para-legend-settings-dialog': LegendSettingsDialog;
    }

}