// AXES AND GRID OPTIONS: the dialog opened by the "Axes and grid" button on
// the Chart tab, under the y-range (charts with axes only). Two columns:
// each axis's line, tick length and gap between the axis and its ticks
// (axis.horiz.*, axis.vert.*), and beside them when the horizontal and
// vertical gridlines show and how wide (grid.horizStrokeWidth,
// grid.vertStrokeWidth). ParaView redraws the chart when any of these
// change, since they're built when it's drawn. Before this dialog, only
// Minimal Options had any of these, as the values the mode applies; here
// they're the chart's own settings, saved as the reader's preferences.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews, resetSettings } from './dialog_reset';
// A gridline width setting as hidden, on hover or always, and a width
import { gridlineChoice, gridlineSetting, type GridlineShow } from '../gridline_choice';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// Each axis's settings, by their view in the config (lib/config/axis/*),
// for display and for Reset
const HORIZ_VIEW = 'controlPanel.tabs.chart.axes.dialog.horiz';
const VERT_VIEW = 'controlPanel.tabs.chart.axes.dialog.vert';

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

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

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
    legend::first-letter,
    .choice span::first-letter,
    .width span::first-letter {
      text-transform: capitalize;
    }
    /* A gridline choice: its radio buttons, one under another, then its
       width slider */
    .choice {
      display: inline-flex;
      align-items: center;
      gap: 0.25em;
      white-space: nowrap;
    }
    /* No browser start margin, so the buttons line up with the legend (as
       vertical radio lists do elsewhere) */
    .choice input {
      margin-inline-start: 0;
    }
    /* ::first-letter only applies to block containers */
    .choice span,
    .width span {
      display: inline-block;
    }
    .width {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .width output {
      min-width: 1.5rem;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // In the order they're shown, for each axis
    for (const axis of ['horiz', 'vert']) {
      this._paraState.settingControls.insert(`axis.${axis}.line.isDrawAxisLine`);
      this._paraState.settingControls.insert(`axis.${axis}.ticks.length`);
      this._paraState.settingControls.insert(`axis.${axis}.ticks.offsetGap`);
    }
  }

  render() {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.chart.axes_dialog.${k}`);
    const controls = this._paraState.settingControls;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${key('title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <div class="columns">
          <div class="column">
            <fieldset>
              <legend>${key('horiz_axis')}</legend>
              ${controls.getContent(HORIZ_VIEW)}
            </fieldset>
            <fieldset>
              <legend>${key('vert_axis')}</legend>
              ${controls.getContent(VERT_VIEW)}
            </fieldset>
          </div>
          <div class="column">
            ${this._gridlines('grid.horizStrokeWidth', key('horiz_gridlines'), key)}
            ${this._gridlines('grid.vertStrokeWidth', key('vert_gridlines'), key)}
          </div>
        </div>
      </fizz-dialog>
    `;
  }

  // GRIDLINES: one kind's choice, three radio buttons (hidden, on hover,
  // always), sharing a name so they're one group to the keyboard and to
  // screen readers, named by the fieldset's legend; then its width, a
  // slider that stays shown, and is disabled while they're hidden. One
  // width setting holds both (gridline_choice.ts).
  protected _gridlines(path: GridlinePath, legend: string, key: (k: string) => string) {
    const { show, width } = gridlineChoice(this._setting(path));
    const name = path.replace('.', '-');
    const choices: [GridlineShow, string][] = [
      ['hidden', key('hidden')], ['hover', key('on_hover')], ['always', key('always')],
    ];
    return html`
      <fieldset>
        <legend>${legend}</legend>
        ${choices.map(([value, label]) => html`
          <label class="choice">
            <input type="radio" name=${name} value=${value}
              .checked=${show === value}
              @change=${() => this._setGridlines(path, value, width)}>
            <span>${label}</span>
          </label>
        `)}
        <label class="width">
          <span>${key('width')}</span>
          <input type="range" min="1" max="4" step="0.5"
            .value=${String(width)}
            ?disabled=${show === 'hidden'}
            @input=${(e: Event) => this._setGridlines(path, show,
              +(e.target as HTMLInputElement).value)}>
          <output>${width}</output>
        </label>
      </fieldset>
    `;
  }

  // A gridline width setting's current value
  protected _setting(path: GridlinePath): string {
    return this._paraState.config.grid[path === 'grid.horizStrokeWidth' ? 'horizStrokeWidth' : 'vertStrokeWidth'];
  }

  // A gridline choice made: saved as the reader's preference, like any
  // control's. A wider hover width the setting had (an author's '1 3') is
  // kept while they're always shown (gridlineSetting()).
  protected _setGridlines(path: GridlinePath, show: GridlineShow, width: number) {
    const { hover } = gridlineChoice(this._setting(path));
    const value = gridlineSetting(show, width, hover);
    this._paraState.updateConfig(draft => {
      if (path === 'grid.horizStrokeWidth') draft.grid.horizStrokeWidth = value;
      else draft.grid.vertStrokeWidth = value;
    });
  }

  // Every setting in the dialog back to its default (the chart type's, such
  // as no vertical gridlines on a line chart). UserPreferenceManager then
  // forgets the saved values.
  protected _resetToDefaults() {
    resetViews(this._paraState, [HORIZ_VIEW, VERT_VIEW]);
    resetSettings(this._paraState, [...GRIDLINE_PATHS]);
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
