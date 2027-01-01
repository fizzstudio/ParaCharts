// AXES AND GRID OPTIONS: the dialog opened by the "Axes and grid" button on
// the Chart tab, under the y-range (charts with axes only). Two columns:
// each axis's line and its title ("axis title") side by side, then its
// tick length, gap between the axis and its ticks, and gap between the
// ticks and their labels (axis.horiz.*, axis.vert.*); and
// beside them, which labels value axes show, with its options
// (axis.valueLabels and so on; only for charts with a value axis); then the
// horizontal and vertical gridlines' widths, at rest and
// on hover, 0 hiding them (grid.horizStrokeWidth, grid.vertStrokeWidth),
// then the gridlines' color
// and opacity (grid.color, grid.opacity). ParaView redraws the chart when
// the axes or the gridlines' widths change, since they're built when it's
// drawn; the color and opacity are CSS variables it follows. Before this dialog, only
// Minimal Options had any of these, as the values the mode applies; here
// they're the chart's own settings, saved as the reader's preferences.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { resetViews, resetSettings } from './dialog_reset';
// A gridline width setting as two widths, at rest and on hover
import { gridlineWidths, gridlineSetting } from '../gridline_choice';
// The gridlines' color in effect, to show in the color picker
import { gridColor } from '../../view/axis_colors';
import { cssColorToHex } from '../../common/contrast';
import { PlaneChartInfo } from '../../chart_types/plane_chart';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

// Each axis's settings, by their view in the config (lib/config/axis/*),
// for display and for Reset
const HORIZ_VIEW = 'controlPanel.tabs.chart.axes.dialog.horiz';
const VERT_VIEW = 'controlPanel.tabs.chart.axes.dialog.vert';
// Which labels value axes show (lib/config/axis/index.json)
const VALUE_AXIS_VIEW = 'controlPanel.tabs.chart.axes.dialog.valueAxis';
// The gridlines' color and opacity (lib/config/grid.json); the opacity is a
// generated control, the color drawn by hand (_gridStyle())
const GRID_STYLE_VIEW = 'controlPanel.tabs.chart.axes.dialog.gridStyle';

// The gridline width settings, drawn by hand here (gridlines())
const GRIDLINE_PATHS = ['grid.horizStrokeWidth', 'grid.vertStrokeWidth'] as const;
type GridlinePath = typeof GRIDLINE_PATHS[number];

/**
 * The Axes and Grid Options dialog: generated controls for each axis, and
 * hand-built ones for the gridlines, with Reset to defaults.
 * @public
 */
