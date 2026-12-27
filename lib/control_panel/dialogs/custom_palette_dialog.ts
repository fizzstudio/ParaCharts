// CUSTOM PALETTE: makes or edits a palette of the user's own, saved with
// their preferences (UserPreferenceManager). Opened two ways from the Colors
// tab's palette cards:
// - The Custom card: a new palette, starting from the palette in use. OK
//   adds its card just before the Custom card and chooses it.
// - The edit button (pen) on one of the user's own cards: that palette. OK
//   saves the changes and chooses it; Delete removes it, after asking.
// A palette has a name (its first 12 characters are shown on its card) and
// 14 colors, each with a name (used where a series' color is named). Colors
// that are hard to see against the chart's background are highlighted, and
// listed below them.
// The close button (×) drops any changes.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles } from '../../ui';
import { type Palette } from '../../common/colors';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
// Which setting choosing the new palette changes (dark mode's own palette)
import { palettePathForTheme } from '../../common/palette_choice';
// The box of colors that are hard to see, as in Color Preference Options
import { contrastWarningStyles, renderContrastWarnings } from '../contrast_warnings';
import { cssColorToHex, type ContrastWarning } from '../../common/contrast';

const KEY = 'cpanel.tabs.colors.custom_palette_dialog';

/** How many colors a palette made here has */
export const CUSTOM_PALETTE_SIZE = 14;

/** What the dialog did, as its show() promise resolves */
export type CustomPaletteResult = 'saved' | 'deleted' | 'closed';

/** Any CSS color as #rrggbb, for <input type="color">; black if it can't be */
function toHex(color: string): string {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx || !color) return '#000000';
  ctx.fillStyle = '#000000';
  ctx.fillStyle = color;
  // fillStyle normalizes opaque colors to #rrggbb, translucent ones to rgba()
  // (and oklch() stays as it is, in some browsers)
  return ctx.fillStyle.startsWith('#') ? ctx.fillStyle : cssColorToHex(color) ?? '#000000';
}

// One color as the dialog edits it; saved as given (see _save()). Its value is
// #rrggbb from the start, so that the picker, the contrast check, and what's
// saved can't differ.
interface DraftColor {
  name: string;
  value: string;
}

/**
 * The Custom Palette dialog. It edits a draft (name and colors) held in
 * its own state; nothing is saved until OK. Saving and deleting go through
 * UserPreferenceManager, which stores the palette and gives it to the
 * chart's Colors. show() resolves with what happened, so the Colors tab
 * can move focus after a delete.
 * @public
 */
