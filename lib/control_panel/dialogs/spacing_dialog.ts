// SPACING OPTIONS: the dialog opened by the "Spacing" button on the Chart
// tab, under the y-range: the room around the chart (chart.padding, a field
// for each side), and
// the space between the chart title and the chart (chart.title.margin) and
// between each axis and its title (axis.horiz.title.gap, axis.vert.title.gap;
// charts with axes only). Before this dialog, only Minimal Options had any
// of these, as the values the mode applies; here they're the chart's own
// settings, saved as the reader's preferences. ParaView redraws the chart
// when they change, since they're laid out when it's drawn.

import { SettingControlContainer } from '../setting_control_container';
// paddingCrossStyles: the padding fields' layout, shared with Popup Options
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, paddingCrossStyles, resetButton } from '../../ui';
import { resetViews, resetSettings } from './dialog_reset';
// The padding setting as four sides, and back
import { paddingSides, paddingSetting } from '../padding_sides';
// Charts with axes, which have axis titles
import { PlaneChartInfo } from '../../chart_types/plane_chart';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
// The padding fields compare with what they show, so an entry refused goes
// back to the side's padding
import { live } from 'lit/directives/live.js';
import { type ParaState } from '../../state';

// The titles' spacing settings, by their view in the config, for display
// and for Reset
const TITLES_VIEW = 'controlPanel.tabs.chart.spacing.dialog.titles';
// The axis titles' gaps, left out on charts without axes
const AXIS_TITLE_GAPS = ['axis.horiz.title.gap', 'axis.vert.title.gap'];

// The padding's sides, each with its place in the .pad-cross grid
type Side = 'top' | 'right' | 'bottom' | 'left';

/**
 * The Spacing Options dialog: hand-built number fields for the padding,
 * around a box standing for the chart, as Popup Options lays out the
 * popup's, and generated sliders for the titles' spacing, with Reset to
 * defaults.
 * @public
 */
@customElement('para-spacing-dialog')
export class SpacingDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Chart tab): it shows config, the setting controls, and chartInfo (set with a chart load, which also sets config); stale_renders.mjs
  // found nothing stale.
  static rendersOnStateReads = true;


  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, paddingCrossStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    fieldset {
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    legend::first-letter {
      text-transform: capitalize;
    }
    /* Full-width sliders inside a group */
    fieldset > para-slider-setting-control {
      align-self: stretch;
    }
    /* The padding cross itself (the four fields around a box standing for
       the chart) is paddingCrossStyles, shared with Popup Options. Each
       padding here: its one-word label centered above its number field, as
       the generated fields' stacked option draws them in Popup Options */
    .pad-cross label {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 0.15rem;
    }
    .pad-cross span {
      display: inline-block;
    }
    .pad-cross span::first-letter {
      text-transform: uppercase;
    }
    .pad-cross input {
      max-width: 60px;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // In the order they're shown. (By name, not from AXIS_TITLE_GAPS: the
    // inserted-controls test reads each insert() call's key.)
    paraState.settingControls.insert('chart.title.margin');
    paraState.settingControls.insert('axis.horiz.title.gap');
    paraState.settingControls.insert('axis.vert.title.gap');
  }

  render() {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.chart.spacing_dialog.${k}`);
    // The axis titles' gaps only on charts with axes
    const except = this._paraState.chartInfo instanceof PlaneChartInfo ? [] : AXIS_TITLE_GAPS;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${key('title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        ${this._renderPadding(key)}
        <!-- Sliders show their label above the track, as in the other
             options dialogs -->
        <fieldset>
          <legend>${key('titles')}</legend>
          ${this._paraState.settingControls.getContent(TITLES_VIEW, except, { slider: DIALOG_SLIDER_OPTIONS })}
        </fieldset>
      </fizz-dialog>
    `;
  }

  // PADDING: one setting, one to four numbers in CSS order, shown as four
  // number fields around a box standing for the chart, in a group, so each
  // needs only a one-word visible label ("top"); screen readers hear the
  // full name ("top padding") from aria-label. Each field changes only its
  // own side (padding_sides.ts).
  protected _renderPadding(key: (k: string) => string) {
    const sides = paddingSides(this._paraState.config.chart.padding);
    const pad = (side: Side) => html`
      <div class="pad-${side}">
        <label>
          <span>${key(`pad_${side}`)}</span>
          <input type="number" min="0" max="200" step="1"
            aria-label=${key(`${side}_padding`)}
            .value=${live(String(sides[side]))}
            @change=${(e: Event) => this._setPadding(side, (e.target as HTMLInputElement).value)}>
        </label>
      </div>`;
    // Highlighted while opened from the Chart Style dialog, where the style sets the padding
    // (dialogLayoutStyles); built by hand, so it takes the class itself
    return html`
      <fieldset aria-description=${this._paraState.styleSetDescription('chart.padding') ?? nothing}>
        <legend>${key('around')}</legend>
        <div class="pad-cross">
          ${pad('top')}
          ${pad('left')}
          <div class="pad-box" aria-hidden="true">${key('pad_chart')}</div>
          ${pad('right')}
          ${pad('bottom')}
        </div>
      </fieldset>
    `;
  }

  // A padding typed: that side only, saved as the reader's preference, like
  // any control's. An empty or negative entry is ignored, and the field
  // shows the side's padding again on the next render.
  protected _setPadding(side: Side, text: string) {
    const value = parseFloat(text);
    if (!Number.isFinite(value) || value < 0) {
      this.requestUpdate();
      return;
    }
    const sides = { ...paddingSides(this._paraState.config.chart.padding), [side]: value };
    this._paraState.updateConfig(draft => { draft.chart.padding = paddingSetting(sides); });
  }

  // The padding and the titles' spacing back to their defaults;
  // UserPreferenceManager then forgets the saved values
  protected _resetToDefaults() {
    resetViews(this._paraState, [TITLES_VIEW]);
    resetSettings(this._paraState, ['chart.padding']);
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
    'para-spacing-dialog': SpacingDialog;
  }
}
