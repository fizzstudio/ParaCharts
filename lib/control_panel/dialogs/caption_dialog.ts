// DESCRIPTIONS OPTIONS: what the caption does, opened by the
// Descriptions Options button on the Captions tab (description.ts):
// - whether it shows under the chart while the Control Panel is closed (it
//   always shows in the panel while it's open);
// - its format (full or concise);
// - whether the exploration bar shows, and where it sits (left, bottom,
//   right, or top);
// - with the bar beside it, the caption's share of the width (25% to 75%),
//   disabled while the bar is above or below;
// - whether what the reader can ask (the Q key) opens as a list beside the
//   datapoint, or is in the exploration bar, as icons.
// Named for descriptions too, since the caption format is about the
// generated description; it may split if more description options come.
// It replaces the old Caption Options and Advanced Caption Options, which
// opened from the Audio tab. How the caption's text looks is in Text
// Options (text_dialog.ts), beside the chart's text; the Text Options
// button, beside Preview caption, opens it over this dialog.
//
// Hosted by the Control Panel (control_panel.ts), not the Captions tab, so
// the Preview caption button can close the panel and leave this dialog up.
// The settings' labels keep their older keys (cpanel.tabs.controls.
// advanced_dialog.*, cpanel.tabs.chart.caption_format).

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

// The caption's settings, by their view in the config, for Reset
const CAPTION_VIEW = 'controlPanel.tabs.description.caption.dialog';

// In the order shown, rendered by key so the order is fixed here
const CAPTION_KEYS = [
  'controlPanel.isCaptionVisible',
  'description.captionFormat',
  'controlPanel.isExplorationBarVisible',
  'controlPanel.caption.explorationBarPosition',
  'controlPanel.caption.captionShare',
  'controlPanel.caption.explorationBarFormat',
  'controlPanel.caption.queryPlace',
  // Here for now, until there's a better place for it (Doug, 2026-12-31): it's
  // for popups too
  'description.isValueRaw',
];

/**
 * The Descriptions Options dialog: the caption's settings, with
 * Preview caption, Text Options, and Reset to defaults.
 * @public
 */
@customElement('para-caption-dialog')
export class CaptionDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    button::first-letter {
      text-transform: capitalize;
    }
    /* Preview caption and Text, side by side */
    .content-buttons {
      display: flex;
      gap: 0.5rem;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // By name, not from CAPTION_KEYS: the inserted-controls test reads each
    // insert() call's key
    paraState.settingControls.insert('controlPanel.isCaptionVisible');
    paraState.settingControls.insert('description.captionFormat');
    paraState.settingControls.insert('controlPanel.isExplorationBarVisible');
    paraState.settingControls.insert('controlPanel.caption.explorationBarPosition');
    paraState.settingControls.insert('controlPanel.caption.captionShare');
    paraState.settingControls.insert('controlPanel.caption.explorationBarFormat');
    paraState.settingControls.insert('controlPanel.caption.queryPlace');
    paraState.settingControls.insert('description.isValueRaw');
  }

  render() {
    const l10n = this._globalState.l10n;
    const controls = this._paraState.settingControls;
    // With the bar beside the caption, the caption's share applies
    const position = this._paraState.config.controlPanel.caption.explorationBarPosition;
    const isBarBeside = position === 'left' || position === 'right';
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${l10n.localize('cpanel.tabs.chart.caption_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this._okText },
        ]}
      >
        <!-- The slider (the caption's share) shows its label above the
             track, as in the other options dialogs, and is disabled with
             the bar above or below the caption, where it has no effect -->
        ${CAPTION_KEYS.map(key => key === 'controlPanel.caption.captionShare'
          ? controls.info(key)?.render({ ...DIALOG_SLIDER_OPTIONS, disabled: !isBarBeside })
          : controls.info(key)?.render())}
        <div class="content-buttons">
          <!-- Closes the Control Panel, leaving the chart, its caption and
               this dialog, so changes can be seen (see
               ParaControlPanel.previewCaption) -->
          <button @click=${() => this.dispatchEvent(new CustomEvent('preview-caption'))}>
            ${l10n.localize('cpanel.tabs.audio.captions_dialog.preview')}
          </button>
          <!-- Opens Text Options (the caption's font and spacing) over this
               dialog, which stays open beneath it; the Control Panel hosts
               both, so it opens it (ParaControlPanel.showTextDialog) -->
          <button @click=${() => this.dispatchEvent(new CustomEvent('show-text-dialog'))}>
            ${l10n.localize('cpanel.tabs.chart.caption_dialog.text_options')}
          </button>
        </div>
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
