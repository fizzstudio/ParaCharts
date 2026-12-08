import { ControlPanelTabPanel } from './tab_panel';
import { ColorPrefsDialog, LowVisionModeDialog, CustomPaletteDialog } from '../dialogs';
import { PALETTE_CARD_LABEL_LENGTH } from '../dialogs/custom_palette_dialog';
import { USER_PALETTE_PREFIX } from '../../common/colors';
import { settingWithGear, gearStyles } from '../../ui';
import '../dialogs';
import { type CardDescriptor, type CardSelector } from '../../components/settings/card_selector';

const SHORT_LABELS: Record<string, string> = {
  'low-vision': 'Low-Vis',
};

function _capitalize(key: string): string {
  return SHORT_LABELS[key] ?? key.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

import {
  html, css, svg, nothing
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
    const colorPaletteLabels = [...nonCvdPalettes.map(p => p.title), 'Custom'];
    const colorPaletteKeys = [...nonCvdPalettes.map(p => p.key), 'custom'];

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

  private get _palettesAsButtons(): { [key: string]: CardDescriptor } {
    const buttons: { [key: string]: CardDescriptor } = {};
    for (const palette of this._paraState.colors.palettes.filter(p => !p.cvd)) {
      const c4 = palette.colors.slice(0, 4).map(c => c.value);
      if (palette.isPattern) {
        const p = palette.patterns!;
        buttons[palette.key] = {
          label: _capitalize(palette.key),
          title: palette.title,
          svgSwatches: svg`
            <svg viewBox="0 0 62 14" xmlns="http://www.w3.org/2000/svg">
              <defs>
                ${p[0].value}${p[1].value}${p[2].value}${p[3].value}
              </defs>
              <rect x="0"  y="0" width="14" height="14" rx="2" fill="url(#Pattern0)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
              <rect x="16" y="0" width="14" height="14" rx="2" fill="url(#Pattern1)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
              <rect x="32" y="0" width="14" height="14" rx="2" fill="url(#Pattern2)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
              <rect x="48" y="0" width="14" height="14" rx="2" fill="url(#Pattern3)" stroke="rgba(0,0,0,0.15)" stroke-width="0.5"/>
            </svg>
          `,
        };
        continue;
      }
      // The user's own palettes (after the built-in ones) show the start of
      // their names, and have an edit button
      const isUsers = palette.key.startsWith(USER_PALETTE_PREFIX);
      buttons[palette.key] = {
        label: isUsers ? palette.title.slice(0, PALETTE_CARD_LABEL_LENGTH) : _capitalize(palette.key),
        title: palette.title,
        swatches: c4,
        editLabel: isUsers
          ? this._globalState.l10n.localize('cpanel.tabs.colors.custom_palette_dialog.edit').replace('{name}', palette.title)
          : undefined,
      };
    }
    // Last, Custom: not a palette but a button that makes one (the Custom
    // Palette dialog), so the user's palettes come just before it
    const PLACEHOLDER = '#ccc';
    // Placeholder swatches: it has no colors of its own.
    // KNOWN ISSUE: the 'Custom' label is English only (its tooltip is
    // localized), as is the "Color palette" legend below.
    // KNOWN ISSUE: an author can still set color.colorPalette to 'custom'
    // (color.custom1–8, drawn by Colors._makeCustomPalette()). This card
    // never shows as chosen, and once the user picks another palette
    // they can't get back to the author's.
    buttons['custom'] = {
      label: 'Custom',
      title: this._globalState.l10n.localize('cpanel.tabs.colors.custom_palette'),
      swatches: [PLACEHOLDER, PLACEHOLDER, PLACEHOLDER, PLACEHOLDER],
      isAction: true,
    };
    return buttons;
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
