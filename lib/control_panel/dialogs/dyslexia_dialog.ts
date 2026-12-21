// DYSLEXIA SETTINGS: the dialog opened by the gear beside "Dyslexia mode" on
// the Controls tab. It sets what Dyslexia mode applies to (the caption, the
// chart's text, or both) and the typography it uses: font family, font
// size, and letter, word and line spacing, the same controls as Caption
// Settings. The values are the ui.dyslexia.* settings, saved on the device
// by UserPreferenceManager, like the low-vision defaults. Their defaults follow
// WCAG 2.2's text spacing criterion (1.4.12). Its Show crosshair option
// shows the crosshair while the mode is on, with a gear for Crosshair
// Settings.

import { SettingControlContainer } from '../setting_control_container';
import {
  dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton, settingWithGear, gearStyles,
} from '../../ui';
import { resetViews } from './dialog_reset';
import { CrosshairSettingsDialog } from './crosshair_dialog';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

const DYSLEXIA_VIEW = 'controlPanel.tabs.controls.dyslexia.dialog';

/**
 * The Dyslexia Settings dialog: an intro line, then generated controls for
 * the ui.dyslexia.* settings, with Reset to defaults. Changes apply at once
 * while Dyslexia mode is on (ParaView.settingDidChange re-applies the mode).
 * @public
 */
@customElement('para-dyslexia-dialog')
export class DyslexiaDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Chart tab): it shows the setting controls; stale_renders.mjs
  // found nothing stale.
  static rendersOnStateReads = true;


  protected _dialogRef = createRef<ui.Dialog>();
  protected _crosshairDialogRef = createRef<CrosshairSettingsDialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, gearStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* The intro line, spaced by the dialog's item gap alone */
    p {
      margin: 0;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // What it applies to comes first
    // (inserted in the order shown; the typography follows, in Caption
    // Settings' order)
    paraState.settingControls.insert('ui.dyslexia.applyTo');
    paraState.settingControls.insert('ui.dyslexia.fontFamily');
    paraState.settingControls.insert('ui.dyslexia.fontSize');
    paraState.settingControls.insert('ui.dyslexia.letterSpacing');
    paraState.settingControls.insert('ui.dyslexia.wordSpacing');
    paraState.settingControls.insert('ui.dyslexia.lineHeight');
    paraState.settingControls.insert('ui.dyslexia.isHoverSpoken');
    paraState.settingControls.insert('ui.dyslexia.isCrosshairShown');
    // Crosshair Settings, which this dialog renders too
    CrosshairSettingsDialog.registerControls(paraState);
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.controls.dyslexia_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <p>${l10n.localize('cpanel.tabs.controls.dyslexia_dialog.intro')}</p>
        <!-- Sliders show their label above the track, as in Caption
             Settings (DIALOG_SLIDER_OPTIONS) -->
        ${this._paraState.settingControls.getContent(DYSLEXIA_VIEW, ['ui.dyslexia.isCrosshairShown'],
          { slider: DIALOG_SLIDER_OPTIONS })}
        <!-- Last, with a gear for the crosshair's own options -->
        ${settingWithGear(
          this._paraState.settingControls.info('ui.dyslexia.isCrosshairShown')?.render(),
          l10n.localize('cpanel.gear.crosshair'),
          () => this._crosshairDialogRef.value?.show())}
      </fizz-dialog>
      <!-- Crosshair Settings, opened by the Show crosshair gear above. It
           sits outside fizz-dialog, so it isn't laid out as this dialog's
           content; both are modal <dialog>s, so it opens on top of this
           one. -->
      <para-crosshair-settings-dialog
        ${ref(this._crosshairDialogRef)}
        .globalState=${this._globalState}
      ></para-crosshair-settings-dialog>
    `;
  }

  // Back to the defaults; UserPreferenceManager forgets the saved values
  protected _resetToDefaults() {
    resetViews(this._paraState, [DYSLEXIA_VIEW]);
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
    'para-dyslexia-dialog': DyslexiaDialog;
  }
}
