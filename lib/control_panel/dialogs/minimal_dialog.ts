// MINIMAL SETTINGS: the dialog opened by the gear beside "Minimal mode" on
// the Controls tab. It sets the values Minimal mode applies (the
// ui.minimal.* settings), in four groups side by side: lines and symbols,
// axes and grid, text and spacing, and popups and captions. Changes apply at once while the mode
// is on (ParaView.settingDidChange re-applies it). The values are saved on
// the device as the user's preferences, since each has a control.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

const MINIMAL_VIEW = 'controlPanel.tabs.chart.minimal.dialog';
// The four groups, by their parentView under MINIMAL_VIEW, in the order
// shown, with their legend's string
const GROUPS = ['lines', 'axes', 'text', 'popups'] as const;
// How they're laid out: lines and symbols; axes and grid above text and
// spacing; popups and captions on the right
const COLUMNS: (typeof GROUPS[number])[][] = [['lines'], ['axes', 'text'], ['popups']];

/**
 * The Minimal Settings dialog: an intro line, then the ui.minimal.*
 * controls in four groups, with Reset to defaults.
 * @public
 */
@customElement('para-minimal-dialog')
export class MinimalDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* The intro line, spaced by the dialog's item gap alone */
    p {
      margin: 0;
    }
    /* The groups side by side, stacking when there's no room; a wrapping
       flex row, since the dialog sizes each item to its content
       (dialogLayoutStyles) */
    .groups {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      align-items: flex-start;
    }
    /* Each column's groups stacked */
    .column {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    /* Framed like Advanced Settings' groups; wide enough for the sliders */
    fieldset {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 0.75rem;
      min-width: 13rem;
      margin: 0;
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
    }
    legend::first-letter {
      text-transform: capitalize;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // Inserted in the order shown within each group
    for (const key of [
      // The visited point's halo and its opacity, dimming the other series
      // on a visit, and hiding the focus ring, with the lines and symbols
      // (Highlight Options' settings, as the mode sets them)
      'lineWidth', 'symbolRadius', 'symbolFill', 'symbolStrokeWidth', 'leaderLineWidth', 'visitedStyle', 'haloOpacity', 'isDimOtherSeries', 'isHideSystemFocusRing', 'isMutedPalette',
      'isDrawAxisLines', 'tickLength', 'tickGap',
      'horizGridlineWidth', 'vertGridlineWidth',
      'fontFamily', 'fontScale', 'fontWeight', 'padding', 'titleGap', 'axisTitleGap', 'isPlainTabs',
      'isShowPopups', 'popupActivation', 'popupShape', 'popupFill', 'popupFontSize', 'popupOpacity', 'popupMargin', 'popupPadding', 'captionFormat',
      'isExplorationBarVisible',
    ]) {
      this._paraState.settingControls.insert(`ui.minimal.${key}`);
    }
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.minimal_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <p>${l10n.localize('cpanel.tabs.chart.minimal_dialog.intro')}</p>
        <!-- Three columns (COLUMNS); the groups in each stacked -->
        <div class="groups">
          ${COLUMNS.map(column => html`
            <div class="column">
              ${column.map(group => html`
                <fieldset>
                  <legend>${l10n.localize(`cpanel.tabs.chart.minimal_dialog.${group}`)}</legend>
                  <!-- Sliders show their label above the track, as in the
                       Dyslexia dialog (DIALOG_SLIDER_OPTIONS) -->
                  ${this._paraState.settingControls.getContent(`${MINIMAL_VIEW}.${group}`, [],
                    { slider: DIALOG_SLIDER_OPTIONS })}
                </fieldset>
              `)}
            </div>
          `)}
        </div>
      </fizz-dialog>
    `;
  }

  // Back to the defaults, in every group; UserPreferenceManager forgets the
  // saved values
  protected _resetToDefaults() {
    resetViews(this._paraState, GROUPS.map(group => `${MINIMAL_VIEW}.${group}`));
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
    'para-minimal-dialog': MinimalDialog;
  }
}
