// TEXT OPTIONS: how the chart's text and the caption's text look, in a
// grid, opened by the Text button on the Chart tab and the Text Options
// button in Captions & Descriptions Options. Each row is one property of the
// text: its name, the chart's control, a "same as chart" link checkbox, and
// the caption's control:
// - font (chart.fontFamily, controlPanel.caption.fontFamily);
// - text size base, in pixels (chart.fontSize, controlPanel.caption.
//   fontSize; the chart's own sizes, e.g. 10pt tick labels, are for a 16px
//   base and scale with it);
// - weight (chart.fontWeight, controlPanel.caption.fontWeight);
// - letter and word spacing (chart.letterSpacing and wordSpacing,
//   controlPanel.caption.letterSpacing and wordSpacing);
// - line spacing (chart.lineHeight, controlPanel.caption.lineHeight), a
//   multiple of the font size; on the chart it spaces wrapped text, such as
//   long titles (line_pitch.ts).
// While a row is "same as chart" (controlPanel.caption.is<Property>SameAsChart),
// the caption's control is disabled and shows the chart's value; the
// caption's own setting is kept for when the link is turned off. The
// caption's CSS custom properties take the chart's values (parachart.ts).
//
// A CSS grid, not a table. The column headings (Chart, the link icon,
// Caption) and each row's name show what each control is, so the controls
// show no label of their own (hideLabel); each is named in full by
// aria-label (its setting's label: chart font, same font as chart, caption
// font), so the headings are hidden from screen readers, and each row is a
// group named for its property, such as Font.
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, so the
// Preview caption button can close the panel and leave this dialog up.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

// Each column's settings, by their view in the config, for Reset
const CHART_VIEW = 'controlPanel.tabs.chart.text.dialog.chart';
const CAPTION_VIEW = 'controlPanel.tabs.chart.text.dialog.caption';

/** One row of the grid: its name, the chart's setting, the caption's, and their link */
interface TextRow {
  /** The row header's label key, under cpanel.tabs.chart.text_dialog */
  name: string;
  chart: string;
  caption: string;
  link: 'isFontSameAsChart' | 'isSizeSameAsChart' | 'isWeightSameAsChart'
    | 'isLetterSpacingSameAsChart' | 'isWordSpacingSameAsChart' | 'isLineHeightSameAsChart';
}

const TEXT_ROWS: TextRow[] = [
  { name: 'row_font', chart: 'chart.fontFamily', caption: 'controlPanel.caption.fontFamily',
    link: 'isFontSameAsChart' },
  { name: 'row_size', chart: 'chart.fontSize', caption: 'controlPanel.caption.fontSize',
    link: 'isSizeSameAsChart' },
  { name: 'row_weight', chart: 'chart.fontWeight', caption: 'controlPanel.caption.fontWeight',
    link: 'isWeightSameAsChart' },
  { name: 'row_letter_spacing', chart: 'chart.letterSpacing',
    caption: 'controlPanel.caption.letterSpacing', link: 'isLetterSpacingSameAsChart' },
  { name: 'row_word_spacing', chart: 'chart.wordSpacing',
    caption: 'controlPanel.caption.wordSpacing', link: 'isWordSpacingSameAsChart' },
  { name: 'row_line_spacing', chart: 'chart.lineHeight', caption: 'controlPanel.caption.lineHeight',
    link: 'isLineHeightSameAsChart' },
];

/**
 * The Text Options dialog: the chart's and the caption's text, a row per
 * property, with Preview caption and Reset to defaults.
 * @public
 */