@customElement('para-custom-palette-dialog')
export class CustomPaletteDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();
  protected _confirmRef = createRef<ui.ConfirmDialog>();

  /**
   * OK button text.
   */
  // The palette being made or edited
  @state() protected _name = '';
  @state() protected _colors: DraftColor[] = [];
  // The key of the palette being edited; undefined for a new one
  @state() protected _editing?: string;

  // Set by _save() or _delete() before the dialog closes; show() returns it.
  // Not @state: it never affects rendering.
  protected _result: CustomPaletteResult = 'closed';

  static styles = [dialogLayoutStyles, contrastWarningStyles, css`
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
    /* Two columns of seven, in palette order down each column */
    .colors {
      display: grid;
      grid-template-rows: repeat(7, auto);
      grid-auto-flow: column;
      /* Room between rows for the highlight, which reaches past an entry */
      gap: 0.8rem 2rem;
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

  // One of this dialog's strings
  protected _text(key: string) {
    return this._globalState.l10n.localize(`${KEY}.${key}`);
  }

  render() {
    const text = (key: string) => this._text(key);
    // The work happens in closeHook, which Dialog runs before closing; a
    // false return keeps the dialog open (Delete's Cancel). Delete is shown
    // only when editing, in the warning color.
    const ok = { tag: 'ok', text: this._okText, closeHook: async () => this._save() };
    const buttons = this._editing
      ? [{ tag: 'delete', text: text('delete'), warning: true, closeHook: async () => this._delete() }, ok]
      : [ok];
    const warnings = this._contrastWarnings();
    const failing = new Set(warnings.map(w => w.fg));
    const hardToSee = this._globalState.l10n.localize('cpanel.tabs.colors.highlight_dialog.contrast_low');
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${text(this._editing ? 'edit_title' : 'title')}
        .buttons=${buttons}
      >
        <label class="name">
          <span class="label-text">${text('name')}:</span>
          <input type="text" .value=${this._name}
            @input=${(e: Event) => this._name = (e.target as HTMLInputElement).value}>
        </label>
        <!-- Each color: a picker and a name, labeled by number ("color 3"),
             since a visible label for each would crowd the grid. One that's
             hard to see is described as that, which also highlights it
             (dialogLayoutStyles). -->
        <div class="colors">
          ${this._colors.map((color, i) => {
            const colorLabel = text('color').replace('{n}', String(i + 1));
            return html`
              <div class="color" role="group" aria-label=${colorLabel}
                aria-description=${failing.has(color.value) ? hardToSee : nothing}>
                <input type="color" aria-label=${colorLabel}
                  .value=${color.value}
                  @input=${(e: Event) => this._setColor(i, { value: (e.target as HTMLInputElement).value })}>
                <input type="text" aria-label=${text('color_name').replace('{n}', String(i + 1))}
                  .value=${color.name}
                  @input=${(e: Event) => this._setColor(i, { name: (e.target as HTMLInputElement).value })}>
              </div>
            `;
          })}
        </div>
        ${renderContrastWarnings(warnings, this._globalState.l10n)}
      </fizz-dialog>
      <!-- Asks before a palette is deleted -->
      <fizz-conf-dialog
        ${ref(this._confirmRef)}
        .heading=${this._globalState.l10n.localize('cpanel.dialogs.confirm')}
        .closeLabel=${this._closeText}
      ></fizz-conf-dialog>
    `;
  }

  // The colors that are hard to see against the chart's background now, by
  // the names they'd be saved with. Checked on each render, so it follows
  // the colors as they're chosen.
  protected _contrastWarnings(): ContrastWarning[] {
    const uses = this._colors.map((c, i) => ({ color: c.value, label: this._colorName(i) }));
    return this._paraState.preferences?.checkDataColors(uses) ?? [];
  }

  // A color's name; an unnamed color is named by number ("color 3")
  protected _colorName(index: number): string {
    return this._colors[index].name.trim() || this._text('color').replace('{n}', String(index + 1));
  }

  // Change one color's name or value. A new array, so Lit sees the change
  // to the @state property and re-renders.
  protected _setColor(index: number, change: Partial<DraftColor>) {
    this._colors = this._colors.map((color, i) => i === index ? { ...color, ...change } : color);
  }

  // Save the palette and choose it. An empty name gets _defaultName().
  // Returns true, so the dialog closes.
  protected _save(): boolean {
    const prefs = this._paraState.preferences;
    // No preference manager (nowhere to save): just close
    if (!prefs) return true;
    const palette = {
      name: this._name.trim() || this._defaultName(),
      colors: this._colors.map((c, i) => ({
        name: this._colorName(i),
        value: c.value,
      })),
    };
    let key = this._editing;
    if (key) {
      prefs.updateUserPalette(key, palette);
    } else {
      key = prefs.addUserPalette(palette);
    }
    // Choose it, for the theme showing (palettePathForTheme(): the dark
    // palette in dark mode when one is chosen, else the palette). When
    // editing the palette already in use, the value doesn't change;
    // updateUserPalette() has redrawn the chart already.
    const path = palettePathForTheme(this._paraState.config.color);
    this._paraState.updateConfig(draft => {
      if (path === 'color.darkPalette') draft.color.darkPalette = key!;
      else draft.color.colorPalette = key!;
    });
    this._result = 'saved';
    return true;
  }

  // The name for a palette left unnamed. An edit keeps the name it had; a
  // new palette gets the first numbered name no palette has ("Custom 1",
  // "Custom 2", …), so names don't repeat after a delete.
  protected _defaultName(): string {
    const palettes = this._paraState.preferences?.userPalettes ?? {};
    const current = this._editing ? palettes[this._editing]?.name : undefined;
    if (current) return current;
    const used = new Set(Object.values(palettes).map(p => p.name));
    const numbered = (n: number) => this._text('default_name').replace('{n}', String(n));
    let n = 1;
    while (used.has(numbered(n))) n++;
    return numbered(n);
  }

  // Ask first ("Delete the palette <name>?"); Cancel goes back to editing
  protected async _delete(): Promise<boolean> {
    const key = this._editing;
    const prefs = this._paraState.preferences;
    if (!key || !prefs) return true;
    // The saved name, not the draft's, since that's the palette being
    // deleted
    const name = prefs.userPalettes[key]?.name ?? this._name;
    // Split around the placeholder so the name can be bold
    const [before, after = ''] = this._text('confirm_delete').split('{name}');
    const ok = await this._confirmRef.value!.show(
      html`${before}<strong>${name}</strong>${after}`,
      this._text('cancel'),
      this._text('delete'));
    // false keeps this dialog open, with the draft as it was
    if (!ok) return false;
    // Also switches the chart to the default palette if this one is in use
    prefs.deleteUserPalette(key);
    this._result = 'deleted';
    return true;
  }

  /**
   * Show the dialog for a new palette, filled from a palette (the one in
   * use): its first 14 colors and their names, with the first palette's
   * colors after them if it has fewer. Or, given one of the user's own
   * palettes' keys, for editing that palette (`from` is then that palette).
   * Resolves when the dialog closes, with what it did.
   */
  async show(from: Palette, editKey?: string): Promise<CustomPaletteResult> {
    // Every palette ends with a 'visit' color (for visited data points);
    // it isn't one of the palette's own colors, so it's left out
    const own = from.colors.filter(c => c.name !== 'visit');
    const first = this._paraState.colors.palettes[0].colors.filter(c => c.name !== 'visit');
    this._colors = Array.from({ length: CUSTOM_PALETTE_SIZE }, (_, i) => {
      // Past the palette's own colors, cycle through the first palette's
      const color = own[i] ?? first[i % first.length];
      // Built-in names are hyphenated ('light-blue'); shown as words
      // in the controls language, except in a palette the user already named
      const name = editKey && own[i] ? color.name : this._globalState.l10n.localizeColorName(color.name);
      return { name: name.replace(/-/g, ' '), value: toHex(color.value) };
    });
    this._editing = editKey;
    // A new palette starts unnamed, so it gets a numbered name unless the
    // user types one
    this._name = editKey ? from.title : '';
    // Stays 'closed' unless OK or Delete changes it (× and Escape don't)
    this._result = 'closed';
    // Render the draft before the dialog opens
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
