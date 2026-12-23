
import { ParaComponent } from '../../components';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
// The warning shown under a control when its highlight has low contrast
import { NON_TEXT_MINIMUM } from '../../view/highlight_contrast';
import { visitColorContrast, haloContrast } from '../../state/focus_ring_guard';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
// The same icon as the Control Panel's contrast warning badge
import warningIcon from '../../assets/warning-icon.svg?raw';
import { type ParaState } from '../../state';

// The visited state's settings, by their view in the config
// (lib/config/highlight.json), for display and for Reset
const VISITED_VIEW = 'controlPanel.tabs.color.highlight.dialog.visited';
// The visited series' setting, dimming the others
// (chart.isDimOtherSeriesOnVisit, in lib/config/chart/index.json)
const SERIES_VIEW = 'controlPanel.tabs.color.highlight.dialog.series';
// The chart's focus ring (ui.isHideSystemFocusRing, in lib/config/ui/index.json)
const FOCUS_VIEW = 'controlPanel.tabs.color.highlight.dialog.focus';

/**
 * The Highlight Options dialog: how chart highlights look, opened by the
 * Colors tab's "Highlights" button. For now, the visited state (the point
 * the reader is on), two options side by side: a color change and a larger
 * size, with a color picker for the color under it, or a halo in the series
 * color, with its opacity under it (highlight.*; drawn by DatapointView,
 * decided in visited_style.ts). Then the visited series: whether the other
 * series dim while it's visited (chart.isDimOtherSeriesOnVisit). Last, the
 * chart's focus: whether the browser's focus ring around the chart is
 * hidden (ui.isHideSystemFocusRing). Minimal mode chooses the halo, the
 * dimming and no focus ring.
 * @public
 */
