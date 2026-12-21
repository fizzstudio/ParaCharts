// TOUR GUIDE OPTIONS: opened by the gear beside the Audio tab's Tour Guide
// checkbox. Hosted by the Control Panel (control_panel.ts), like the caption
// dialogs, so it stays up whatever tab is shown. Holds the Tour Guide's
// caption highlighting: the phrase and word highlight colors and "Highlight
// each word" (moved here from Caption Settings, where they were before).

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { defaultConfig } from '../../config/config_defaults';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

// Prefix of this dialog's strings in the locale files
const KEY = 'cpanel.tabs.audio.guide_dialog';

// The two caption settings (controlPanel.caption.*) the color pickers set
type HighlightColorKey = 'phraseHighlightColor' | 'wordHighlightColor';

/**
 * Tour Guide Options: two color pickers, drawn here, then the generated
 * "Highlight each word" checkbox. The colors are stored in the caption's
 * settings, since the caption is what the Tour Guide highlights.
 * @public
 */
@customElement('para-guide-options-dialog')
export class GuideOptionsDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-21 (hosted dialogs, Guide Options): a setting control and two
  // color pickers, which show the color in effect from CSS; that follows
  // config, which they read for that reason (_currentHex()).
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
    .label-text::first-letter {
      text-transform: capitalize;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // The colors are rendered by hand below, because there is no color
    // control type
    paraState.settingControls.insert('ui.isTourGuideWordHighlightEnabled');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize(`${KEY}.title`)}
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        ${this._renderColor('phraseHighlightColor', '--caption-phrase-highlight-color',
          l10n.localize(`${KEY}.phrase_highlight_color`))}
        ${this._renderColor('wordHighlightColor', '--caption-word-highlight-color',
          l10n.localize(`${KEY}.word_highlight_color`))}
        ${this._paraState.settingControls.info('ui.isTourGuideWordHighlightEnabled')?.render()}
      </fizz-dialog>
    `;
  }

  // A labeled color picker. It shows the color in effect, read from
  // `cssProperty`, and each change is saved to the caption setting `key`
  // as the user drags.
  protected _renderColor(key: HighlightColorKey, cssProperty: string, label: string) {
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
    // Reads config, though the color comes from CSS: the property follows
    // the settings (the color, else the theme color: ParaChart's
    // captionVar), and reading config makes a settings change render this
    // dialog again (rendersOnStateReads), so a reset, or a new theme color,
    // shows in the pickers while the dialog is open. Without it, this
    // dialog reads no setting of its own and wouldn't know (2026-12-21).
    void this._paraState.config;
    const value = getComputedStyle(this).getPropertyValue(cssProperty).trim();
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx || !value) return '#000000';
    ctx.fillStyle = '#000000';
    ctx.fillStyle = value;
    // fillStyle normalizes opaque colors to #rrggbb, translucent ones to rgba()
    return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : '#000000';
  }

  // Setting the config is enough: parachart.ts turns it into the
  // --caption-* property the caption reads (captionVar)
  protected _setColor(key: HighlightColorKey, hex: string) {
    this._paraState.updateConfig(draft => {
      draft.controlPanel.caption[key] = hex;
    });
  }

  // Back to the defaults: the colors go back to page CSS or the theme (see
  // captionVar in parachart.ts), and each word is highlighted again
  protected _resetToDefaults() {
    const defaults = defaultConfig.controlPanel.caption;
    this._paraState.updateConfig(draft => {
      draft.controlPanel.caption.phraseHighlightColor = defaults.phraseHighlightColor;
      draft.controlPanel.caption.wordHighlightColor = defaults.wordHighlightColor;
      draft.ui.isTourGuideWordHighlightEnabled = defaultConfig.ui.isTourGuideWordHighlightEnabled;
    });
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
    'para-guide-options-dialog': GuideOptionsDialog;
  }
}
