// SKETCH OPTIONS: how a sketched chart is drawn (sketch.*, in
// lib/config/sketch.json): how far its lines wobble and bend, the hatching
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

/** The view the sketch settings are shown in (lib/config/sketch.json) */
export const SKETCH_VIEW = 'controlPanel.tabs.chart.sketch.dialog';

/**
 * The Sketch Options dialog: generated controls, with Reset to defaults.
 * @public
 */
@customElement('para-sketch-dialog')
export class SketchDialog extends SettingControlContainer {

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
    paraState.settingControls.insert('sketch.isSketched');
    paraState.settingControls.insert('sketch.wobble');
    paraState.settingControls.insert('sketch.bend');
    paraState.settingControls.insert('sketch.isDoubleStroke');
    paraState.settingControls.insert('sketch.fillStyle');
    paraState.settingControls.insert('sketch.hatchGap');
    paraState.settingControls.insert('sketch.hatchWidth');
    paraState.settingControls.insert('sketch.axisWobble');
    paraState.settingControls.insert('sketch.axisBend');
    paraState.settingControls.insert('sketch.isAxisDoubleStroke');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${l10n.localize('cpanel.tabs.chart.sketch_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => resetViews(this._paraState, [SKETCH_VIEW])),
          { tag: 'ok', text: this._okText },
        ]}
      >
        ${this._paraState.settingControls.getContent(SKETCH_VIEW,
          this._paraState.customStyleInEffect ? [] : ['sketch.isSketched'], { slider: DIALOG_SLIDER_OPTIONS })}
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
    'para-sketch-dialog': SketchDialog;
  }
}
