// SKETCHING OPTIONS: how a sketched chart is drawn (sketching.*, in
// lib/config/sketching.json): how far its lines wobble and bend, the hatching
// that fills its bars, and how far its axes and gridlines wobble and bend.
// Opened only from the Chart Style dialog, for a style that's sketched or
// one of the reader's own; a change is saved as the reader's change to that
// style. ParaView redraws the chart when they change.
//
// Whether the chart is sketched at all is the style's: its checkbox shows
// only for one of the reader's own styles, so that a copy of Minimal, say,
// can be sketched.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

/** The view the sketching settings are shown in (lib/config/sketching.json) */
export const SKETCHING_VIEW = 'controlPanel.tabs.chart.sketching.dialog';

/**
 * The Sketching Options dialog: generated controls, with Reset to defaults.
 * @public
 */
@customElement('para-sketching-dialog')
export class SketchingDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // In the order they're shown
    paraState.settingControls.insert('sketching.isSketched');
    paraState.settingControls.insert('sketching.wobble');
    paraState.settingControls.insert('sketching.bend');
    paraState.settingControls.insert('sketching.isDoubleStroke');
    paraState.settingControls.insert('sketching.cornerOverdraw');
    paraState.settingControls.insert('sketching.fillStyle');
    paraState.settingControls.insert('sketching.hatchGap');
    paraState.settingControls.insert('sketching.hatchWidth');
    paraState.settingControls.insert('sketching.axisWobble');
    paraState.settingControls.insert('sketching.axisBend');
    paraState.settingControls.insert('sketching.isAxisDoubleStroke');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${l10n.localize('cpanel.tabs.chart.sketching_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => resetViews(this._paraState, [SKETCHING_VIEW])),
          { tag: 'ok', text: this._okText },
        ]}
      >
        ${this._paraState.settingControls.getContent(SKETCHING_VIEW,
          this._paraState.customStyleInEffect ? [] : ['sketching.isSketched'], { slider: DIALOG_SLIDER_OPTIONS })}
      </fizz-dialog>
    `;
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
    'para-sketching-dialog': SketchingDialog;
  }
}
