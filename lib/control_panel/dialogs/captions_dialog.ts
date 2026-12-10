// CAPTIONS DIALOG: caption format, highlighting and typography, opened by
// the gear beside the Audio tab's Captions checkbox. Hosted by the Control
// Panel (control_panel.ts), so it stays up whatever tab is shown. Its
// Preview caption, Voices and Advanced buttons ask the Control Panel, by
// event, to preview the caption or open the other dialogs.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { defaultConfig } from '../../config/config_defaults';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

const CAPTIONS_VIEW = 'controlPanel.tabs.audio.captions.dialog';

type CaptionColorKey = 'phraseHighlightColor' | 'wordHighlightColor';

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
    /* A faint full-width line, drawn from the text color like the Audio
       tab's column borders */
    fizz-dialog > .separator {
      align-self: stretch;
      border-top: 1px solid color-mix(in srgb, currentColor 12%, transparent);
    }
    label.color-label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    /* ::first-letter doesn't apply to flex containers like these labels,
       so the label text sits in an inline-block span; this matches the
       capitalized "Label:" style of the generated controls */
    .label-text {
      display: inline-block;
    }
    .label-text::first-letter,
    button::first-letter {
      text-transform: capitalize;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // Font and spacing controls are generated from the config JSON
    // (controlPanel/caption.json, ui/index.json); colors are rendered by hand below
    // because there is no color control type. The caption format (full or
    // concise) comes first in the dialog (see render()).
    this._paraState.settingControls.insert('description.captionFormat');
    this._paraState.settingControls.insert('ui.isTourGuideWordHighlightEnabled');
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
        .buttons=${[resetButton(l10n.localize('cpanel.tabs.audio.captions_dialog.reset'), () => this._resetToDefaults()), { tag: 'cancel', text: this.btnText }]}
      >
        <!-- The caption format first, rendered by key and left out of the
             generated controls below -->
        ${this._paraState.settingControls.info('description.captionFormat')?.render()}
        ${this._renderColor('phraseHighlightColor', '--caption-phrase-highlight-color',
          l10n.localize('cpanel.tabs.audio.captions_dialog.phrase_highlight_color'))}
        ${this._renderColor('wordHighlightColor', '--caption-word-highlight-color',
          l10n.localize('cpanel.tabs.audio.captions_dialog.word_highlight_color'))}
        <!-- "Highlight each word" above a faint line, then the font options,
             with sliders showing their label above the track -->
        ${this._paraState.settingControls.info('ui.isTourGuideWordHighlightEnabled')?.render()}
        <div class="separator"></div>
        ${this._paraState.settingControls.getContent(CAPTIONS_VIEW,
          ['description.captionFormat', 'ui.isTourGuideWordHighlightEnabled'],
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

  protected _renderColor(key: CaptionColorKey, cssProperty: string, label: string) {
    return html`
      <label class="color-label">
        <!-- Label text in a span so it can be capitalized -->
        <span class="label-text">${label}:</span>
        <input type="color"
          .value=${this._currentHex(cssProperty)}
          @input=${(e: Event) => this._setColor(key, (e.target as HTMLInputElement).value)}>
      </label>
    `;
  }

  // The color actually in effect (config value, page CSS, or theme default),
  // read from the inherited --caption-* property so the picker shows what the
  // caption is using, then normalized to #rrggbb for <input type="color">.
  protected _currentHex(cssProperty: string): string {
    const value = getComputedStyle(this).getPropertyValue(cssProperty).trim();
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx || !value) return '#000000';
    ctx.fillStyle = '#000000';
    ctx.fillStyle = value;
    // fillStyle normalizes opaque colors to #rrggbb, translucent ones to rgba()
    return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : '#000000';
  }

  protected _setColor(key: CaptionColorKey, hex: string) {
    this._paraState.updateConfig(draft => {
      draft.controlPanel.caption[key] = hex;
    });
  }

  // Back to the defaults, which hands every caption property back to page CSS
  // (see captionVar in parachart.ts)
  protected _resetToDefaults() {
    const defaults = defaultConfig.controlPanel.caption;
    this._paraState.updateConfig(draft => {
      draft.controlPanel.caption.fontFamily = defaults.fontFamily;
      draft.controlPanel.caption.fontSize = defaults.fontSize;
      draft.controlPanel.caption.letterSpacing = defaults.letterSpacing;
      draft.controlPanel.caption.wordSpacing = defaults.wordSpacing;
      draft.controlPanel.caption.lineHeight = defaults.lineHeight;
      draft.controlPanel.caption.phraseHighlightColor = defaults.phraseHighlightColor;
      draft.controlPanel.caption.wordHighlightColor = defaults.wordHighlightColor;
    });
  }

  // One dialog at a time: close this one, then ask the Control Panel (which
  // hosts both) to open the other. fizz-dialog has no public close(), so this
  // presses its own OK button (tag 'cancel'), exactly as a user would.
  // `eventName` is 'open-voices' or 'open-advanced-captions'.
  protected _openOther(eventName: string) {
    this._dialogRef.value?.button('cancel')?.click();
    this.dispatchEvent(new CustomEvent(eventName));
  }

  /**
   * Show the dialog
   */
  async show() {
    // Re-render so the color pickers reflect the current computed colors
    this.requestUpdate();
    await this.updateComplete;
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-captions-dialog': CaptionsDialog;
  }
}
