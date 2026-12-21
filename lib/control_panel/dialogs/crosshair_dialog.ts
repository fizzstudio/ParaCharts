// CROSSHAIR SETTINGS: the dialog opened by the gear beside "Show crosshair"
// on the Chart tab: whether the crosshair shows, what it marks, which sides
// its value labels go on, and its line style, thickness, and color (the
// crosshair.* settings). The crosshair shows
// even when popups are off, then with only its axis value labels.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

const CROSSHAIR_VIEW = 'controlPanel.tabs.chart.dialog.crosshair';

/**
 * The Crosshair Settings dialog: generated controls for the six crosshair.*
 * settings, with Reset to defaults. Two instances exist, one on the Chart
 * tab and one inside Dyslexia Settings, each opened by its own gear; both
 * edit the same settings.
 * @public
 */
@customElement('para-crosshair-settings-dialog')
export class CrosshairSettingsDialog extends SettingControlContainer {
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
    // In the order they're shown. The Chart tab inserts crosshair.isShown
    // too, for its own checkbox; insert() is keyed by setting, so that's
    // harmless.
    paraState.settingControls.insert('crosshair.isShown');
    paraState.settingControls.insert('crosshair.target');
    // Which sides the value labels go on: axis, opposite, or both
    paraState.settingControls.insert('crosshair.labelSide');
    paraState.settingControls.insert('crosshair.lineStyle');
    paraState.settingControls.insert('crosshair.width');
    paraState.settingControls.insert('crosshair.color');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.crosshair_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        ${this._paraState.settingControls.getContent(CROSSHAIR_VIEW)}
      </fizz-dialog>
    `;
  }

  // Every setting in the dialog back to its default, which also turns the
  // crosshair off. UserPreferenceManager then forgets the saved values.
  protected _resetToDefaults() {
    resetViews(this._paraState, [CROSSHAIR_VIEW]);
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
    'para-crosshair-settings-dialog': CrosshairSettingsDialog;
  }
}
