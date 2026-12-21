// SYMBOL OPTIONS: the dialog opened by the gear beside "Show symbols" in
// Chart Type Options (or its Symbol options button on scatter plots): how
// the data point symbols look: their size (chart.symbolRadius, a radius in
// pixels, as in Minimal Options), fill (chart.symbolFill) and outline width
// (chart.symbolStrokeWidth). Before
// this dialog, only Minimal Options had these, as the values the mode
// applies; here they're the chart's own settings, saved as the reader's
// preferences (chart.*, not a chart type's own type.* options). ParaView
// redraws the chart when they change.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

/** The view the symbol settings are shown in (lib/config/chart/index.json) */
export const SYMBOLS_VIEW = 'controlPanel.tabs.chart.symbols.dialog';

/**
 * The Symbol Options dialog: generated controls for the symbols' size,
 * fill and outline width, with Reset to defaults.
 * @public
 */
@customElement('para-symbols-dialog')
export class SymbolsDialog extends SettingControlContainer {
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
    // In the order they're shown
    paraState.settingControls.insert('chart.symbolRadius');
    paraState.settingControls.insert('chart.symbolFill');
    paraState.settingControls.insert('chart.symbolStrokeWidth');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.symbols_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <!-- Sliders show their label above the track, as in Axes and Grid
             Options -->
        ${this._paraState.settingControls.getContent(SYMBOLS_VIEW, [], { slider: DIALOG_SLIDER_OPTIONS })}
      </fizz-dialog>
    `;
  }

  // The symbols' size, fill and outline width back to their defaults;
  // UserPreferenceManager then forgets the saved values
  protected _resetToDefaults() {
    resetViews(this._paraState, [SYMBOLS_VIEW]);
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
    'para-symbols-dialog': SymbolsDialog;
  }
}
