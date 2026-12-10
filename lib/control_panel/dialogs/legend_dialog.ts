
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews, resetSettings } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { live } from 'lit/directives/live.js';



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
    /* The hand-built direct labels checkbox, laid out and capitalized like
       the generated ones */
    label.dialog-toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.25em;
    }
    label.dialog-toggle input {
      margin-inline-start: 0;
    }
    label.dialog-toggle span {
      display: inline-block;
    }
    label.dialog-toggle span::first-letter {
      text-transform: uppercase;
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
        <!-- The master switch (legend.isDrawLegend, "Show legend") first, then
             direct labels, then the per-legend settings, including "Always
             show legend" (isAlwaysDrawLegend). The Chart tab's Show legend
             drives both; here they're separate. The Chart tab inserts the
             master switch's control. -->
        ${this._paraState.settingControls.info('legend.isDrawLegend')?.render()}
        ${this._renderDirectLabels()}
        ${this._paraState.settingControls.getContent('controlPanel.tabs.chart.legend.dialog')}
      </fizz-dialog>
    `;
    }

    // A checkbox for chart.hasDirectLabels. Its checked state is what the
    // chart reports (isDirectLabelsDrawn), and it's disabled, with a tooltip
    // saying why, on charts that can't draw direct labels (anything but a
    // line chart with several series), where checking it would change
    // nothing. Hand-built, since its state comes from the chart rather than
    // straight from the setting.
    protected _renderDirectLabels() {
        const l10n = this._globalState.l10n;
        let drawn = false;
        let possible = false;
        try {
            drawn = this._paraState.chartInfo.isDirectLabelsDrawn();
            possible = this._paraState.chartInfo.canDrawDirectLabels();
        } catch {
            // No chart yet
        }
        // KNOWN ISSUE: the reason it's disabled is only in the label's title
        // tooltip. A disabled checkbox can't take focus, so keyboard and
        // screen reader users never get the reason.
        return html`
            <label class="dialog-toggle"
                title=${possible ? '' : l10n.localize('cpanel.tabs.chart.legend_dialog.direct_labels_unavailable')}
            >
                <!-- live(): compare with the checkbox's actual state, which
                     a click has already changed, not Lit's last value -->
                <input
                    type="checkbox"
                    .checked=${live(drawn)}
                    ?disabled=${!possible}
                    @change=${(e: Event) => {
                        const on = (e.target as HTMLInputElement).checked;
                        this._paraState.updateConfig(draft => {
                            draft.chart.hasDirectLabels = on;
                        });
                        // Re-render, so the box shows what the chart now draws
                        this.requestUpdate();
                    }}
                >
                <span>${l10n.localize('cpanel.tabs.chart.legend_dialog.direct_labels')}</span>
            </label>
        `;
    }

    protected _resetToDefaults() {
      // The master switch and direct labels, then the per-legend settings
      resetSettings(this._paraState, ['legend.isDrawLegend', 'chart.hasDirectLabels']);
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