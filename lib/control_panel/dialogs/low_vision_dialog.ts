import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetSettings } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

const CONTRAST_LABELS: Record<string, string> = {
  system: 'System',
  lower:  'Lower',
  normal: 'Normal',
  higher: 'Higher',
};

type ContrastMode = 'system' | 'lower' | 'normal' | 'higher' | 'custom';
type ThemeMode = 'auto' | 'light' | 'dark';

@customElement('para-low-vision-dialog')
export class LowVisionModeDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* No browser-default start margin, as in the checkbox setting control */
    input[type="checkbox"] {
      margin-inline-start: 0;
    }
    fieldset {
      border: none;
      padding: 0;
      margin: 0;
    }
    legend {
      padding: 0;
      font-weight: bold;
      margin-bottom: 0.5rem;
    }
    .radio-row,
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
    /* The font size slider, with its value in the legend above it */
    .font-scale {
      width: 10rem;
    }
    label.radio-label {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      cursor: pointer;
    }
    label.check-label {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      cursor: pointer;
    }
    /* The two focus ring pickers side by side */
    .color-row {
      display: flex;
      gap: 1rem;
    }
    /* Each picker beside its one-word label, the whole label clickable */
    label.color-label {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      cursor: pointer;
    }
    /* Two top-aligned columns, colors (theme, contrast, palette) and then
       focus ring, size and layout, with a faint border between them, as on
       the Control Panel tabs. */
    .columns {
      display: flex;
      align-items: flex-start;
      gap: 1.5rem;
    }
    .columns > section {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .columns > section + section {
      border-inline-start: 1px solid color-mix(in srgb, currentColor 12%, transparent);
      padding-inline-start: 1.5rem;
      align-self: stretch;
    }
  `];

  render() {
    const cc  = this._paraState.config.color;
    const uic = this._paraState.config.ui;

    const themeDefault    = cc.lowVisionThemeDefault    as ThemeMode;
    const contrastDefault = cc.lowVisionContrastDefault as ContrastMode;
    const contrastLevel   = cc.lowVisionContrastLevel   as number;
    const colorPalette    = cc.lowVisionColorPalette    as boolean;
    const fontScale       = uic.lowVisionFontScale      as number;
    const vertGridlines   = uic.lowVisionIsVertGridlines   as boolean;
    const disableAnim     = uic.lowVisionDisableAnimations as boolean;
    const fullscreen      = uic.lowVisionIsFullscreen      as boolean;
    const haloColor       = uic.lowVisionFocusRingHaloColor;
    const innerColor      = uic.lowVisionFocusRingInnerColor;

    const l10n = this._globalState.l10n;
    const text = (key: string) => l10n.localize(`cpanel.tabs.colors.low_vision_dialog.${key}`);
    return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${this._globalState.l10n.localize('cpanel.tabs.colors.low_vision_dialog.title')}
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this._okText }]}
      >
        <!-- Two columns: theme, contrast and color palette; then focus
             ring, font size, and layout and behavior -->
        <div class="columns">
        <section>
        <fieldset>
          <legend>${text('theme')}</legend>
          <div class="radio-row">
            ${(['auto', 'light', 'dark'] as const).map(key => html`
              <label class="radio-label">
                <input type="radio" name="lv-theme"
                  .checked=${themeDefault === key}
                  @change=${() => this._setThemeDefault(key)}>
                ${l10n.localizeChoice(key.charAt(0).toUpperCase() + key.slice(1))}
              </label>
            `)}
          </div>
        </fieldset>

        <fieldset>
          <legend>${text('contrast')}</legend>
          <div class="contrast-top">
            ${(['system', 'lower', 'normal', 'higher'] as const).map(key => html`
              <label class="radio-label">
                <input type="radio" name="lv-contrast"
                  .checked=${contrastDefault === key}
                  @change=${() => this._setContrastDefault(key)}>
                ${l10n.localizeChoice(CONTRAST_LABELS[key])}
              </label>
            `)}
          </div>
          <div class="contrast-custom">
            <label class="radio-label">
              <input type="radio" name="lv-contrast"
                .checked=${contrastDefault === 'custom'}
                @change=${() => this._setContrastDefault('custom')}>
              ${l10n.localizeChoice('Custom')}
            </label>
            <input type="range" min="0" max="1" step="0.1"
              .value=${String(contrastLevel)}
              ?disabled=${contrastDefault !== 'custom'}
              @input=${(e: Event) => this._setContrastLevel(+(e.target as HTMLInputElement).value)}>
            <output>${Math.round(contrastLevel * 100)}%</output>
          </div>
        </fieldset>

        <fieldset>
          <legend>${text('palette')}</legend>
          <label class="check-label">
            <input type="checkbox"
              .checked=${colorPalette}
              @change=${(e: Event) => this._setColorPalette((e.target as HTMLInputElement).checked)}>
            ${text('use_palette')}
          </label>
        </fieldset>
        </section>

        <section>
        <!-- The focus ring's halo and inner line colors in low-vision mode
             (ui.lowVisionFocusRingHaloColor, ui.lowVisionFocusRingInnerColor).
             A focus ring the page turns on outside the mode
             (ui.isFocusRingEnabled) has its own colors (ui.focusRingHaloColor,
             ui.focusRingInnerColor; FocusRing).
             -->
        <fieldset>
          <legend>${text('focus_ring')}</legend>
          <div class="color-row">
            <label class="color-label">
              <input type="color"
                .value=${haloColor}
                @input=${(e: Event) => this._setFocusRingColor('lowVisionFocusRingHaloColor', (e.target as HTMLInputElement).value)}>
              ${text('halo')}
            </label>
            <label class="color-label">
              <input type="color"
                .value=${innerColor}
                @input=${(e: Event) => this._setFocusRingColor('lowVisionFocusRingInnerColor', (e.target as HTMLInputElement).value)}>
              ${text('line')}
            </label>
          </div>
        </fieldset>

        <!-- A multiplier of the chart's text size base (ui.lowVisionFontScale),
             its value in the legend, beside the name -->
        <fieldset>
          <legend>${text('font_size')}: <output for="lv-font-scale">${fontScale}×</output></legend>
          <input id="lv-font-scale" class="font-scale" type="range" min="1" max="2.5" step="0.1"
            aria-label=${text('font_size')}
            .value=${String(fontScale)}
            @input=${(e: Event) => this._setFontScale(+(e.target as HTMLInputElement).value)}>
        </fieldset>

        <fieldset>
          <legend>${text('layout')}</legend>
          <label class="check-label">
            <input type="checkbox"
              .checked=${vertGridlines}
              @change=${(e: Event) => this._setVertGridlines((e.target as HTMLInputElement).checked)}>
            ${text('vert_gridlines')}
          </label>
          <label class="check-label">
            <input type="checkbox"
              .checked=${disableAnim}
              @change=${(e: Event) => this._setDisableAnimations((e.target as HTMLInputElement).checked)}>
            ${text('disable_animations')}
          </label>
          <label class="check-label">
            <input type="checkbox"
              .checked=${fullscreen}
              @change=${(e: Event) => this._setFullscreen((e.target as HTMLInputElement).checked)}>
            ${text('enter_fullscreen')}
          </label>
        </fieldset>
        </section>
        </div>
      </fizz-dialog>
    `;
  }

  private _setThemeDefault(mode: ThemeMode) {
    this._paraState.updateConfig(draft => { draft.color.lowVisionThemeDefault = mode; });
  }

  private _setContrastDefault(mode: ContrastMode) {
    this._paraState.updateConfig(draft => { draft.color.lowVisionContrastDefault = mode; });
  }

  private _setContrastLevel(level: number) {
    this._paraState.updateConfig(draft => { draft.color.lowVisionContrastLevel = level; });
  }

  private _setColorPalette(enabled: boolean) {
    this._paraState.updateConfig(draft => { draft.color.lowVisionColorPalette = enabled; });
  }

  private _setFontScale(scale: number) {
    this._paraState.updateConfig(draft => { draft.ui.lowVisionFontScale = scale; });
  }

  // The focus ring pickers set the setting directly. FocusRing reads both
  // colors each time it's built, and UserPreferenceManager saves them while
  // they differ from the defaults.
  private _setFocusRingColor(key: 'lowVisionFocusRingHaloColor' | 'lowVisionFocusRingInnerColor', color: string) {
    this._paraState.updateConfig(draft => { draft.ui[key] = color; });
  }

  private _setVertGridlines(enabled: boolean) {
    this._paraState.updateConfig(draft => { draft.ui.lowVisionIsVertGridlines = enabled; });
  }

  private _setDisableAnimations(enabled: boolean) {
    this._paraState.updateConfig(draft => { draft.ui.lowVisionDisableAnimations = enabled; });
  }

  private _setFullscreen(enabled: boolean) {
    this._paraState.updateConfig(draft => { draft.ui.lowVisionIsFullscreen = enabled; });
  }

  protected _resetToDefaults() {
    // This dialog's controls are hand-built, so its settings are named here
    resetSettings(this._paraState, [
      'color.lowVisionThemeDefault', 'color.lowVisionContrastDefault',
      'color.lowVisionContrastLevel', 'color.lowVisionColorPalette',
      'ui.lowVisionFontScale', 'ui.lowVisionIsVertGridlines',
      'ui.lowVisionDisableAnimations', 'ui.lowVisionIsFullscreen',
      'ui.lowVisionFocusRingHaloColor', 'ui.lowVisionFocusRingInnerColor',
    ]);
    this.requestUpdate();
  }

  async show() {
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-low-vision-dialog': LowVisionModeDialog;
  }
}