@customElement('para-axes-dialog')
export class AxesDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* Two columns: the axes, one above the other, then the gridlines */
    .columns {
      display: flex;
      gap: 1.5rem;
      align-items: flex-start;
    }
    /* An axis's two checkboxes, its line and its title, on one row */
    .toggles {
      display: flex;
      gap: 1.5rem;
    }
    .column {
      display: flex;
      flex-direction: column;
      gap: 1rem;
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
    .width span::first-letter {
      text-transform: capitalize;
    }
    /* A gridline width: its label, its slider, and the width (or
       "hidden") */
    /* ::first-letter only applies to block containers */
    .width span {
      display: inline-block;
    }
    .width {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    /* Room for the longest value, "hidden" or "2.5px", so the slider
       doesn't move as the value changes */
    .width output {
      min-width: 3.5rem;
    }
    /* The gridline color: its label, then the picker */
    .grid-color {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .grid-color span {
      display: inline-block;
    }
    .grid-color span::first-letter {
      text-transform: capitalize;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // In the order they're shown, for each axis
    for (const axis of ['horiz', 'vert']) {
      paraState.settingControls.insert(`axis.${axis}.line.isDrawAxisLine`);
      // The axis's title, beside its line
      paraState.settingControls.insert(`axis.${axis}.title.isDrawTitle`);
      paraState.settingControls.insert(`axis.${axis}.ticks.length`);
      paraState.settingControls.insert(`axis.${axis}.ticks.offsetGap`);
      paraState.settingControls.insert(`axis.${axis}.ticks.labels.offsetGap`);
    }
    paraState.settingControls.insert('axis.valueLabels');
    paraState.settingControls.insert('axis.isExtendedForLabels');
    paraState.settingControls.insert('axis.isTickHiddenWithLabel');
    paraState.settingControls.insert('axis.isLabelShownNearDatapoint');
    paraState.settingControls.insert('axis.isLineDrawnWithZeroLine');
    paraState.settingControls.insert('grid.opacity');
  }

  // An axis's two checkboxes, axis line and axis title, on one
  // row above its sliders
  protected _togglePaths(axis: 'horiz' | 'vert'): string[] {
    return [`axis.${axis}.line.isDrawAxisLine`, `axis.${axis}.title.isDrawTitle`];
  }

  protected _axisToggles(axis: 'horiz' | 'vert') {
    const controls = this._paraState.settingControls;
    return html`
      <div class="toggles">
        ${this._togglePaths(axis).map(path => controls.info(path)?.render())}
      </div>`;
  }

  render() {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.chart.axes_dialog.${k}`);
    const controls = this._paraState.settingControls;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${key('title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this._okText },
        ]}
      >
        <div class="columns">
          <div class="column">
            <!-- Sliders show their label above the track, so the dialog
                 stays narrow (DIALOG_SLIDER_OPTIONS, as in Minimal
                 Options) -->
            <fieldset>
              <legend>${key('horiz_axis')}</legend>
              ${this._axisToggles('horiz')}
              ${controls.getContent(HORIZ_VIEW, this._togglePaths('horiz'), { slider: DIALOG_SLIDER_OPTIONS })}
            </fieldset>
            <fieldset>
              <legend>${key('vert_axis')}</legend>
              ${this._axisToggles('vert')}
              ${controls.getContent(VERT_VIEW, this._togglePaths('vert'), { slider: DIALOG_SLIDER_OPTIONS })}
            </fieldset>
          </div>
          <div class="column">
            ${this._valueAxis(key)}
            ${this._gridlines('grid.horizStrokeWidth', key('horiz_gridlines'), key)}
            ${this._gridlines('grid.vertStrokeWidth', key('vert_gridlines'), key)}
            ${this._gridStyle(key)}
          </div>
        </div>
      </fizz-dialog>
    `;
  }

  // VALUE AXIS: which labels it shows, and the options that go with hiding
  // some, disabled while there's nothing for them to do. Last, whether the
  // other axis's line is drawn when this one has a zero line
  protected _valueAxis(key: (k: string) => string) {
    const { chartInfo, settingControls: controls } = this._paraState;
    if (!(chartInfo instanceof PlaneChartInfo) || !chartInfo.hasValueAxis) return nothing;
    const { valueLabels } = this._paraState.config.axis;
    const isAll = valueLabels === 'all';
    return html`
      <fieldset>
        <legend>${key('value_axis')}</legend>
        ${controls.info('axis.valueLabels')?.render()}
        ${controls.info('axis.isExtendedForLabels')?.render({ disabled: isAll || valueLabels === 'ends' })}
        ${controls.info('axis.isTickHiddenWithLabel')?.render({ disabled: isAll })}
        ${controls.info('axis.isLabelShownNearDatapoint')?.render({ disabled: isAll })}
        ${controls.info('axis.isLineDrawnWithZeroLine')?.render()}
      </fieldset>
    `;
  }

  // GRIDLINES: one kind's two widths, at rest and on hover, each a slider
  // from 0 (hidden) to 4px, in a fieldset named by its legend. One width
  // setting holds both (gridline_choice.ts): '1', '0', '1 3', '0 3'.
  protected _gridlines(path: GridlinePath, legend: string, key: (k: string) => string) {
    const { width, hover } = gridlineWidths(this._setting(path));
    const slider = (which: 'width' | 'hover', label: string, value: number) => html`
      <label class="width">
        <span>${label}</span>
        <input type="range" min="0" max="4" step="0.5"
          .value=${String(value)}
          @input=${(e: Event) => this._setGridlines(path, which, +(e.target as HTMLInputElement).value)}>
        <output>${value === 0 ? key('hidden') : `${value}px`}</output>
      </label>
    `;
    // Highlighted while opened from the Chart Style dialog, where the style sets this width
    // (dialogLayoutStyles); built by hand, so it takes the class itself
    return html`
      <fieldset aria-description=${this._paraState.styleSetDescription(path) ?? nothing}>
        <legend>${legend}</legend>
        ${slider('width', key('width'), width)}
        ${slider('hover', key('hover_width'), hover)}
      </fieldset>
    `;
  }

  // GRIDLINE STYLE: the gridlines' color and opacity, for both kinds. The
  // color is a plain color input, since its setting's default, '' (the
  // axis lines' gray, which follows the theme and contrast), isn't a color
  // the generated picker can show: this one shows the color in effect, and
  // choosing one sets grid.color. Reset puts '' back.
  protected _gridStyle(key: (k: string) => string) {
    const { grid, color } = this._paraState.config;
    const current = cssColorToHex(gridColor(grid.color, color.isDarkModeEnabled, color.contrastLevel))
      ?? '#808080';
    return html`
      <fieldset>
        <legend>${key('grid_style')}</legend>
        <label class="grid-color">
          <span>${key('grid_color')}</span>
          <input type="color" .value=${current}
            @input=${(e: Event) => this._setGridColor((e.target as HTMLInputElement).value)}>
        </label>
        <!-- The opacity slider's label above it too, like the axes' -->
        ${this._paraState.settingControls.getContent(GRID_STYLE_VIEW, [], { slider: DIALOG_SLIDER_OPTIONS })}
      </fieldset>
    `;
  }

  // A gridline color chosen: saved as the reader's preference
  protected _setGridColor(hex: string) {
    this._paraState.updateConfig(draft => { draft.grid.color = hex; });
  }

  // A gridline width setting's current value
  protected _setting(path: GridlinePath): string {
    return this._paraState.config.grid[path === 'grid.horizStrokeWidth' ? 'horizStrokeWidth' : 'vertStrokeWidth'];
  }

  // A gridline width changed: saved as the reader's preference, like any
  // control's. Each width is set on its own.
  protected _setGridlines(path: GridlinePath, which: 'width' | 'hover', width: number) {
    const widths = gridlineWidths(this._setting(path));
    widths[which] = width;
    const value = gridlineSetting(widths.width, widths.hover);
    this._paraState.updateConfig(draft => {
      if (path === 'grid.horizStrokeWidth') draft.grid.horizStrokeWidth = value;
      else draft.grid.vertStrokeWidth = value;
    });
  }

  // Every setting in the dialog back to its default (the chart type's, such
  // as no vertical gridlines on a line chart). UserPreferenceManager then
  // forgets the saved values.
  protected _resetToDefaults() {
    resetViews(this._paraState, [HORIZ_VIEW, VERT_VIEW, VALUE_AXIS_VIEW, GRID_STYLE_VIEW]);
    resetSettings(this._paraState, [...GRIDLINE_PATHS, 'grid.color']);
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
    'para-axes-dialog': AxesDialog;
  }
}
