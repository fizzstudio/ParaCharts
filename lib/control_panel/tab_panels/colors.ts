import { ControlPanelTabPanel } from './tab_panel';
import { ColorPrefsDialog, LowVisionModeDialog, CustomPaletteDialog } from '../dialogs';
// Highlight Options, opened by the Highlights button under Low vision mode
import { HighlightDialog } from '../dialogs';
import { paletteCards, hasBrandPalette, brandName, type PaletteCardText } from '../palette_cards';
import { settingWithGear, gearStyles } from '../../ui';
import '../dialogs';
import { type CardDescriptor, type CardSelector } from '../../components/settings/card_selector';

import {
  html, css, nothing
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { StateController } from '@lit-app/state';
import { createRef, ref } from 'lit/directives/ref.js';

import colorVisionIconNormal from '../../assets/color-vision-normal-icon.svg';
import colorVisionIconDeutan from '../../assets/color-vision-deutan-icon.svg';
import colorVisionIconProtan from '../../assets/color-vision-protan-icon.svg';
import colorVisionIconTritan from '../../assets/color-vision-tritan-icon.svg';
import colorVisionIconGray from '../../assets/color-vision-grayscale-icon.svg';

@customElement('para-colors-panel')
export class ColorsPanel extends ControlPanelTabPanel {
  protected _state!: StateController;
  protected _colorPrefsDialogRef = createRef<ColorPrefsDialog>();
  protected _lowVisionDialogRef = createRef<LowVisionModeDialog>();
  // Highlight Options, opened by the Highlights button
  protected _highlightDialogRef = createRef<HighlightDialog>();
  protected _customPaletteDialogRef = createRef<CustomPaletteDialog>();
  // The palette cards, so focus can go back to them after a palette is
  // deleted (_onPaletteEdit)
  protected _paletteCardsRef = createRef<CardSelector>();

  static styles = [
    ...ControlPanelTabPanel.styles,
    gearStyles,
    css`
      #setting-colorcontrastlevel {
        --width: 6rem;
      }

      para-card-selector {
        margin-top: 0.6rem;
      }

      /* Button text from the strings starts lowercase ("highlights"), as on
         the Chart and Controls tabs */
      button::first-letter {
        text-transform: capitalize;
      }

      .control-column {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        align-items: flex-start;
      }

      .section {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        align-items: flex-start;
      }

      .section + .section {
        margin-top: 0.5rem;
      }

    `
  ];

  connectedCallback() {
    super.connectedCallback();
    const nonCvdPalettes = this._paraState.colors.palettes.filter(palette => !palette.cvd);
    // The author's palette ('custom') is offered only when the author has
    // set its colors, under its name (see palette_cards.ts)
    const color = this._paraState.config.color;
    const brand = hasBrandPalette(color) ? [brandName(color, this._paletteCardText())] : [];
    const colorPaletteLabels = [...nonCvdPalettes.map(p => p.title), ...brand];
    const colorPaletteKeys = [...nonCvdPalettes.map(p => p.key), ...(brand.length ? ['custom'] : [])];

    this._paraState.settingControls.insert('color.themeMode');
    //this._paraState.settingControls.insert('color.isDarkModeEnabled');
    //this._paraState.settingControls.insert('color.contrastLevel');
    this._paraState.settingControls.insert('ui.isLowVisionModeEnabled');
    this._paraState.settingControls.insert('color.colorVisionMode', {
      buttons: {
        normal: {
          label: 'Normal',
          title: 'Trichromat color vision',
          icon: colorVisionIconNormal
        },
        deutan: {
          label: 'Deutan',
          title: 'Green-red color blindness',
          icon: colorVisionIconDeutan
        },
        protan: {
          label: 'Protan',
          title: 'Red-green color blindness',
          icon: colorVisionIconProtan
        },
        tritan: {
          label: 'Tritan',
          title: 'Blue-yellow color blindness',
          icon: colorVisionIconTritan
        },
        grayscale: {
          label: 'Gray',
          title: 'Grayscale printing or achromotopsia',
          icon: colorVisionIconGray
        }
      }
    });
    this._paraState.settingControls.insert('color.colorPalette', {options: colorPaletteLabels, values: colorPaletteKeys});
    this._state = new StateController(this, this._paraState.settingControls);
  }

  // The palette cards, built by paletteCards() (palette_cards.ts). That
  // logic (which cards, in what order, labels and swatches) lives outside
  // this Lit component so it can be unit-tested on plain data, without
  // rendering the panel (src/tests/unit/control_panel/palette_cards.test.ts).
  // This panel supplies the data: the chart's palettes, its color settings,
  // and the strings in the controls language.
  private get _palettesAsButtons(): { [key: string]: CardDescriptor } {
    return paletteCards(this._paraState.colors.palettes, this._paraState.config.color,
      this._paletteCardText());
  }

  // The cards' strings, read on each render so a language change shows
  private _paletteCardText(): PaletteCardText {
    const l10n = this._globalState.l10n;
    return {
      brand: l10n.localize('cpanel.tabs.colors.brand_palette'),
      newPalette: l10n.localize('cpanel.tabs.colors.custom_palette'),
      edit: l10n.localize('cpanel.tabs.colors.custom_palette_dialog.edit'),
    };
  }

  private _onPaletteSelect(e: CustomEvent<string>) {
    this._paraState.updateConfig(draft => { draft.color.colorPalette = e.detail; });
  }

  // Edit one of the user's palettes. If it's deleted, its card (and edit
  // button) are gone, so focus goes to the chosen card.
  private async _onPaletteEdit(e: CustomEvent<string>) {
    const palette = this._paraState.colors.palettes.find(p => p.key === e.detail);
    if (!palette) return;
    const result = await this._customPaletteDialogRef.value?.show(palette, e.detail);
    if (result === 'deleted') {
      this.requestUpdate();
      await this.updateComplete;
      await this._paletteCardsRef.value?.updateComplete;
      this._paletteCardsRef.value?.focusSelected();
    }
  }

  showColorPrefsDialog() {
    return this._colorPrefsDialogRef.value?.show();
  }

  showLowVisionDialog() {
    return this._lowVisionDialogRef.value?.show();
  }

  render() {
    return html`
      <div class="tab-content">
        <div class="control-column">
          <div class="section">
            ${this._paraState.settingControls.getContent('controlPanel.tabs.color.colorPrefs.dialog')}
          </div>

          <div class="section">
            <button @click=${() => this._colorPrefsDialogRef.value?.show()}>
              Color preferences
            </button>
          </div>

          <!-- Low-vision mode with a gear for its settings. Color
               preferences has no on/off, so it stays a button. -->
          <div class="section">
            ${settingWithGear(
              this._paraState.settingControls.info('ui.isLowVisionModeEnabled')?.render(),
              this._globalState.l10n.localize('cpanel.gear.low_vision'),
              () => this._lowVisionDialogRef.value?.show())}
            ${this._paraState.settingControls.getContent('controlPanel.tabs.color.lowVision',
              ['ui.isLowVisionModeEnabled'])}
          </div>

          <!-- How chart highlights look (Highlight Options): a button, like
               Color preferences, since there's nothing to turn on or off -->
          <div class="section">
            <button @click=${() => this._highlightDialogRef.value?.show()}>
              ${this._globalState.l10n.localize('cpanel.tabs.colors.highlights')}
            </button>
          </div>
        </div>
        <div>
          ${this.controlPanel.config.isCVDControlVisible
            ? this._paraState.settingControls.getContent('controlPanel.tabs.color.colorVision')
            : nothing
          }
          ${this.controlPanel.config.isColorPaletteControlVisible
            ? html`
              <!-- @action is the Custom card: a new palette, starting from
                   the one in use. @edit is a user palette's pen. -->
              <para-card-selector
                ${ref(this._paletteCardsRef)}
                .buttons=${this._palettesAsButtons}
                selected=${this._paraState.config.color.colorPalette}
                ?wrap=${true}
                @select=${this._onPaletteSelect}
                @action=${() => this._customPaletteDialogRef.value?.show(this._paraState.colors.palette)}
                @edit=${this._onPaletteEdit}
              >
                <span slot="legend">Color palette</span>
              </para-card-selector>
            `
            : nothing
          }
        </div>
      </div>

      <para-color-prefs-dialog
        ${ref(this._colorPrefsDialogRef)}
        .globalState=${this._globalState}
      ></para-color-prefs-dialog>

      <para-low-vision-dialog
        ${ref(this._lowVisionDialogRef)}
        .globalState=${this._globalState}
      ></para-low-vision-dialog>

      <!-- Highlight Options (highlight_dialog.ts) -->
      <para-highlight-dialog
        ${ref(this._highlightDialogRef)}
        .globalState=${this._globalState}
      ></para-highlight-dialog>

      <para-custom-palette-dialog
        ${ref(this._customPaletteDialogRef)}
        .globalState=${this._globalState}
      ></para-custom-palette-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-colors-panel': ColorsPanel;
  }
}
