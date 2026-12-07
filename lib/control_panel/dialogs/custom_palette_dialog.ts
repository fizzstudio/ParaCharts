// CUSTOM PALETTE: opened by the Custom palette button under the Colors tab's
// palette cards. Sets the eight colors of the Custom palette
// (color.custom1–custom8). A color left empty uses the same color of the
// first palette (Colors._makeCustomPalette in lib/common/colors.ts), so each
// picker shows the color actually in use. Changing a color also chooses the
// Custom palette, so the chart shows the change.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

const KEY = 'cpanel.tabs.colors.custom_palette_dialog';

type CustomColorKey = 'custom1' | 'custom2' | 'custom3' | 'custom4'
  | 'custom5' | 'custom6' | 'custom7' | 'custom8';

/** The settings, in palette order */
export const CUSTOM_COLOR_KEYS: readonly CustomColorKey[] = [
  'custom1', 'custom2', 'custom3', 'custom4', 'custom5', 'custom6', 'custom7', 'custom8',
];

/** Any CSS color as #rrggbb, for <input type="color">; black if it can't be */
function toHex(color: string): string {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx || !color) return '#000000';
  ctx.fillStyle = '#000000';
  ctx.fillStyle = color;
  // fillStyle normalizes opaque colors to #rrggbb, translucent ones to rgba()
  return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : '#000000';
}

/**
 * @public
 */
@customElement('para-custom-palette-dialog')
export class CustomPaletteDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* Two columns of four, in palette order down each column */
    .colors {
      display: grid;
      grid-template-rows: repeat(4, auto);
      grid-auto-flow: column;
      gap: 0.6rem 2rem;
    }
    label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    /* ::first-letter doesn't apply to flex containers like these labels,
       so the label text sits in an inline-block span */
    .label-text {
      display: inline-block;
    }
    .label-text::first-letter {
      text-transform: capitalize;
    }
  `];

  /** The color in use for a custom color: its setting, else the first palette's */
  colorInUse(index: number): string {
    return this._paraState.config.color[CUSTOM_COLOR_KEYS[index]]
      || this._paraState.colors.palettes[0].colors[index].value;
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize(`${KEY}.title`)}
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        <div class="colors">
          ${CUSTOM_COLOR_KEYS.map((key, i) => html`
            <label>
              <input type="color"
                .value=${toHex(this.colorInUse(i))}
                @input=${(e: Event) => this._setColor(key, (e.target as HTMLInputElement).value)}>
              <span class="label-text">${l10n.localize(`${KEY}.color`).replace('{n}', String(i + 1))}</span>
            </label>
          `)}
        </div>
      </fizz-dialog>
    `;
  }

  // Set the color, and choose the Custom palette so the chart shows it
  protected _setColor(key: CustomColorKey, hex: string) {
    this._paraState.updateConfig(draft => {
      draft.color[key] = hex;
      draft.color.colorPalette = 'custom';
    });
  }

  // Back to the defaults: every color empty, so the first palette's colors
  // show through. The palette chosen stays as it is.
  protected _resetToDefaults() {
    this._paraState.updateConfig(draft => {
      for (const key of CUSTOM_COLOR_KEYS) draft.color[key] = '';
    });
  }

  /**
   * Show the dialog
   */
  async show() {
    // Re-render so the pickers show the colors in use now
    this.requestUpdate();
    await this.updateComplete;
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-custom-palette-dialog': CustomPaletteDialog;
  }
}
