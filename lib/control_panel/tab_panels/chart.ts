import { ControlPanelTabPanel } from './tab_panel';

import {
  html, css,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { createRef, ref } from 'lit/directives/ref.js';
// Text Options is hosted by the Control Panel (control_panel.ts), so its
// Preview caption button can close the panel; this tab opens it through it
// The SparkBraille settings are on the Data tab, beside its checkbox, and
// the Marker settings on the Annotations tab
import { TactileSettingsDialog } from '../dialogs';
// Dyslexia mode's dialog (moved here from the Controls tab)
import { DyslexiaDialog } from '../dialogs';
// Low vision mode's dialog (moved here from the Style tab)
import { LowVisionModeDialog } from '../dialogs';
import { settingWithGear, gearStyles } from '../../ui';
import { PopupSettingsDialog } from '../../view/popup';
import { LegendSettingsDialog } from '../dialogs/legend_dialog';
import { CrosshairSettingsDialog } from '../dialogs/crosshair_dialog';
// Axes and Grid Options, and the charts that have axes for it
import { AxesDialog } from '../dialogs/axes_dialog';
// Spacing Options: padding and titles' spacing
import { SpacingDialog } from '../dialogs/spacing_dialog';
import { SketchingDialog } from '../dialogs/sketching_dialog';
import { PlaneChartInfo } from '../../chart_types/plane_chart';
import { PastryChartInfo } from '../../chart_types/pastry_chart';
// This chart type's own options, in their own dialog (Chart Type Options)
import { ChartTypeSettingsDialog, CHART_TYPE_VIEW, chartTypeOptionsText } from '../dialogs/chart_type_dialog';

// Chart types that draw a crosshair
const CROSSHAIR_TYPES: string[] = ['bar', 'column', 'line', 'waterfall', 'scatter', 'histogram', 'heatmap'];


/**
 * The Chart tab, in three columns: size and y range, with a button for
 * the axes and gridlines (Axes and Grid Options); a button for this chart
 * type's own options (Chart Type Options), then popups (gear: Popup
 * Options), the crosshair, and the legend; and the chart-wide modes and
 * dialogs: Dyslexia mode, Low vision mode, and Tactile mode, each with a
 * gear, and a Text button for Text Options. (The caption's options are on the Captions tab,
 * and the chart style is on the Style tab, colors.ts.)
 */
@customElement('para-chart-panel')
export class ChartPanel extends ControlPanelTabPanel {
  // Dyslexia Settings, opened by Dyslexia mode's gear
  protected _dyslexiaDialogRef = createRef<DyslexiaDialog>();
  // Low Vision Options, opened by Low vision mode's gear
  protected _lowVisionDialogRef = createRef<LowVisionModeDialog>();
  protected _tactileDialogRef = createRef<TactileSettingsDialog>();
  protected _popupDialogRef = createRef<PopupSettingsDialog>();
  protected _legendDialogRef = createRef<LegendSettingsDialog>();
  protected _crosshairDialogRef = createRef<CrosshairSettingsDialog>();
  // Axes and Grid Options, Spacing Options, and Chart Type Options (which
  // opens Symbol Options), opened by this tab's buttons and by Minimal
  // Options (showDialog())
  protected _axesDialogRef = createRef<AxesDialog>();
  protected _spacingDialogRef = createRef<SpacingDialog>();
  protected _chartTypeDialogRef = createRef<ChartTypeSettingsDialog>();
  protected _sketchingDialogRef = createRef<SketchingDialog>();

  static styles = [
    ...ControlPanelTabPanel.styles,
    gearStyles,
    css`
      /* Three columns like the Audio tab's (size; this chart's own options
         with popups; the settings dialogs), left- and top-aligned, as tall
         as the tallest, with a faint border between them */
      .tab-content {
        padding: 0.75em;
        gap: 0.75rem;
        align-items: stretch;
      }
      .tab-content > section {
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        gap: 0.5em;
        white-space: nowrap;
      }
      .tab-content > section + section {
        border-inline-start: 1px solid color-mix(in srgb, currentColor 12%, transparent);
        padding-inline-start: 0.75rem;
      }
      /* Size and y-range: two groups side by side, each a label on top
         and its two fields one above the other, the fields' inputs lined up
         at the right */
      .pairs {
        display: flex;
        gap: 0.9rem;
      }
      /* The Axes & grid and Spacing buttons side by side */
      .size-buttons {
        display: flex;
        gap: 0.5rem;
      }
      fieldset.pair {
        /* Each field just wide enough for four digits (about 0.55em each,
           measured in the browser) and the number input's up and down
           arrows (about 16px) */
        --textfield-width: calc(2.2em + 16px);
        --textfield-max-width: none;
        border: none;
        padding: 0;
        margin: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 0.5em;
      }
      fieldset.pair legend {
        padding: 0;
        margin-bottom: 0.25rem;
      }
      fieldset.pair legend::first-letter {
        text-transform: capitalize;
      }
      button::first-letter {
        text-transform: capitalize;
      }
      /* The hand-built Show legend checkbox, laid out like the generated
         checkboxes */
      label.legend-toggle {
        display: inline-flex;
        align-items: center;
        gap: 0.25em;
        white-space: nowrap;
      }
      label.legend-toggle input {
        margin-inline-start: 0;
      }
      label.legend-toggle span {
        display: inline-block;
      }
      label.legend-toggle span::first-letter {
        text-transform: uppercase;
      }
    `
  ];

  connectedCallback() {
    super.connectedCallback();
    // The legend's master switch, and its estimated and projected values; the
    // Legend dialog renders their controls
    this._paraState.settingControls.insert('legend.isDrawLegend');
    this._paraState.settingControls.insert('legend.isDrawStatusLegend');
    // Dyslexia mode, first (it was on the Controls tab)
    this._paraState.settingControls.insert('ui.isDyslexiaModeEnabled');
    // Low vision mode, under it (its dialog inserts no controls)
    this._paraState.settingControls.insert('ui.isLowVisionModeEnabled');
    // Tactile mode is also in the Tactile dialog, which inserts it too
    this._paraState.settingControls.insert('chart.isTactileEnabled');
    // Show crosshair (also in Crosshair Settings, which inserts it too)
    this._paraState.settingControls.insert('crosshair.isShown');
    // The dialogs this tab renders (SettingControlContainer explains why
    // here). The Legend dialog inserts its own, per legend, once the chart
    // is drawn.
    for (const dialog of [SpacingDialog, AxesDialog, ChartTypeSettingsDialog,
        CrosshairSettingsDialog, PopupSettingsDialog, DyslexiaDialog, TactileSettingsDialog, SketchingDialog]) {
      dialog.registerControls(this._paraState);
    }
  }

  // Whether this chart currently draws its legend, asked of the chart itself
  // (BaseChartInfo.isLegendDrawn), so each chart type's own rule applies
  protected get _isLegendShown(): boolean {
    try {
      return this._paraState.chartInfo.isLegendDrawn();
    } catch {
      // No chart yet: fall back to the master switch
      return this._paraState.config.legend.isDrawLegend;
    }
  }

  // Show sets both the master switch (isDrawLegend) and "always"
  // (isAlwaysDrawLegend) on, so even a single-series chart shows a legend;
  // hide sets both off. Each legend's own isAlwaysDrawLegend is set first
  // (the Legend dialog stores that per legend, and a legend's own value
  // wins), then the chart-wide values. The legend ids are captured before
  // any change, since changing these settings rebuilds the legends and
  // resets their ids; and the chart-wide change goes last, so the final
  // rebuild (data_layer.ts) sees the finished state.
  protected _setLegendShown(on: boolean) {
    const ids = this._paraState._legends.length
      ? this._paraState._legends.map(legend => legend.id)
      : ['legend-0'];
    for (const id of ids) {
      this._paraState.updateConfig(draft => {
        draft.legend.isAlwaysDrawLegend = on;
      }, false, id);
    }
    this._paraState.updateConfig(draft => {
      draft.legend.isDrawLegend = on;
      draft.legend.isAlwaysDrawLegend = on;
    });
  }

  // SIZE AND Y-RANGE: two small groups side by side, each a label on top
  // and its two fields one above the other: "Size", width and height; and
  // "Y-axis", min and max (charts with a y-range only; the minY and maxY
  // views are empty on the others). The y-range's fields show only "min"
  // and "max"; screen readers hear the full name ("min y-value") from
  // aria-label, after the group's name.
  protected _renderSizeAndRange() {
    const controls = this._paraState.settingControls;
    const l10n = this._globalState.l10n;
    const field = (view: string, labelKey?: string, nameKey?: string) =>
      controls.getContent(`controlPanel.tabs.chart.general.${view}`, [], labelKey
        ? { textfield: { labelKey, ariaLabel: l10n.localize(nameKey!) } }
        : {});
    const minY = field('minY', 'cpanel.tabs.chart.min', 'cpanel.tabs.chart.min_y');
    const maxY = field('maxY', 'cpanel.tabs.chart.max', 'cpanel.tabs.chart.max_y');
    return html`
      <div class="pairs">
        <fieldset class="pair">
          <legend>${l10n.localize('cpanel.tabs.chart.size')}</legend>
          ${field('width')}
          ${field('height')}
        </fieldset>
        ${minY.length || maxY.length
          ? html`
            <fieldset class="pair">
              <legend>${l10n.localize('cpanel.tabs.chart.y_axis')}</legend>
              ${minY}${maxY}
            </fieldset>`
          : ''}
      </div>
    `;
  }

  // MINIMAL OPTIONS' SUMMARY: this tab's dialogs, by name, for its gears
  // (ParaControlPanel.openSettingsDialog). hasDialog() says whether this
  // chart has the dialog at all: the line widths are in Chart Type Options
  // for line charts, and the labels for pies and donuts; symbols only for chart types that draw them, and
  // axes only for charts with axes.
  hasDialog(id: string): boolean {
    switch (id) {
      case 'chartType':
        return !!this._paraState.settingControls.info('type.line.lineWidth')
          || this._paraState.chartInfo instanceof PastryChartInfo;
      case 'symbols':
        return !!this._chartTypeDialogRef.value?.hasSymbols;
      case 'axes':
        return this._paraState.chartInfo instanceof PlaneChartInfo;
      case 'sketching':
      case 'spacing':
      case 'popup':
        return true;
      default:
        return false;
    }
  }

  // Open one of them; the promise settles when it closes
  showDialog(id: string): Promise<void> | undefined {
    switch (id) {
      case 'chartType': return this._chartTypeDialogRef.value?.show();
      case 'symbols': return this._chartTypeDialogRef.value?.showSymbolsDialog();
      case 'axes': return this._axesDialogRef.value?.show();
      case 'spacing': return this._spacingDialogRef.value?.show();
      case 'popup': return this._popupDialogRef.value?.show();
      case 'sketching': return this._sketchingDialogRef.value?.show();
      default: return undefined;
    }
  }

  render() {
    // This chart type's own controls, only to see whether it has any: they're
    // shown in Chart Type Options, not here
    const hasChartTypeOptions = this._paraState.settingControls.getContent(CHART_TYPE_VIEW).length > 0;
    // The popups, crosshair and legend checkboxes are labeled without
    // "show" here ("Popups"): beside their gears they read as switches.
    // Their dialogs keep "show crosshair" and the like.
    const popupsContent = this._paraState.settingControls.getContent(`controlPanel.tabs.chart.popups`,
      [], { checkbox: { labelKey: 'cpanel.tabs.chart.popups' } });
    const l10n = this._globalState.l10n;
    return html`
      <div class="tab-content">
        <section id="size">
          ${this._renderSizeAndRange()}
          <!-- Under the size and y-axis, side by side: an Axes & grid
               button for Axes and Grid Options, on charts with axes (not
               pie, donut or Venn), and a Spacing button for Spacing
               Options, on every chart: the room around it and around its
               titles -->
          <div class="size-buttons">
            ${this._paraState.chartInfo instanceof PlaneChartInfo
              ? html`
                <button @click=${() => this._axesDialogRef.value?.show()}>
                  ${l10n.localize('cpanel.tabs.chart.axes_and_grid')}
                </button>`
              : ''}
            <button @click=${() => this._spacingDialogRef.value?.show()}>
              ${l10n.localize('cpanel.tabs.chart.spacing')}
            </button>
          </div>
        </section>
        <!-- A button for this chart type's own options, which vary from one
             chart type to the next (they were listed here, so the column
             changed shape with the chart type); then popups -->
        <section id="chart-options">
          ${hasChartTypeOptions
            ? html`
              <button @click=${() => this._chartTypeDialogRef.value?.show()}>
                <!-- Named for the chart type ("line options"), or "chart
                     options" where the locale has no name for it -->
                ${chartTypeOptionsText(path => l10n.localize(path), this._paraState.type,
                  'cpanel.tabs.chart.chart_type_settings_for',
                  'cpanel.tabs.chart.chart_type_settings')}
              </button>`
            : ''}
          <!-- Show popups with a gear for Popup Settings. Some chart types
               don't offer popups; then only the gear shows. -->
          ${settingWithGear(
            popupsContent,
            l10n.localize('cpanel.gear.popups'),
            () => this._popupDialogRef.value?.show())}
          <!-- Show crosshair with a gear for Crosshair Settings, on chart
               types that draw a crosshair -->
          ${CROSSHAIR_TYPES.includes(this._paraState.type)
            ? settingWithGear(
                this._paraState.settingControls.info('crosshair.isShown')
                  ?.render({ labelKey: 'cpanel.tabs.chart.crosshair' }),
                l10n.localize('cpanel.gear.crosshair'),
                () => this._crosshairDialogRef.value?.show())
            : ''}
          <!-- A true show/hide: checked always shows the legend, unchecked
               never does (see _setLegendShown). The Legend dialog keeps the
               two settings apart. -->
          ${settingWithGear(
            html`
              <label class="legend-toggle">
                <input
                  type="checkbox"
                  .checked=${this._isLegendShown}
                  @change=${(e: Event) => this._setLegendShown((e.target as HTMLInputElement).checked)}
                >
                <span>${l10n.localize('cpanel.tabs.chart.legend')}</span>
              </label>
            `,
            l10n.localize('cpanel.gear.legend'),
            () => this._legendDialogRef.value?.show())}
        </section>
        <!-- Dyslexia mode, Low vision mode, and Tactile mode, with gears for
             their dialogs, then the Text button -->
        <section id="dialogs">
          <!-- Dyslexia mode (also the P key) with a gear for Dyslexia
               Settings. ParaState puts the mode's values over the style's
               while it's on (_overlays()). -->
          ${settingWithGear(
            this._paraState.settingControls.info('ui.isDyslexiaModeEnabled')?.render(),
            l10n.localize('cpanel.gear.dyslexia'),
            () => this._dyslexiaDialogRef.value?.show())}
          <!-- Low vision mode, under Dyslexia mode, with a gear for Low
               Vision Options -->
          ${settingWithGear(
            this._paraState.settingControls.info('ui.isLowVisionModeEnabled')?.render(),
            l10n.localize('cpanel.gear.low_vision'),
            () => this._lowVisionDialogRef.value?.show())}
          <!-- Tactile mode, under Low vision mode, with a gear for Tactile
               Settings -->
          ${settingWithGear(
            // "Tactile mode" here; the Tactile dialog keeps "Enable tactile mode"
            this._paraState.settingControls.info('chart.isTactileEnabled')
              ?.render({ labelKey: 'cpanel.tabs.chart.tactile_mode' }),
            l10n.localize('cpanel.gear.tactile'),
            () => this._tactileDialogRef.value?.show())}
          <!-- Text Options: the chart's and the caption's text. It replaces
               the Custom font checkbox, a placeholder with no effect that
               was only there to carry the gear. -->
          <button @click=${() => this.controlPanel.showTextDialog()}>
            ${l10n.localize('cpanel.tabs.chart.text')}
          </button>
        </section>
      </div>
      <!-- Spacing Options, opened by the Spacing button -->
      <para-spacing-dialog
        ${ref(this._spacingDialogRef)}
        id="spacing-dialog"
        .globalState=${this._globalState}
      ></para-spacing-dialog>
      <!-- Axes and Grid Options, opened by the Axes and grid button -->
      <para-axes-dialog
        ${ref(this._axesDialogRef)}
        id="axes-dialog"
        .globalState=${this._globalState}
      ></para-axes-dialog>
      <!-- Chart Type Options, opened by the "Line options" (and so on)
           button -->
      <para-chart-type-settings-dialog
        ${ref(this._chartTypeDialogRef)}
        id="chart-type-settings-dialog"
        .globalState=${this._globalState}
      ></para-chart-type-settings-dialog>
      <para-crosshair-settings-dialog
        ${ref(this._crosshairDialogRef)}
        id="crosshair-settings-dialog"
        .globalState=${this._globalState}
      ></para-crosshair-settings-dialog>
      <para-popup-settings-dialog
        ${ref(this._popupDialogRef)}
        id="popup-settings-dialog"
        .globalState=${this._globalState}
      ></para-popup-settings-dialog>
      <!-- Dyslexia Settings, opened by Dyslexia mode's gear -->
      <para-dyslexia-dialog
        ${ref(this._dyslexiaDialogRef)}
        id="dyslexia-dialog"
        .globalState=${this._globalState}
      ></para-dyslexia-dialog>
      <!-- Low Vision Options, opened by Low vision mode's gear -->
      <para-low-vision-dialog
        ${ref(this._lowVisionDialogRef)}
        id="low-vision-dialog"
        .globalState=${this._globalState}
      ></para-low-vision-dialog>
      <para-tactile-settings-dialog
        ${ref(this._tactileDialogRef)}
        id="tactile-settings-dialog"
        .globalState=${this._globalState}
      ></para-tactile-settings-dialog>
      <!-- Sketching Options, opened from the Chart Style dialog -->
      <para-sketching-dialog
        ${ref(this._sketchingDialogRef)}
        id="sketching-dialog"
        .globalState=${this._globalState}
      ></para-sketching-dialog>
      <para-legend-settings-dialog
        ${ref(this._legendDialogRef)}
        id="legend-settings-dialog"
        .globalState=${this._globalState}
      ></para-legend-settings-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-chart-panel': ChartPanel;
  }
}
