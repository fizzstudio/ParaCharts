// CAPTIONS DIALOG: caption format and typography, opened by
// the gear beside the Audio tab's Captions checkbox. Hosted by the Control
// Panel (control_panel.ts), so it stays up whatever tab is shown. Its
// Preview caption, Voices and Advanced buttons ask the Control Panel, by
// event, to preview the caption or open the other dialogs. The Tour Guide's
// highlight colors and "Highlight each word" moved to Tour Guide Options
// (guide_options_dialog.ts).

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { defaultConfig } from '../../config/config_defaults';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

const CAPTIONS_VIEW = 'controlPanel.tabs.audio.captions.dialog';

/**
 * @public
 */
@customElement('para-captions-dialog')
export class CaptionsDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* Preview caption, Voices and Advanced in a row */
    .other-dialogs {
      display: flex;
      gap: 0.5rem;
    }
    button::first-letter {
      text-transform: capitalize;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // Font and spacing controls are generated from the config JSON
    // (controlPanel/caption.json). The caption format (full or concise) comes
    // first in the dialog (see render()).
    this._paraState.settingControls.insert('description.captionFormat');
    this._paraState.settingControls.insert('controlPanel.caption.fontFamily');
    this._paraState.settingControls.insert('controlPanel.caption.fontSize');
    this._paraState.settingControls.insert('controlPanel.caption.letterSpacing');
    this._paraState.settingControls.insert('controlPanel.caption.wordSpacing');
    this._paraState.settingControls.insert('controlPanel.caption.lineHeight');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.audio.captions_dialog.title')}
        .buttons=${[resetButton(l10n.localize('cpanel.tabs.audio.captions_dialog.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        <!-- The caption format first, rendered by key and left out of the
             generated controls below -->
        ${this._paraState.settingControls.info('description.captionFormat')?.render()}
        <!-- Then the font options, with sliders showing their label above
             the track -->
        ${this._paraState.settingControls.getContent(CAPTIONS_VIEW,
          ['description.captionFormat'],
          { slider: DIALOG_SLIDER_OPTIONS })}
        <div class="other-dialogs">
          <!-- Closes the Control Panel, leaving the chart, its caption and
               this dialog, so changes can be seen (see
               ParaControlPanel.previewCaption) -->
          <button @click=${() => this.dispatchEvent(new CustomEvent('preview-caption'))}>
            ${l10n.localize('cpanel.tabs.audio.captions_dialog.preview')}
          </button>
          <button @click=${() => this._openOther('open-voices')}>
            ${l10n.localize('cpanel.tabs.audio.voices')}
          </button>
          <button @click=${() => this._openOther('open-advanced-captions')}>
            ${l10n.localize('cpanel.tabs.audio.captions_dialog.advanced')}
          </button>
        </div>
      </fizz-dialog>
    `;
  }

  // Back to the defaults, which hands every caption property back to page CSS
  // (see captionVar in parachart.ts). The highlight colors reset in Tour Guide
  // Options.
  protected _resetToDefaults() {
    const defaults = defaultConfig.controlPanel.caption;
    this._paraState.updateConfig(draft => {
      draft.controlPanel.caption.fontFamily = defaults.fontFamily;
      draft.controlPanel.caption.fontSize = defaults.fontSize;
      draft.controlPanel.caption.letterSpacing = defaults.letterSpacing;
      draft.controlPanel.caption.wordSpacing = defaults.wordSpacing;
      draft.controlPanel.caption.lineHeight = defaults.lineHeight;
    });
  }

  // One dialog at a time: close this one, then ask the Control Panel (which
  // hosts both) to open the other. fizz-dialog has no public close(), so this
  // presses its own OK button (tag 'ok'), exactly as a user would.
  // `eventName` is 'open-voices' or 'open-advanced-captions'.
  protected _openOther(eventName: string) {
    this._dialogRef.value?.button('ok')?.click();
    this.dispatchEvent(new CustomEvent(eventName));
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
    'para-captions-dialog': CaptionsDialog;
  }
}