@customElement('para-text-dialog')
export class TextDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-21 (hosted dialogs, Text Options): it shows setting controls and
  // localized text; whether a caption row is "same as chart" comes from
  // config.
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
    /* A grid, not a table: a row per property (its name, the chart's
       control, the link, the caption's), with faint lines between the rows.
       Each row is a group for screen readers, laid out on the grid's
       columns (subgrid), so the columns line up from row to row. */
    .text-grid {
      align-self: stretch;
      display: grid;
      grid-template-columns: max-content max-content auto max-content;
      column-gap: 1.5rem;
      align-items: center;
      /* The sliders' track width: fizz-slider sizes its input from
         --width, which inherits through the controls' shadow DOM */
      --width: 7rem;
    }
    .text-row,
    .text-head {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: subgrid;
      align-items: center;
      padding: 0.4rem 0.75rem;
    }
    .text-row {
      border-block-start: 1px solid color-mix(in srgb, currentColor 15%, transparent);
    }
    /* The column headings, which only show: each control names its own
       column */
    .text-head {
      font-weight: bold;
    }
    .row-name,
    .text-head span {
      display: inline-block;
    }
    .row-name::first-letter,
    .text-head span::first-letter,
    button::first-letter {
      text-transform: capitalize;
    }
    /* The link column: its icon heading, and the checkboxes, centered.
       The checkbox control is inline in its wrapper, which left Minimal
       Options' highlight a sliver; inline-block, it wraps the checkbox. */
    .link {
      justify-self: center;
    }
    .link > * {
      display: inline-block;
    }
    .link svg {
      width: 1.1em;
      height: 1.1em;
      vertical-align: middle;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // By name, not from TEXT_ROWS: the inserted-controls test reads each
    // insert() call's key
    paraState.settingControls.insert('chart.fontFamily');
    paraState.settingControls.insert('chart.fontSize');
    paraState.settingControls.insert('chart.fontWeight');
    paraState.settingControls.insert('chart.letterSpacing');
    paraState.settingControls.insert('chart.wordSpacing');
    paraState.settingControls.insert('chart.lineHeight');
    paraState.settingControls.insert('controlPanel.caption.fontFamily');
    paraState.settingControls.insert('controlPanel.caption.fontSize');
    paraState.settingControls.insert('controlPanel.caption.fontWeight');
    paraState.settingControls.insert('controlPanel.caption.letterSpacing');
    paraState.settingControls.insert('controlPanel.caption.wordSpacing');
    paraState.settingControls.insert('controlPanel.caption.lineHeight');
    paraState.settingControls.insert('controlPanel.caption.isFontSameAsChart');
    paraState.settingControls.insert('controlPanel.caption.isSizeSameAsChart');
    paraState.settingControls.insert('controlPanel.caption.isWeightSameAsChart');
    paraState.settingControls.insert('controlPanel.caption.isLetterSpacingSameAsChart');
    paraState.settingControls.insert('controlPanel.caption.isWordSpacingSameAsChart');
    paraState.settingControls.insert('controlPanel.caption.isLineHeightSameAsChart');
  }

  // A control in the grid, with no visible label (the headings show what
  // it is; its label names it by aria-label), and `extra` options
  // (disabled, valueKey). Sliders show their value after them.
  protected _renderControl(key: string, extra: Record<string, unknown> = {}) {
    const info = this._paraState.settingControls.info(key);
    if (!info) return nothing;
    return info.render({ hideLabel: true, ...extra });
  }

  protected _renderRow(row: TextRow) {
    const caption = this._paraState.config.controlPanel.caption;
    const isLinked = caption[row.link];
    const nameId = `text-row-${row.name}`;
    // The controls are the row's grid items themselves, so they're blocks,
    // and the Chart Style dialog's highlight background covers each one
    return html`
      <div class="text-row" role="group" aria-labelledby=${nameId}>
        <span class="row-name" id=${nameId}>${this._globalState.l10n.localize(`cpanel.tabs.chart.text_dialog.${row.name}`)}</span>
        ${this._renderControl(row.chart)}
        <span class="link">${this._renderControl(`controlPanel.caption.${row.link}`)}</span>
        ${this._renderControl(row.caption, isLinked ? { disabled: true, valueKey: row.chart } : {})}
      </div>
    `;
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.text_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <div class="text-grid">
          <!-- The column headings: shown, but hidden from screen readers,
               since each control's own name says its column -->
          <div class="text-head" aria-hidden="true">
            <span></span>
            <span>${l10n.localize('cpanel.tabs.chart.text_dialog.chart')}</span>
            <span class="link">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/>
                <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>
              </svg>
            </span>
            <span>${l10n.localize('cpanel.tabs.chart.text_dialog.caption')}</span>
          </div>
          ${TEXT_ROWS.map(row => this._renderRow(row))}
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

  // Both columns, and the links, back to their defaults (the author's, if
  // they set any, in a manifest, CSS, or the page's config)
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
