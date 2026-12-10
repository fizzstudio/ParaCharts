// CHART TYPE SETTINGS: the dialog opened by the "chart type settings" button
// on the Chart tab, holding the options that belong to this chart's type
// alone: a pie's ring thickness and explode, a line's width and symbols, a
// scatter plot's trend line, a histogram's bins, and so on. They used to sit
// on the Chart tab itself, where each chart type added its own, so the tab
// changed shape from one chart type to the next.
//
// Each chart type inserts its own controls (BaseChartInfo._addSettingControls()
// and its overrides in lib/chart_types/), all with the parentView
// 'controlPanel.tabs.chart.chart'; this dialog only shows that view. Bar,
// column, and waterfall charts have none, and then the Chart tab shows no
// button (ChartPanel).

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/** The view every chart type's own controls are inserted into */
export const CHART_TYPE_VIEW = 'controlPanel.tabs.chart.chart';

/**
 * The Chart Type Settings dialog: this chart type's own options, with Reset
 * to defaults.
 * @public
 */
@customElement('para-chart-type-settings-dialog')
export class ChartTypeSettingsDialog extends SettingControlContainer {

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

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.chart_type_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        ${this._paraState.settingControls.getContent(CHART_TYPE_VIEW)}
      </fizz-dialog>
    `;
  }

  // This chart type's options back to its defaults (resetViews() uses the
  // chart type's own defaults where it has them)
  protected _resetToDefaults() {
    resetViews(this._paraState, [CHART_TYPE_VIEW]);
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
    'para-chart-type-settings-dialog': ChartTypeSettingsDialog;
  }
}
