// CAPTIONS & DESCRIPTIONS OPTIONS: what the caption does, opened by the
// Captions & Descriptions button on the Captions tab (description.ts):
// whether it shows under the chart while the Control Panel is closed (it
// always shows in the panel while it's open), its format (full or concise),
// whether the exploration bar shows, and where the bar sits (left, bottom,
// right, or top; exploration_bar.ts). Named for descriptions too, since the
// caption format is about the generated description; it may split if more
// description options come. It
// replaces the old Caption Options and Advanced Caption Options, which
// opened from the Audio tab. How the caption's text looks (font and
// spacing) is in Text Options (text_dialog.ts), beside the chart's text.
//
// Hosted by the Control Panel (control_panel.ts), not the Captions tab, so
// the Preview caption button can close the panel and leave this dialog up. The
// settings' labels keep their older keys (cpanel.tabs.controls.
// advanced_dialog.*, cpanel.tabs.chart.caption_format).

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// The caption's settings, by their view in the config, for Reset
const CAPTION_VIEW = 'controlPanel.tabs.description.caption.dialog';

// In the order shown, rendered by key so the order is fixed here
const CAPTION_KEYS = [
  'controlPanel.isCaptionVisible',
  'description.captionFormat',
  'controlPanel.isExplorationBarVisible',
  'controlPanel.caption.explorationBarPosition',
];

/**
 * The Caption Options dialog: the caption's settings, with Preview caption
 * and Reset to defaults.
 * @public
 */
@customElement('para-caption-dialog')
export class CaptionDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    button::first-letter {
      text-transform: capitalize;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // By name, not from CAPTION_KEYS: the inserted-controls test reads each
    // insert() call's key
    this._paraState.settingControls.insert('controlPanel.isCaptionVisible');
    this._paraState.settingControls.insert('description.captionFormat');
    this._paraState.settingControls.insert('controlPanel.isExplorationBarVisible');
    this._paraState.settingControls.insert('controlPanel.caption.explorationBarPosition');
  }

  render() {
    const l10n = this._globalState.l10n;
    const controls = this._paraState.settingControls;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.caption_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        ${CAPTION_KEYS.map(key => controls.info(key)?.render())}
        <!-- Closes the Control Panel, leaving the chart, its caption and
             this dialog, so changes can be seen (see
             ParaControlPanel.previewCaption) -->
        <button @click=${() => this.dispatchEvent(new CustomEvent('preview-caption'))}>
          ${l10n.localize('cpanel.tabs.audio.captions_dialog.preview')}
        </button>
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    resetViews(this._paraState, [CAPTION_VIEW]);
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
    'para-caption-dialog': CaptionDialog;
  }
}
