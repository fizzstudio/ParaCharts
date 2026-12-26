import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews, resetSettings } from './dialog_reset';
import { hexToOklch, oklchToHex, formatOklch, parseOklch } from '../../common/color_space';

import * as ui from '../../ui';

import warningIcon from '../../assets/warning-icon.svg?raw';
// The palettes to choose from, as the Colors tab lists them
import { paletteChoices } from '../palette_cards';

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { type ParaState } from '../../state';

const THEME_VIEW = 'controlPanel.tabs.color.colorPrefs.dialog';

const CONTRAST_LABELS: Record<string, string> = {
  system: 'System',
  lower:  'Lower',
  normal: 'Normal',
  higher: 'Higher',
};

type ContrastMode = 'system' | 'lower' | 'normal' | 'higher' | 'custom';

@customElement('para-color-prefs-dialog')
export class ColorPrefsDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    fieldset {
      border: none;
      padding: 0;
      margin: 0;
    }
    legend {
      padding: 0;
      margin-bottom: 0.5rem;
    }
    .contrast-top {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: center;
      margin-bottom: 0.5rem;
    }
    .contrast-custom {
      display: flex;
      gap: 0.5rem;
      align-items: center;
    }
    .contrast-custom input[type="range"] {
      flex: 1;
    }
    .contrast-custom output {
      min-width: 2.5rem;
      text-align: right;
    }
    label.contrast-radio {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      cursor: pointer;
    }
    /* The palette pickers: each a label and its dropdown, on one line */
    .palettes {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .palettes label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .palettes legend::first-letter,
    .palettes span::first-letter {
      text-transform: capitalize;
    }
    /* ::first-letter only applies to block containers */
    .palettes span {
      display: inline-block;
    }
    label.bg-color-label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .contrast-warnings {
      margin-top: 0.5rem;
      padding: 0.4rem 0.6rem;
      background: #fff3cd;
      border: 1px solid #ffc107;
      border-radius: 0.25rem;
      font-size: 0.875em;
    }
    .contrast-warnings .warning-icon {
      display: inline-block;
      width: 1em;
      height: 1em;
      vertical-align: -0.15em;
      margin-right: 0.25em;
      color: orangered;
    }
    .contrast-warnings ul {
      margin: 0.25rem 0 0;
      padding-left: 1.2rem;
    }
    .color-swatch {
      display: inline-block;
      width: 0.9em;
      height: 0.9em;
      border-radius: 2px;
      border: 1px solid rgba(0,0,0,0.3);
      vertical-align: middle;
      margin-right: 0.25rem;
      flex-shrink: 0;
    }
    .series-label {
      display: inline-flex;
      align-items: center;
      gap: 0;
      vertical-align: -0.09em;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    paraState.settingControls.insert('color.themeMode');
  }

  render() {
    const { contrastMode, contrastLevel } = this._paraState.config.color;
    const l10n = this._globalState.l10n;
    const text = (key: string) => l10n.localize(`cpanel.tabs.colors.color_dialog.${key}`);
    return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${this._globalState.l10n.localize('cpanel.tabs.colors.color_dialog.title')}
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this._okText }]}
      >
        ${this._paraState.settingControls.getContent(THEME_VIEW)}

        ${this._renderPalettes()}

        <fieldset>
          <legend>${text('contrast')}</legend>
          <div class="contrast-top">
            ${(['system', 'lower', 'normal', 'higher'] as const).map(key => html`
              <label class="contrast-radio">
                <input type="radio" name="color-contrast-mode"
                  .checked=${contrastMode === key}
                  @change=${() => this._setContrastMode(key)}>
                ${l10n.localizeChoice(CONTRAST_LABELS[key])}
              </label>
            `)}
          </div>
          <div class="contrast-custom">
            <label class="contrast-radio">
              <input type="radio" name="color-contrast-mode"
                .checked=${contrastMode === 'custom'}
                @change=${() => this._setContrastMode('custom')}>
              ${l10n.localizeChoice('Custom')}
            </label>
            <input type="range" min="0" max="1" step="0.1"
              .value=${String(contrastLevel)}
              ?disabled=${contrastMode !== 'custom'}
              @input=${(e: Event) => this._setContrastLevel(+(e.target as HTMLInputElement).value)}>
            <output>${Math.round(contrastLevel * 100)}%</output>
          </div>
        </fieldset>

        <label class="bg-color-label">
          ${text('background')}
          <input type="color"
            .value=${this._bgHex()}
            @input=${(e: Event) => this._setBackgroundColor((e.target as HTMLInputElement).value)}>
        </label>

        ${this._renderContrastWarnings()}
      </fizz-dialog>
    `;
  }

  private _renderContrastWarnings() {
    const warnings = this._paraState.colorContrastWarnings;
    if (!warnings.length) return null;

    const l10n = this._globalState.l10n;
    const text = (key: string) => l10n.localize(`cpanel.tabs.colors.color_dialog.${key}`);
    const seen = new Set<string>();
    const unique = warnings.filter(w => {
      const key = `${w.role}:${w.fg}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    return html`
      <div class="contrast-warnings" role="alert">
        <span class="warning-icon">${unsafeSVG(warningIcon)}</span> ${text('low_contrast')}
        <ul>
          ${unique.map(w => html`
            <li>
              ${w.role === 'series' ? html`
                <span class="series-label">
                  <span class="color-swatch" style="background-color:${w.fg}"></span>${w.usedBy?.join(', ')}${w.colorName ? html` (${l10n.localizeColorName(w.colorName)})` : ''}
                </span>
              ` : text(`role_${w.role}`) ?? w.role}:
              ${l10n.message('cpanel.tabs.colors.color_dialog.wcag_ratio', { ratio: w.result.wcag.ratio.toFixed(1) })}
              ${w.result.wcag.AA ? '' : html`<em>${text('below_aa')}</em>`}
            </li>
          `)}
        </ul>
      </div>
    `;
  }

  // PALETTES: one for light mode (color.colorPalette, the same one the
  // Colors tab's cards choose) and one for dark mode (color.darkPalette),
  // whose first choice, "same as light" (''), keeps the one palette for
  // both themes. The chart draws with the one for the theme showing
  // (palette_choice.ts). Plain <select>s built here, since their choices
  // come from the chart's palettes (paletteChoices(), as on the Colors tab)
  // and the dark one adds "same as light"; the dark palette still has its
  // metadata control, so it's saved as a preference.
  private _renderPalettes() {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.colors.color_dialog.${k}`);
    const color = this._paraState.config.color;
    const { labels, keys } = paletteChoices(this._paraState.colors.palettes, color, {
      brand: l10n.localize('cpanel.tabs.colors.brand_palette'),
      newPalette: l10n.localize('cpanel.tabs.colors.custom_palette'),
      edit: l10n.localize('cpanel.tabs.colors.custom_palette_dialog.edit'),
      choice: name => l10n.localizeChoice(name),
    });
    const options = (chosen: string) => keys.map((k, i) => html`
      <option value=${k} ?selected=${k === chosen}>${labels[i]}</option>`);
    return html`
      <!-- Highlighted while opened from the Chart Style dialog, where the
           style sets a palette (dialogLayoutStyles) -->
      <fieldset class="palettes"
        aria-description=${this._paraState.styleSetDescription('color.colorPalette') ?? nothing}>
        <legend>${key('palettes')}</legend>
        <label>
          <span>${key('light_palette')}</span>
          <select @change=${(e: Event) => this._setPalette('colorPalette', (e.target as HTMLSelectElement).value)}>
            ${options(color.colorPalette)}
          </select>
        </label>
        <label>
          <span>${key('dark_palette')}</span>
          <select @change=${(e: Event) => this._setPalette('darkPalette', (e.target as HTMLSelectElement).value)}>
            <option value="" ?selected=${!color.darkPalette}>${key('same_as_light')}</option>
            ${options(color.darkPalette)}
          </select>
        </label>
      </fieldset>
    `;
  }

  // A palette chosen: saved as the reader's preference, like any control's
  private _setPalette(name: 'colorPalette' | 'darkPalette', value: string) {
    this._paraState.updateConfig(draft => { draft.color[name] = value; });
  }

  private _bgHex(): string {
    const oklch = parseOklch(this._paraState.config.color.backgroundColor);
    return oklch ? oklchToHex(oklch) : '#ffffff';
  }

  private _setBackgroundColor(hex: string) {
    const oklch = formatOklch(hexToOklch(hex));
    this._paraState.updateConfig(draft => {
      if (this._paraState.config.color.isDarkModeEnabled) {
        draft.color.backgroundColorDark = oklch;
      } else {
        draft.color.backgroundColorLight = oklch;
      }
    });
  }

  private _setContrastMode(mode: ContrastMode) {
    this._paraState.updateConfig(draft => { draft.color.contrastMode = mode; });
  }

  private _setContrastLevel(level: number) {
    this._paraState.updateConfig(draft => { draft.color.contrastLevel = level; });
  }

  protected _resetToDefaults() {
    // The theme control, then the settings of the hand-built palette,
    // contrast and background controls
    resetViews(this._paraState, [THEME_VIEW]);
    resetSettings(this._paraState, ['color.colorPalette', 'color.darkPalette',
      'color.contrastMode', 'color.contrastLevel',
      'color.backgroundColorLight', 'color.backgroundColorDark']);
    this.requestUpdate();
  }

  async show() {
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-color-prefs-dialog': ColorPrefsDialog;
  }
}
