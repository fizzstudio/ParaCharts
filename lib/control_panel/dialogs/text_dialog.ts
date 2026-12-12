// TEXT OPTIONS: how the chart's text and the caption's text look, side by
// side, opened by the Text button on the Chart tab. It replaces Chart Font
// Options (the chart's font) and the typography half of the old Caption
// Options (the caption's font and spacing), which opened from the Audio tab.
// What the caption does (shown or not, its format, where it sits, the
// exploration bar) is in Caption Options (caption_dialog.ts).
//
// Two columns:
// - Chart: font family, the caption font link (chart.fontLink: no matching,
//   match caption, set caption; font_link.ts), font scale, and text weight;
// - Caption: font family, font size, and letter, word, and line spacing
//   (controlPanel.caption.*).
// Each family dropdown is disabled while the link makes it follow the other
// one's: the chart's while it matches the caption, the caption's while the
// chart sets it.
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, so the
// Preview caption button can close the panel and leave this dialog up.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// Each column's settings, by their view in the config, for display and for
// Reset
const CHART_VIEW = 'controlPanel.tabs.chart.text.dialog.chart';
const CAPTION_VIEW = 'controlPanel.tabs.chart.text.dialog.caption';

// The two family dropdowns, rendered by key so they can be disabled
const CHART_FAMILY = 'chart.fontFamily';
const CAPTION_FAMILY = 'controlPanel.caption.fontFamily';

/**
 * The Text Options dialog: the chart's and the caption's text, each in its
 * own column, with Preview caption and Reset to defaults.
 * @public
 */
@customElement('para-text-dialog')
export class TextDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* The chart's text and the caption's, side by side */
    .columns {
      display: flex;
      gap: 1.5rem;
      align-items: flex-start;
    }
    fieldset {
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
    }
    /* Full-width sliders inside a group, as dialogLayoutStyles does for
       those directly in the dialog */
    fieldset > para-slider-setting-control {
      align-self: stretch;
    }
    legend::first-letter,
    button::first-letter {
      text-transform: capitalize;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // The chart's text, in the order shown: the link under the family
    this._paraState.settingControls.insert('chart.fontFamily');
    this._paraState.settingControls.insert('chart.fontLink');
    this._paraState.settingControls.insert('chart.fontScale');
    // The text's weight, thin to black (Minimal mode sets a light 300)
    this._paraState.settingControls.insert('chart.fontWeight');
    // The caption's text
    this._paraState.settingControls.insert('controlPanel.caption.fontFamily');
    this._paraState.settingControls.insert('controlPanel.caption.fontSize');
    this._paraState.settingControls.insert('controlPanel.caption.letterSpacing');
    this._paraState.settingControls.insert('controlPanel.caption.wordSpacing');
    this._paraState.settingControls.insert('controlPanel.caption.lineHeight');
  }

  render() {
    const l10n = this._globalState.l10n;
    const controls = this._paraState.settingControls;
    const link = this._paraState.config.chart.fontLink;
    const sliders = { slider: DIALOG_SLIDER_OPTIONS };
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.text_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <div class="columns">
          <fieldset>
            <legend>${l10n.localize('cpanel.tabs.chart.text_dialog.chart')}</legend>
            <!-- Disabled while the chart matches the caption's font, when it
                 has no effect -->
            ${controls.info(CHART_FAMILY)?.render({ disabled: link === 'matchCaption' })}
            ${controls.getContent(CHART_VIEW, [CHART_FAMILY], sliders)}
          </fieldset>
          <fieldset>
            <legend>${l10n.localize('cpanel.tabs.chart.text_dialog.caption')}</legend>
            <!-- Disabled while the chart sets the caption's font -->
            ${controls.info(CAPTION_FAMILY)?.render({ disabled: link === 'setCaption' })}
            ${controls.getContent(CAPTION_VIEW, [CAPTION_FAMILY], sliders)}
          </fieldset>
        </div>
        <!-- Closes the Control Panel, leaving the chart, its caption and
             this dialog, so changes can be seen (see
             ParaControlPanel.previewCaption) -->
        <button @click=${() => this.dispatchEvent(new CustomEvent('preview-caption'))}>
          ${l10n.localize('cpanel.tabs.audio.captions_dialog.preview')}
        </button>
      </fizz-dialog>
    `;
  }

  // Both columns back to their defaults. At its default, each font setting
  // hands control back to page CSS (--paracharts-chart-font-family,
  // --paracharts-caption-*; see parachart.ts).
  protected _resetToDefaults() {
    resetViews(this._paraState, [CHART_VIEW, CAPTION_VIEW]);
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
    'para-text-dialog': TextDialog;
  }
}
