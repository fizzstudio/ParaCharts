
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews, resetSettings } from './dialog_reset';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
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
    /* Why Direct labels is disabled, shown under it: smaller, in the text
       color (no gray, which fails contrast in dark mode) */
    .direct-labels-reason {
      font-size: 0.85em;
      font-style: italic;
      margin: 0.25em 0 0;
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
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="Legend Options"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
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
    // chart reports (isDirectLabelsDrawn), and it's disabled on charts that
    // can't draw direct labels (anything but a line chart with several
    // series), where checking it would change nothing; the reason is shown
    // under it. Hand-built, since its state comes from the chart rather than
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
        const reason = l10n.localize('cpanel.tabs.chart.legend_dialog.direct_labels_unavailable');
        // The reason is visible text, not only the title tooltip: a disabled
        // checkbox can't take focus, so a tooltip never reaches keyboard or
        // screen reader users. aria-describedby ties it to the checkbox for
        // screen readers that announce disabled controls.
        return html`
          <!-- One item in the dialog's column, so the reason sits right
               under the checkbox rather than an item gap away -->
          <div>
            <label class="dialog-toggle" title=${possible ? '' : reason}>
                <!-- live(): compare with the checkbox's actual state, which
                     a click has already changed, not Lit's last value -->
                <input
                    type="checkbox"
                    .checked=${live(drawn)}
                    ?disabled=${!possible}
                    aria-describedby=${possible ? nothing : 'direct-labels-reason'}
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
            ${possible ? nothing : html`
              <p class="direct-labels-reason" id="direct-labels-reason">${reason}</p>`}
          </div>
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