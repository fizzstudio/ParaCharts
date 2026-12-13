// TEXT OPTIONS: how the chart's text and the caption's text look, as a
// table, opened by the Text button on the Chart tab and the Text Options
// button in Captions & Descriptions Options. Each row is one property of the
// text: its name, the chart's control, a "same as chart" link checkbox, and
// the caption's control:
// - font (chart.fontFamily, controlPanel.caption.fontFamily);
// - text size base, in pixels (chart.fontScale, controlPanel.caption.
//   fontSize: both multipliers of a 16px base, shown times 16, 1px steps;
//   the chart's own sizes, e.g. 10pt tick labels, scale with it);
// - weight (chart.fontWeight, controlPanel.caption.fontWeight);
// - letter and word spacing (chart.letterSpacing and wordSpacing,
//   controlPanel.caption.letterSpacing and wordSpacing);
// - line spacing, the caption's only: the chart's labels are single lines,
//   so it has no link either.
// While a row is "same as chart" (controlPanel.caption.is<Property>SameAsChart),
// the caption's control is disabled and shows the chart's value; the
// caption's own setting is kept for when the link is turned off. The
// caption's CSS custom properties point at the chart's (parachart.ts,
// font_link.ts). The links replace the three-way caption font link
// (chart.fontLink), now deprecated with no control: a manifest that sets
// 'matchCaption' still disables the chart's font here, unless "same font as
// chart" is on, which wins.
//
// The table's headers show what each control is, so the controls show no
// label of their own (hideLabel); each is still named in full by aria-label
// (its setting's label: "chart font", "caption font", "same font as
// chart"), so a screen reader needn't rely on the table's headers.
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, so the
// Preview caption button can close the panel and leave this dialog up.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';
import { effectiveFontLink } from '../../common/font_link';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// Each column's settings, by their view in the config, for Reset
const CHART_VIEW = 'controlPanel.tabs.chart.text.dialog.chart';
const CAPTION_VIEW = 'controlPanel.tabs.chart.text.dialog.caption';

/** One row of the table: its name, the chart's setting, the caption's, and their link */
interface TextRow {
  /** The row header's label key, under cpanel.tabs.chart.text_dialog */
  name: string;
  chart?: string;
  caption: string;
  link?: 'isFontSameAsChart' | 'isSizeSameAsChart' | 'isWeightSameAsChart'
    | 'isLetterSpacingSameAsChart' | 'isWordSpacingSameAsChart';
}

const TEXT_ROWS: TextRow[] = [
  { name: 'row_font', chart: 'chart.fontFamily', caption: 'controlPanel.caption.fontFamily',
    link: 'isFontSameAsChart' },
  { name: 'row_size', chart: 'chart.fontScale', caption: 'controlPanel.caption.fontSize',
    link: 'isSizeSameAsChart' },
  { name: 'row_weight', chart: 'chart.fontWeight', caption: 'controlPanel.caption.fontWeight',
    link: 'isWeightSameAsChart' },
  { name: 'row_letter_spacing', chart: 'chart.letterSpacing',
    caption: 'controlPanel.caption.letterSpacing', link: 'isLetterSpacingSameAsChart' },
  { name: 'row_word_spacing', chart: 'chart.wordSpacing',
    caption: 'controlPanel.caption.wordSpacing', link: 'isWordSpacingSameAsChart' },
  { name: 'row_line_spacing', caption: 'controlPanel.caption.lineHeight' },
];

