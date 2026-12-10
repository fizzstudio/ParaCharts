import { ControlPanelTabPanel } from './tab_panel';

import {
  html, css,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { createRef, ref } from 'lit/directives/ref.js';
import { FontSettingsDialog } from '../dialogs/font_dialog';
// The SparkBraille settings are on the Data tab, beside its checkbox, and
// the Marker settings on the Annotations tab
import { TactileSettingsDialog } from '../dialogs';
import { settingWithGear, gearStyles } from '../../ui';
import { PopupSettingsDialog } from '../../view/popup';
import { LegendSettingsDialog } from '../dialogs/legend_dialog';


/**
 * The Chart tab, in three columns: size and y range; this chart type's own
 * options and popups (gear: Popup Settings); and the chart-wide dialogs:
 * Tactile mode and Custom font with gears, and a Legend settings button.
 */
@customElement('para-chart-panel')
export class ChartPanel extends ControlPanelTabPanel {
  protected _fontDialogRef = createRef<FontSettingsDialog>();
  protected _tactileDialogRef = createRef<TactileSettingsDialog>();
  protected _popupDialogRef = createRef<PopupSettingsDialog>();
  protected _legendDialogRef = createRef<LegendSettingsDialog>();

  static styles = [
    ...ControlPanelTabPanel.styles,
    gearStyles,
    css`
      /* Three columns like the Audio tab's (size; this chart's own options
         with popups; the settings dialogs), left- and top-aligned, as tall
         as the tallest, with a faint border between them */
      .tab-content {
        padding: 0.75em;
        gap: 0.75rem;
        align-items: stretch;
      }
      .tab-content > section {
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        gap: 0.5em;
        white-space: nowrap;
      }
      .tab-content > section + section {
        border-inline-start: 1px solid color-mix(in srgb, currentColor 12%, transparent);
        padding-inline-start: 0.75rem;
      }
      button::first-letter {
        text-transform: capitalize;
      }
    `
  ];

  connectedCallback() {
    super.connectedCallback();
    // Tactile mode is also in the Tactile dialog, which inserts it too
    this._paraState.settingControls.insert('chart.isTactileEnabled');
    // Custom font: a placeholder for now, with no effect yet
    this._paraState.settingControls.insert('chart.isCustomFontEnabled');
  }

  render() {
    const chartContent = this._paraState.settingControls.getContent(`controlPanel.tabs.chart.chart`);
    const popupsContent = this._paraState.settingControls.getContent(`controlPanel.tabs.chart.popups`);
    const l10n = this._globalState.l10n;
    return html`
      <div class="tab-content">
        <section id="size">
          ${this._paraState.settingControls.getContent(`controlPanel.tabs.chart.general.width`)}
          ${this._paraState.settingControls.getContent(`controlPanel.tabs.chart.general.height`)}
          ${this._paraState.settingControls.getContent(`controlPanel.tabs.chart.general.minY`)}
          ${this._paraState.settingControls.getContent(`controlPanel.tabs.chart.general.maxY`)}
        </section>
        <!-- This chart's own options (they vary by chart type), then popups -->
        <section id="chart-options">
          ${chartContent}
          <!-- Show popups with a gear for Popup Settings. Some chart types
               don't offer popups; then only the gear shows. -->
          ${settingWithGear(
            popupsContent,
            l10n.localize('cpanel.gear.popups'),
            () => this._popupDialogRef.value?.show())}
        </section>
        <!-- Tactile mode and Custom font with gears for their dialogs; the
             legend has no on/off here, so it stays a button -->
        <section id="dialogs">
          ${settingWithGear(
            // "Tactile mode" here; the Tactile dialog keeps "Enable tactile mode"
            this._paraState.settingControls.info('chart.isTactileEnabled')
              ?.render({ labelKey: 'cpanel.tabs.chart.tactile_mode' }),
            l10n.localize('cpanel.gear.tactile'),
            () => this._tactileDialogRef.value?.show())}
          <!-- The Custom font checkbox is a placeholder for now: the Fonts
               dialog's settings apply whether it's on or off -->
          ${settingWithGear(
            this._paraState.settingControls.info('chart.isCustomFontEnabled')?.render(),
            l10n.localize('cpanel.gear.font'),
            () => this._fontDialogRef.value?.show())}
          <button
            @click=${() => this._legendDialogRef.value?.show()}
          >
            ${l10n.localize('cpanel.tabs.chart.legend_settings')}
          </button>
        </section>
      </div>
      <para-popup-settings-dialog
        ${ref(this._popupDialogRef)}
        id="popup-settings-dialog"
        .globalState=${this._globalState}
      ></para-popup-settings-dialog>
      <para-font-settings-dialog
        ${ref(this._fontDialogRef)}
        id="font-settings-dialog"
        .globalState=${this._globalState}
      ></para-font-settings-dialog>
      <para-tactile-settings-dialog
        ${ref(this._tactileDialogRef)}
        id="tactile-settings-dialog"
        .globalState=${this._globalState}
      ></para-tactile-settings-dialog>
      <para-legend-settings-dialog
        ${ref(this._legendDialogRef)}
        id="legend-settings-dialog"
        .globalState=${this._globalState}
      ></para-legend-settings-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-chart-panel': ChartPanel;
  }
}
