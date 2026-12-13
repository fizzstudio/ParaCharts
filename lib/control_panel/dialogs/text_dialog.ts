// TEXT OPTIONS: how the chart's text and the caption's text look, as a
// grid, opened by the Text button on the Chart tab and the Text Options
// button in Captions & Descriptions Options. Each row is one property of the
// text, with the chart's control, the caption's, and a "same as chart"
// checkbox:
// - font (chart.fontFamily, controlPanel.caption.fontFamily);
// - size, as a percentage of each one's default size (chart.fontScale,
//   controlPanel.caption.fontSize: both multipliers);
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
// Each control is named for its column (e.g. "chart font", "caption font"),
// so the grid needs no column headings for a screen reader, and stacks into
// one column on a narrow screen without losing them.
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, so the
// Preview caption button can close the panel and leave this dialog up.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';
import { effectiveFontLink } from '../../common/font_link';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// Each column's settings, by their view in the config, for Reset
const CHART_VIEW = 'controlPanel.tabs.chart.text.dialog.chart';
const CAPTION_VIEW = 'controlPanel.tabs.chart.text.dialog.caption';

/** One row of the grid: the chart's setting, the caption's, and their link */
interface TextRow {
  chart?: string;
  caption: string;
  link?: 'isFontSameAsChart' | 'isSizeSameAsChart' | 'isWeightSameAsChart'
    | 'isLetterSpacingSameAsChart' | 'isWordSpacingSameAsChart';
}

const TEXT_ROWS: TextRow[] = [
  { chart: 'chart.fontFamily', caption: 'controlPanel.caption.fontFamily', link: 'isFontSameAsChart' },
  { chart: 'chart.fontScale', caption: 'controlPanel.caption.fontSize', link: 'isSizeSameAsChart' },
  { chart: 'chart.fontWeight', caption: 'controlPanel.caption.fontWeight', link: 'isWeightSameAsChart' },
  { chart: 'chart.letterSpacing', caption: 'controlPanel.caption.letterSpacing',
    link: 'isLetterSpacingSameAsChart' },
  { chart: 'chart.wordSpacing', caption: 'controlPanel.caption.wordSpacing',
    link: 'isWordSpacingSameAsChart' },
  { caption: 'controlPanel.caption.lineHeight' },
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
    /* Chart, caption, and "same as chart", a row per property, lined up at
       the bottom so the dropdowns and the sliders' tracks match */
    .text-grid {
      align-self: stretch;
      display: grid;
      grid-template-columns: minmax(12rem, 1fr) minmax(12rem, 1fr) auto;
      gap: 0.75rem 1.5rem;
      align-items: end;
    }
    .text-grid > para-slider-setting-control {
      align-self: stretch;
    }
    /* An empty cell: the chart has no line spacing, and so no link */
    .empty {
      display: block;
    }
    /* One column on a narrow screen: each control's label names its column */
    @media (max-width: 40rem) {
      .text-grid {
        grid-template-columns: 1fr;
      }
      .empty {
        display: none;
      }
    }
    button::first-letter {
      text-transform: capitalize;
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

  // A control in the grid: sliders full width with their label above, as in
  // the other options dialogs, and `extra` options (disabled, valueKey)
  protected _renderControl(key: string, extra: Record<string, unknown> = {}) {
    const info = this._paraState.settingControls.info(key);
    if (!info) return nothing;
    const base = info.controlType === 'slider' ? DIALOG_SLIDER_OPTIONS : {};
    return info.render({ ...base, ...extra });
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
      ${row.chart
        ? this._renderControl(row.chart, { disabled: isChartFontFollowing })
        : html`<span class="empty"></span>`}
      ${this._renderControl(row.caption,
        isLinked ? { disabled: true, valueKey: row.chart } : {})}
      ${row.link
        ? this._renderControl(`controlPanel.caption.${row.link}`)
        : html`<span class="empty"></span>`}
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
