// CUSTOM PALETTE: makes or edits a palette of the user's own, saved with
// their preferences (UserPreferenceManager). Opened two ways from the Colors
// tab's palette cards:
// - The Custom card: a new palette, starting from the palette in use. OK
//   adds its card just before the Custom card and chooses it.
// - The edit button (pen) on one of the user's own cards: that palette. OK
//   saves the changes and chooses it; Delete removes it, after asking.
// A palette has a name (its first 12 characters are shown on its card) and
// eight colors, each with a name (used where a series' color is named). The
// close button (×) drops any changes.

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

/** How many characters of a palette's name its card shows */
export const PALETTE_CARD_LABEL_LENGTH = 12;

/** What the dialog did, as its show() promise resolves */
export type CustomPaletteResult = 'saved' | 'deleted' | 'closed';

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
  protected _confirmRef = createRef<ui.ConfirmDialog>();

  /**
   * OK button text.
   */
  @property() btnText = 'OK';

  // The palette being made or edited
  @state() protected _name = '';
  @state() protected _colors: DraftColor[] = [];
  // The key of the palette being edited; undefined for a new one
  @state() protected _editing?: string;

  protected _result: CustomPaletteResult = 'closed';

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .name input {
      width: 16em;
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
    /* ::first-letter doesn't apply to flex containers like these labels,
       so the label text sits in an inline-block span */
    .label-text {
      display: inline-block;
    }
    .label-text::first-letter {
      text-transform: capitalize;
    }
  `];

  protected _text(key: string) {
    return this._globalState.l10n.localize(`${KEY}.${key}`);
  }

  render() {
    const text = (key: string) => this._text(key);
    const ok = { tag: 'ok', text: this.btnText, closeHook: async () => this._save() };
    const buttons = this._editing
      ? [{ tag: 'delete', text: text('delete'), warning: true, closeHook: async () => this._delete() }, ok]
      : [ok];
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${text(this._editing ? 'edit_title' : 'title')}
        .buttons=${buttons}
      >
        <label class="name">
          <span class="label-text">${text('name')}:</span>
          <input type="text" .value=${this._name}
            @input=${(e: Event) => this._name = (e.target as HTMLInputElement).value}>
        </label>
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
      <fizz-conf-dialog ${ref(this._confirmRef)}></fizz-conf-dialog>
    `;
  }

  protected _setColor(index: number, change: Partial<DraftColor>) {
    this._colors = this._colors.map((color, i) => i === index ? { ...color, ...change } : color);
  }

  // Save the palette and choose it. An empty name is numbered ("Custom 2").
  protected _save(): boolean {
    const prefs = this._paraState.preferences;
    if (!prefs) return true;
    const count = Object.keys(prefs.userPalettes).length + 1;
    const palette = {
      name: this._name.trim() || this._text('default_name').replace('{n}', String(count)),
      colors: this._colors.map((c, i) => ({
        name: c.name.trim() || this._text('color').replace('{n}', String(i + 1)),
        value: toHex(c.value),
      })),
    };
    let key = this._editing;
    if (key) {
      prefs.updateUserPalette(key, palette);
    } else {
      key = prefs.addUserPalette(palette);
    }
    this._paraState.updateConfig(draft => {
      draft.color.colorPalette = key!;
    });
    this._result = 'saved';
    return true;
  }

  // Ask first ("Delete the palette <name>?"); Cancel goes back to editing
  protected async _delete(): Promise<boolean> {
    const key = this._editing;
    const prefs = this._paraState.preferences;
    if (!key || !prefs) return true;
    const name = prefs.userPalettes[key]?.name ?? this._name;
    const [before, after = ''] = this._text('confirm_delete').split('{name}');
    const ok = await this._confirmRef.value!.show(
      html`${before}<strong>${name}</strong>${after}`,
      this._text('cancel'),
      this._text('delete'));
    if (!ok) return false;
    prefs.deleteUserPalette(key);
    this._result = 'deleted';
    return true;
  }

  /**
   * Show the dialog for a new palette, filled from a palette (the one in
   * use): its first eight colors and their names, with the first palette's
   * colors after them if it has fewer. Or, given one of the user's own
   * palettes' keys, for editing that palette (`from` is then that palette).
   * Resolves when the dialog closes, with what it did.
   */
  async show(from: Palette, editKey?: string): Promise<CustomPaletteResult> {
    const own = from.colors.filter(c => c.name !== 'visit');
    const first = this._paraState.colors.palettes[0].colors.filter(c => c.name !== 'visit');
    this._colors = Array.from({ length: CUSTOM_PALETTE_SIZE }, (_, i) => {
      const color = own[i] ?? first[i % first.length];
      return { name: color.name.replace(/-/g, ' '), value: color.value };
    });
    this._editing = editKey;
    this._name = editKey ? from.title : '';
    this._result = 'closed';
    await this.updateComplete;
    await this._dialogRef.value!.show();
    return this._result;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-custom-palette-dialog': CustomPaletteDialog;
  }
}