/**
 * The Text Options dialog: the chart's and the caption's text, a row per
 * property, with Preview caption and Reset to defaults.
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
    /* A row per property, with faint lines between the rows */
    table {
      border-collapse: collapse;
    }
    th, td {
      padding: 0.4rem 0.75rem;
      text-align: start;
      vertical-align: middle;
    }
    tbody tr {
      border-top: 1px solid color-mix(in srgb, currentColor 15%, transparent);
    }
    /* The sliders' track width: fizz-slider sizes its input from --width,
       which inherits through the controls' shadow DOM */
    td {
      --width: 6rem;
    }
    /* The row headers are names, not headings */
    tbody th {
      font-weight: normal;
    }
    th::first-letter,
    button::first-letter {
      text-transform: capitalize;
    }
    /* The link column: its icon heading, and the checkboxes, centered */
    .link {
      text-align: center;
      padding-inline: 0.25rem;
    }
    .link svg {
      width: 1.1em;
      height: 1.1em;
      vertical-align: middle;
    }
    /* Read by screen readers, not shown */
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // By name, not from TEXT_ROWS: the inserted-controls test reads each
    // insert() call's key
    this._paraState.settingControls.insert('chart.fontFamily');
    this._paraState.settingControls.insert('chart.fontScale');
    this._paraState.settingControls.insert('chart.fontWeight');
    this._paraState.settingControls.insert('chart.letterSpacing');
    this._paraState.settingControls.insert('chart.wordSpacing');
    this._paraState.settingControls.insert('controlPanel.caption.fontFamily');
    this._paraState.settingControls.insert('controlPanel.caption.fontSize');
    this._paraState.settingControls.insert('controlPanel.caption.fontWeight');
    this._paraState.settingControls.insert('controlPanel.caption.letterSpacing');
    this._paraState.settingControls.insert('controlPanel.caption.wordSpacing');
    this._paraState.settingControls.insert('controlPanel.caption.lineHeight');
    this._paraState.settingControls.insert('controlPanel.caption.isFontSameAsChart');
    this._paraState.settingControls.insert('controlPanel.caption.isSizeSameAsChart');
    this._paraState.settingControls.insert('controlPanel.caption.isWeightSameAsChart');
    this._paraState.settingControls.insert('controlPanel.caption.isLetterSpacingSameAsChart');
    this._paraState.settingControls.insert('controlPanel.caption.isWordSpacingSameAsChart');
  }

  // A control in the table, with no visible label (the headers show what
  // it is; its label names it by aria-label), and `extra` options
  // (disabled, valueKey). Sliders show their value after them.
  protected _renderControl(key: string, extra: Record<string, unknown> = {}) {
    const info = this._paraState.settingControls.info(key);
    if (!info) return nothing;
    return info.render({ hideLabel: true, ...extra });
  }

  protected _renderRow(row: TextRow) {
    const caption = this._paraState.config.controlPanel.caption;
    const isLinked = row.link ? caption[row.link] : false;
    // The chart's font is disabled while a manifest's deprecated link has it
    // match the caption's (and "same font as chart" isn't on)
    const isChartFontFollowing = row.chart === 'chart.fontFamily'
      && effectiveFontLink(this._paraState.config.chart.fontLink, caption.isFontSameAsChart)
        === 'matchCaption';
    return html`
      <tr>
        <th scope="row">${this._globalState.l10n.localize(`cpanel.tabs.chart.text_dialog.${row.name}`)}</th>
        <td>${row.chart ? this._renderControl(row.chart, { disabled: isChartFontFollowing }) : nothing}</td>
        <td class="link">${row.link ? this._renderControl(`controlPanel.caption.${row.link}`) : nothing}</td>
        <td>${this._renderControl(row.caption, isLinked ? { disabled: true, valueKey: row.chart } : {})}</td>
      </tr>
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
        <table>
          <thead>
            <tr>
              <td></td>
              <th scope="col">${l10n.localize('cpanel.tabs.chart.text_dialog.chart')}</th>
              <!-- A link icon; the hidden text names the column -->
              <th scope="col" class="link">
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
                  stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/>
                  <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>
                </svg>
                <span class="sr-only">${l10n.localize('cpanel.tabs.chart.text_dialog.same_as_chart')}</span>
              </th>
              <th scope="col">${l10n.localize('cpanel.tabs.chart.text_dialog.caption')}</th>
            </tr>
          </thead>
          <tbody>
            ${TEXT_ROWS.map(row => this._renderRow(row))}
          </tbody>
        </table>
        <!-- Closes the Control Panel, leaving the chart, its caption and
             this dialog, so changes can be seen (see
             ParaControlPanel.previewCaption) -->
        <button @click=${() => this.dispatchEvent(new CustomEvent('preview-caption'))}>
          ${l10n.localize('cpanel.tabs.audio.captions_dialog.preview')}
        </button>
      </fizz-dialog>
    `;
  }

  // Both columns, and the links, back to their defaults. At its default,
  // each font setting hands control back to page CSS
  // (--paracharts-chart-font-family, --paracharts-caption-*; see
  // parachart.ts).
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
