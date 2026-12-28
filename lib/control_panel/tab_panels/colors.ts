import { ControlPanelTabPanel } from './tab_panel';
import { ColorPrefsDialog, CustomPaletteDialog } from '../dialogs';
// Highlight Options, opened by the Highlights button
import { HighlightDialog } from '../dialogs';
import { paletteCards, paletteChoices, type PaletteCardText } from '../palette_cards';
// Which palette a card shows as chosen, and which setting choosing one
// changes, with dark mode's own palette
import { chosenPaletteKey, palettePathForTheme } from '../../common/palette_choice';
import { settingWithGear, gearStyles } from '../../ui';
import '../dialogs';
import { type CardDescriptor, type CardSelector } from '../../components/settings/card_selector';

import {
  html, css, nothing
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { createRef, ref } from 'lit/directives/ref.js';

import colorVisionIconNormal from '../../assets/color-vision-normal-icon.svg';
import colorVisionIconDeutan from '../../assets/color-vision-deutan-icon.svg';
import colorVisionIconProtan from '../../assets/color-vision-protan-icon.svg';
import colorVisionIconTritan from '../../assets/color-vision-tritan-icon.svg';
import colorVisionIconGray from '../../assets/color-vision-grayscale-icon.svg';

/**
 * The Style tab (it was the Colors tab, so its code and settings still say
 * "colors"): in the first column, the chart style, the color theme, and the
 * color and highlight options; then color vision and palettes. (Low vision
 * mode is on the Chart tab, with the other modes.)
 */
@customElement('para-colors-panel')
export class ColorsPanel extends ControlPanelTabPanel {
  protected _colorPrefsDialogRef = createRef<ColorPrefsDialog>();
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
      /* The same room around the columns as on the Chart tab */
      .tab-content {
        padding: 0.75em;
        gap: 0.75rem;
      }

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
        /* The color theme's radio buttons start at the left, in line with
           the rest of the column (ui/radio.ts) */
        --radiogroup-justify: flex-start;
        --radiogroup-start: 0;
        /* As tall as the palettes beside it, for .other-controls */
        align-self: stretch;
      }
      /* Everything but the chart style, together at the bottom of the
         column, so that the chart style stands out at the top */
      .other-controls {
        margin-top: auto;
        /* Room for the last button's shadow, so that it looks level with the
           bottom of the palettes */
        margin-bottom: 0.125rem;
      }

      .section {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        align-items: flex-start;
      }

      /* The chart style's label, dropdown, and gear stay on one line, however
         long the style's name is */
      para-dropdown-setting-control {
        /* Room for "Author (Sketchbook)", in the panel's font, as on the
           buttons below */
        --dropdown-max-width: 9.5rem;
        --dropdown-font-family: var(--control-panel-font-family);
        white-space: nowrap;
      }

      /* Spread out enough that the gap under the chart style, about twice
         this, isn't a hole in the column */
      .section + .section {
        margin-top: 1.2rem;
      }
      /* The chart style's row starts level with the color vision heading,
         which has 0.25rem above it */
      .control-column > .section:first-child {
        margin-top: 0.25rem;
      }
      /* The color vision cards, spaced like the palettes' under them */
      .cards {
        --radiogroup-gap: 0.3rem;
      }

    `
  ];

  connectedCallback() {
    super.connectedCallback();
    // The palettes to choose from; the author's palette ('custom') only
    // when the author has set its colors, under its name (paletteChoices(),
    // shared with Color Preference Options' pickers)
    const { labels: colorPaletteLabels, keys: colorPaletteKeys } = paletteChoices(
      this._paraState.colors.palettes, this._paraState.config.color, this._paletteCardText());

    // The chart style, first (it was on the Chart tab)
    this._paraState.settingControls.insert('chart.style');
    this._paraState.settingControls.insert('color.themeMode');
    //this._paraState.settingControls.insert('color.isDarkModeEnabled');
    //this._paraState.settingControls.insert('color.contrastLevel');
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
    // The dialogs this tab renders (SettingControlContainer explains why
    // here; Custom Palette inserts none)
    ColorPrefsDialog.registerControls(this._paraState);
    HighlightDialog.registerControls(this._paraState);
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
      choice: name => l10n.localizeChoice(name),
    };
  }

  // A card chosen: the palette for the theme showing. In dark mode with a
  // dark palette chosen, that's the dark palette; otherwise the palette,
  // for both themes, as before (palettePathForTheme())
  private _onPaletteSelect(e: CustomEvent<string>) {
    const path = palettePathForTheme(this._paraState.config.color);
    this._paraState.updateConfig(draft => {
      if (path === 'color.darkPalette') draft.color.darkPalette = e.detail;
      else draft.color.colorPalette = e.detail;
    });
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

  // MINIMAL OPTIONS' SUMMARY: this tab's dialogs, by name, for its gears
  // (ParaControlPanel.openSettingsDialog); the promise settles when it closes
  hasDialog(id: string): boolean {
    return id === 'highlight' || id === 'colorPrefs';
  }

  showDialog(id: string): Promise<void> | undefined {
    switch (id) {
      case 'highlight': return this._highlightDialogRef.value?.show();
      case 'colorPrefs': return this._colorPrefsDialogRef.value?.show();
      default: return undefined;
    }
  }

  render() {
    return html`
      <div class="tab-content">
        <div class="control-column">
          <!-- The chart style, with a gear for the Chart Style dialog
               (hosted by the Control Panel, since its Open buttons open
               dialogs on other tabs). Choosing a style rebuilds the config
               (ParaState._restyleIfNeeded()). -->
          <div class="section">
            ${settingWithGear(
              // This chart's choices: its author's style by name, and As
              // authored, where it has one (ParaState.styleChoices())
              this._paraState.settingControls.info('chart.style')
                ?.render(this._paraState.styleChoices(key => this._globalState.l10n.localize(key))),
              this._globalState.l10n.localize('cpanel.gear.style'),
              () => this.controlPanel.showStyleDialog())}
          </div>

          <div class="other-controls">
            <div class="section">
              ${this._paraState.settingControls.getContent('controlPanel.tabs.color.colorPrefs.dialog')}
            </div>

            <div class="section">
              <button @click=${() => this._colorPrefsDialogRef.value?.show()}>
                ${this._globalState.l10n.localize('cpanel.tabs.colors.color_preferences')}
              </button>
            </div>

            <!-- How chart highlights look (Highlight Options): a button, like
                 Color preferences, since there's nothing to turn on or off -->
            <div class="section">
              <button @click=${() => this._highlightDialogRef.value?.show()}>
                ${this._globalState.l10n.localize('cpanel.tabs.colors.highlights')}
              </button>
            </div>
          </div>
        </div>
        <div class="cards">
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
                selected=${chosenPaletteKey(this._paraState.config.color)}
                ?wrap=${true}
                @select=${this._onPaletteSelect}
                @action=${() => this._customPaletteDialogRef.value?.show(this._paraState.colors.palette)}
                @edit=${this._onPaletteEdit}
              >
                <span slot="legend">${this._globalState.l10n.localize('cpanel.tabs.colors.palette_group')}</span>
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
