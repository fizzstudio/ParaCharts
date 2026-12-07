// CUSTOM PALETTE: opened by the Custom card among the Colors tab's palette
// cards. Makes a new palette of the user's own, starting from the palette in
// use: a name, a nickname (shown on its card), and eight colors, each with a
// name (used where a series' color is named). OK saves it with the user's
// preferences (UserPreferenceManager.addUserPalette), adds its card just
// before the Custom card, and chooses it. The close button (×) drops it.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles } from '../../ui';
import { type Palette } from '../../common/colors';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

const KEY = 'cpanel.tabs.colors.custom_palette_dialog';

/** How many colors a palette made here has */
export const CUSTOM_PALETTE_SIZE = 8;

/** Any CSS color as #rrggbb, for <input type="color">; black if it can't be */
function toHex(color: string): string {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx || !color) return '#000000';
  ctx.fillStyle = '#000000';
  ctx.fillStyle = color;
  // fillStyle normalizes opaque colors to #rrggbb, translucent ones to rgba()
  return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : '#000000';
}

interface DraftColor {
  name: string;
  value: string;
}

/**
 * @public
 */
@customElement('para-custom-palette-dialog')
export class CustomPaletteDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * OK button text.
   */
  @property() btnText = 'OK';

  // The palette being made
  @state() protected _name = '';
  @state() protected _nickname = '';
  @state() protected _colors: DraftColor[] = [];

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* Name and nickname side by side, wrapping when narrow */
    .names {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem 2rem;
    }
    label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    /* Two columns of four, in palette order down each column */
    .colors {
      display: grid;
      grid-template-rows: repeat(4, auto);
      grid-auto-flow: column;
      gap: 0.6rem 2rem;
    }
    .color {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .color input[type="text"] {
      width: 8em;
    }
    .names input {
      width: 12em;
    }
    .names input.nickname {
      width: 7em;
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

  render() {
    const l10n = this._globalState.l10n;
    const text = (key: string) => l10n.localize(`${KEY}.${key}`);
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${text('title')}
        .buttons=${[{ tag: 'ok', text: this.btnText, closeHook: async () => this._create() }]}
      >
        <div class="names">
          <label>
            <span class="label-text">${text('name')}:</span>
            <input type="text" .value=${this._name}
              @input=${(e: Event) => this._name = (e.target as HTMLInputElement).value}>
          </label>
          <label>
            <span class="label-text">${text('nickname')}:</span>
            <!-- Short enough to fit on the palette's card -->
            <input type="text" class="nickname" maxlength="12" .value=${this._nickname}
              @input=${(e: Event) => this._nickname = (e.target as HTMLInputElement).value}>
          </label>
        </div>
        <div class="colors">
          ${this._colors.map((color, i) => {
            const colorLabel = text('color').replace('{n}', String(i + 1));
            return html`
              <div class="color">
                <input type="color" aria-label=${colorLabel}
                  .value=${toHex(color.value)}
                  @input=${(e: Event) => this._setColor(i, { value: (e.target as HTMLInputElement).value })}>
                <input type="text" aria-label=${text('color_name').replace('{n}', String(i + 1))}
                  .value=${color.name}
                  @input=${(e: Event) => this._setColor(i, { name: (e.target as HTMLInputElement).value })}>
              </div>
            `;
          })}
        </div>
      </fizz-dialog>
    `;
  }

  protected _setColor(index: number, change: Partial<DraftColor>) {
    this._colors = this._colors.map((color, i) => i === index ? { ...color, ...change } : color);
  }

  // Save the palette and choose it. An empty name or nickname is filled
  // from the other, or numbered ("Custom 2").
  protected _create(): boolean {
    const prefs = this._paraState.preferences;
    if (!prefs) return true;
    const count = Object.keys(prefs.userPalettes).length + 1;
    const fallback = this._globalState.l10n.localize(`${KEY}.default_name`).replace('{n}', String(count));
    const name = this._name.trim() || this._nickname.trim() || fallback;
    const nickname = this._nickname.trim() || name;
    const key = prefs.addUserPalette({
      name,
      nickname,
      colors: this._colors.map((c, i) => ({
        name: c.name.trim() || this._globalState.l10n.localize(`${KEY}.color`).replace('{n}', String(i + 1)),
        value: toHex(c.value),
      })),
    });
    this._paraState.updateConfig(draft => {
      draft.color.colorPalette = key;
    });
    return true;
  }

  /**
   * Show the dialog, filled from a palette (the one in use): its first
   * eight colors and their names, with the first palette's colors after
   * them if it has fewer.
   */
  async show(from: Palette) {
    const own = from.colors.filter(c => c.name !== 'visit');
    const first = this._paraState.colors.palettes[0].colors.filter(c => c.name !== 'visit');
    this._colors = Array.from({ length: CUSTOM_PALETTE_SIZE }, (_, i) => {
      const color = own[i] ?? first[i % first.length];
      return { name: color.name.replace(/-/g, ' '), value: color.value };
    });
    this._name = '';
    this._nickname = '';
    await this.updateComplete;
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-custom-palette-dialog': CustomPaletteDialog;
  }
}