@customElement('para-highlight-dialog')
export class HighlightDialog extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Colors tab): it shows config, the setting controls,
  // and contrast ratios worked out from the palette (ParaState.palettes) and
  // the chart's series, which load along with a config change.
  static rendersOnStateReads = true;

  protected _dialogRef = createRef<Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
    /* The visited state's two options side by side in a framed group, like
       the dialogs' others, and the visited series' and the focus ring's
       options each in another */
    #visited,
    #series,
    #focus {
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
    }
    #visited legend::first-letter,
    #series legend::first-letter,
    #focus legend::first-letter,
    .choice span::first-letter {
      text-transform: capitalize;
    }
    .options {
      display: flex;
      gap: 1.5rem;
      align-items: flex-start;
    }
    /* Each option: its radio button, with its own setting under it */
    .option {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
    }
    .choice {
      display: inline-flex;
      align-items: center;
      gap: 0.25em;
      white-space: nowrap;
    }
    /* No browser start margin, so the button lines up with the control
       under it (as checkboxes and vertical radio lists do) */
    .choice input {
      margin-inline-start: 0;
    }
    /* ::first-letter only applies to block containers */
    .choice span {
      display: inline-block;
    }
    /* The low-contrast warning under a control: the icon, then the text */
    .contrast {
      margin: 0;
      display: inline-flex;
      align-items: center;
      gap: 0.3em;
      font-size: 0.85em;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // The style's radio buttons are built here (render()), each with its
    // own setting under it, which a radio group control can't do; so only
    // the two settings' controls are inserted
    paraState.settingControls.insert('highlight.visitedColor');
    paraState.settingControls.insert('highlight.haloOpacity');
    // A plain checkbox, in its own group under the visited point's
    paraState.settingControls.insert('chart.isDimOtherSeriesOnVisit');
    // Likewise, in its own group last
    paraState.settingControls.insert('ui.isHideSystemFocusRing');
  }

  // The two styles side by side, each a radio button with its own setting
  // under it: the color picker under "color and size", the halo's opacity
  // under "halo". Both settings stay shown and usable; each takes effect
  // when its style is chosen. The buttons share a name, so they're one
  // group to the keyboard (arrow keys) and to screen readers, named by the
  // fieldset's legend.
  render() {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.colors.highlight_dialog.${k}`);
    const controls = this._paraState.settingControls;
    const isHalo = this._paraState.config.highlight.visitedStyle === 'halo';
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.colors.highlight_dialog.title')}
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), {tag: 'ok', text: this.btnText}]}
      >
        <!-- Highlighted while opened from the Chart Style dialog, where the
             style sets the visited style (dialogLayoutStyles) -->
        <fieldset id="visited"
          aria-description=${this._paraState.styleSetDescription('highlight.visitedStyle') ?? nothing}>
          <legend>${key('visited')}</legend>
          <div class="options">
            <div class="option">
              <label class="choice">
                <input type="radio" name="visited-style" value="color"
                  .checked=${!isHalo}
                  @change=${() => this._setStyle('color')}>
                <span>${key('style_color')}</span>
              </label>
              ${controls.info('highlight.visitedColor')?.render()}
              ${this._contrastNote(this._colorContrast())}
            </div>
            <div class="option">
              <label class="choice">
                <input type="radio" name="visited-style" value="halo"
                  .checked=${isHalo}
                  @change=${() => this._setStyle('halo')}>
                <span>${key('style_halo')}</span>
              </label>
              ${controls.info('highlight.haloOpacity')?.render()}
              ${this._contrastNote(this._haloContrast())}
            </div>
          </div>
        </fieldset>
        <!-- Dimming the other series while one is visited. Hovering or
             pinning a legend item or direct label dims them either way -->
        <fieldset id="series">
          <legend>${key('visited_series')}</legend>
          ${controls.info('chart.isDimOtherSeriesOnVisit')?.render()}
        </fieldset>
        <!-- Hiding the browser's focus ring around the chart, for readers
             who find it distracting -->
        <fieldset id="focus">
          <legend>${key('focus')}</legend>
          ${controls.info('ui.isHideSystemFocusRing')?.render()}
        </fieldset>
      </fizz-dialog>
    `;
  }

  // LOW CONTRAST: under each control, a warning icon and "May be hard to
  // see" when its highlight's contrast with the background is under 3:1
  // (WCAG's minimum for graphics; highlight_contrast.ts), and nothing
  // otherwise. Kept short on purpose: these are the reader's own choices,
  // and they don't need numbers to decide. Checked on every render, so it
  // follows the picker, the slider, the palette and the background.

  // The highlight color against the chart's background. The same measures
  // decide whether Minimal may hide the focus ring (focus_ring_guard.ts),
  // so the warning here and the guard agree.
  protected _colorContrast(): number | null {
    return visitColorContrast(this._paraState);
  }

  // The weakest halo among this chart's series colors, at the chosen opacity
  protected _haloContrast(): number | null {
    return haloContrast(this._paraState);
  }

  // The warning, or nothing (also when the colors can't be read). The icon
  // is decoration; the text says it.
  protected _contrastNote(ratio: number | null) {
    if (ratio === null || ratio >= NON_TEXT_MINIMUM) return '';
    return html`
      <p class="contrast">
        <span aria-hidden="true">${unsafeSVG(warningIcon)}</span>
        ${this._key('contrast_low')}
      </p>`;
  }

  // A string of this dialog's
  protected _key(k: string): string {
    return this._globalState.l10n.localize(`cpanel.tabs.colors.highlight_dialog.${k}`);
  }

  // Choose the visited style. A change like any control's: saved as the
  // reader's preference, and ParaView redraws the chart (settingDidChange()).
  protected _setStyle(style: 'color' | 'halo') {
    this._paraState.updateConfig(draft => {
      draft.highlight.visitedStyle = style;
    });
  }

  protected _resetToDefaults() {
    // The visited style, color and halo opacity, the series dimming and
    // the focus ring (saved preferences forgotten)
    resetViews(this._paraState, [VISITED_VIEW, SERIES_VIEW, FOCUS_VIEW]);
  }

  /**
   * Show the dialog
   */
  async show() {
    // Focus starts on the close button (×), as in every fizz-dialog
    await this._dialogRef.value!.show();
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'para-highlight-dialog': HighlightDialog;
  }

}
