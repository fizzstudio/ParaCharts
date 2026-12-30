import {
  html, css, nothing,
} from 'lit';
import { property, customElement, state } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { live } from 'lit/directives/live.js';
import * as sb from '../../components/sparkbraille';
import '../../components/sparkbraille';
import { ControlPanelTabPanel } from './tab_panel';
// SparkBraille's settings dialog, opened by a gear beside its checkbox
import { SparkBrailleSettingsDialog, SourcesDialog } from '../dialogs';
import { sourceDetails } from '../../common/provenance';
import { settingWithGear, gearStyles } from '../../ui';

/**
 * The Data tab: where the data came from, the Data table and SparkBraille checkboxes
 * (SparkBraille with a gear for its settings), and a Save menu with JIM.
 * The SparkBraille strip itself sits below the columns, hidden until its
 * checkbox is on.
 */
@customElement('para-data-panel')
export class DataPanel extends ControlPanelTabPanel {

  @property({type: Boolean}) isSparkBrailleVisible = false;
  // Whether the Save menu is open
  @state() protected _isSaveOpen = false;

  /**
   * Visit these points of the strip's series, which highlights them, and
   * announce their values. The API's visit() leaves the chart's cursor where
   * it is, so the arrow keys carry on from there.
   */
  protected _readPoints(indices: number[]) {
    const seriesKey = this._paraState.sparkBrailleInfo?.seriesKey;
    if (!seriesKey) return;
    this._controlPanel.paraChart.api.getSeries(seriesKey).getPoints(...indices).visit();
    const { model, chartInfo } = this._paraState;
    this._paraState.announce(indices.map(index =>
      chartInfo.datapointText(model!.atKeyAndIndex(seriesKey, index)!)));
  }

  // SAVE MENU ------------------------------------------------------------
  // A WAI-ARIA menu button with two items, Save data and Save chart. The
  // items have tabindex="-1", so they're reached with the arrow keys, not
  // Tab; the handlers below move focus between them. See the markup in
  // render() for the full key list.

  protected get _saveMenuItems(): HTMLButtonElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLButtonElement>('#save-menu [role="menuitem"]')];
  }

  /** Open the menu and focus an item: 'first' or 'last' */
  protected async _openSaveMenu(focus: 'first' | 'last' = 'first') {
    this._isSaveOpen = true;
    await this.updateComplete;
    const items = this._saveMenuItems;
    (focus === 'first' ? items[0] : items.at(-1))?.focus();
  }

  /** Close the menu; returnFocus puts focus back on the Save button */
  protected _closeSaveMenu(returnFocus = false) {
    if (!this._isSaveOpen) return;
    this._isSaveOpen = false;
    if (returnFocus) {
      this.renderRoot.querySelector<HTMLButtonElement>('#save-menu-button')?.focus();
    }
  }

  protected _toggleSaveMenu() {
    if (this._isSaveOpen) {
      this._closeSaveMenu(true);
    } else {
      this._openSaveMenu('first');
    }
  }

  // On the Save button, Down opens the menu on its first item and Up on its
  // last. Enter and Space need no handler: they click the button, which
  // toggles the menu. (Arrow functions, so `this` is bound when Lit attaches
  // them as listeners.)
  protected _onSaveButtonKeydown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this._openSaveMenu('first');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this._openSaveMenu('last');
    }
  };

  // Inside the menu: Up and Down wrap around, Home and End jump, Escape
  // closes and returns focus to the button (and stops there, so the panel
  // doesn't also act on it), and Tab closes and lets focus move on. Other
  // keys are left alone.
  protected _onSaveMenuKeydown = (e: KeyboardEvent) => {
    const items = this._saveMenuItems;
    const index = items.indexOf(e.target as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    switch (e.key) {
      case 'ArrowDown': next = items[(index + 1) % items.length]; break;
      case 'ArrowUp': next = items[(index - 1 + items.length) % items.length]; break;
      case 'Home': next = items[0]; break;
      case 'End': next = items.at(-1); break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        this._closeSaveMenu(true);
        return;
      case 'Tab':
        this._closeSaveMenu();
        return;
      default:
        return;
    }
    e.preventDefault();
    next?.focus();
  };

  // Close when focus moves outside the button and menu (including a click
  // elsewhere, which moves focus)
  protected _onSaveMenuFocusOut = (e: FocusEvent) => {
    const wrapper = e.currentTarget as HTMLElement;
    if (!wrapper.contains(e.relatedTarget as Node | null)) {
      this._closeSaveMenu();
    }
  };

  // -----------------------------------------------------------------------

  // The SparkBraille checkbox
  protected _sparkBrailleButtonRef = createRef<HTMLInputElement>();
  protected _sourcesDialogRef = createRef<SourcesDialog>();
  protected _sparkBrailleDialogRef = createRef<SparkBrailleSettingsDialog>();
  protected _sparkBrailleRef = createRef<sb.SparkBraille>();
  protected _sparkBrailleWrapperRef = createRef<HTMLDivElement>();

  // Save chart (SVG) and Save data (CSV) download through a temporary object
  // URL, released as soon as the download has started
  protected _saveChart() {
    const serialized = this.controlPanel.paraChart.paraView.serialize();
    const blob = new Blob([serialized], {type: 'image/svg+xml;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    this._controlPanel.paraChart.paraView.downloadContent(url, 'svg');
    URL.revokeObjectURL(url);
  }

  protected _saveData() {
    const csv = this._paraState.getModelCsv();
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    this._controlPanel.paraChart.paraView.downloadContent(url, 'csv');
    URL.revokeObjectURL(url);
  }

  connectedCallback() {
    super.connectedCallback();
    // The dialog this tab renders (SettingControlContainer explains why)
    SparkBrailleSettingsDialog.registerControls(this._paraState);
  }

  static styles = [
    ...ControlPanelTabPanel.styles,
    gearStyles,
    css`
      /* Columns like the other tabs' (left- and top-aligned, unwrapped), but
         with no borders between them */
      #data-page {
        padding: 0.5rem;
        gap: 1.5rem;
        align-items: flex-start;
        /* Columns spread across the tab, first and last at the edges */
        justify-content: space-between;
      }
      #data-page > section {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0.5rem;
        white-space: nowrap;
      }
      #data-page p {
        margin: 0;
        white-space: nowrap;
      }
      /* Who the data is from can be long, so it wraps, in at most a third of
         the panel, and ends in an ellipsis if there's still more. Source
         Details has all of it, and so does a screen reader. */
      #data-page > #data-source {
        max-inline-size: calc(100% / 3);
      }
      #data-page #source-name {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
        overflow: hidden;
        overflow-wrap: break-word;
        white-space: normal;
      }
      /* The Save menu floats below its button, over the rest of the panel */
      .menu-wrapper {
        position: relative;
        /* The wrapper's own stacking order is the highest too, so the open menu
           sits above the neighboring columns and buttons */
        z-index: 2147483647;
      }
      button.menu-button::after {
        content: " ▾" / "";
      }
      #save-menu {
        position: absolute;
        inset-block-start: calc(100% + 0.25rem);
        inset-inline-start: 0;
        z-index: 2147483647;
        display: flex;
        flex-direction: column;
        min-width: 100%;
        padding: 0.25rem;
        background: Canvas;
        border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
        border-radius: 0.3em;
        box-shadow: 0 2px 6px color-mix(in srgb, currentColor 30%, transparent);
      }
      #save-menu[hidden] {
        display: none;
      }
      /* Menu items look like menu entries, not buttons: overrides the panel
         button style (tab_panel.ts) inside the menu */
      #save-menu [role="menuitem"] {
        min-width: 0;
        width: 100%;
        text-align: start;
        border: none;
        border-radius: 0.2em;
        box-shadow: none;
        background: none;
        padding: 0.2em 0.6em;
      }
      #save-menu [role="menuitem"]:hover,
      #save-menu [role="menuitem"]:focus-visible {
        background: var(--theme-color-light);
        color: var(--theme-color);
      }
      #save-menu [role="menuitem"]:active {
        translate: none;
      }


      /* The hand-built SparkBraille and Data table checkboxes, laid out like
         the setting controls' checkboxes */
      label.panel-toggle,
      label.sparkbraille-toggle {
        display: inline-flex;
        align-items: center;
        gap: 0.25em;
        white-space: nowrap;
      }
      label.panel-toggle input,
      label.sparkbraille-toggle input {
        margin-inline-start: 0;
      }
      /* Capitalize the label, as the generated checkboxes do (::first-letter
         needs a block container) */
      label.panel-toggle span {
        display: inline-block;
      }
      label.panel-toggle span::first-letter {
        text-transform: uppercase;
      }
      #data-page button::first-letter {
        text-transform: capitalize;
      }
      #sparkbraille {
        background-color: var(--theme-color-light);
        padding: 0.2rem;
      }
    `
  ];

  /**
   * Show or hide SparkBraille, keeping the checkbox and the config
   * (controlPanel.isSparkBrailleVisible, which ParaAPI reads) in step.
   * Showing it focuses it. The checkbox and the toggleSparkBraille key
   * (ParaControlPanel.toggleSparkBraille(), which first shows this tab) both
   * come here.
   */
  setSparkBrailleVisible(isVisible: boolean) {
    if (isVisible === this.isSparkBrailleVisible) return;
    this.isSparkBrailleVisible = isVisible;
    this._paraState.updateConfig(draft => {
      draft.controlPanel.isSparkBrailleVisible = isVisible;
    });
    // render() sets the strip's hidden attribute too (so a saved "on" shows
    // it after a reload), but it has to be visible to take focus, so it's
    // also set here, at once
    this._sparkBrailleWrapperRef.value!.toggleAttribute('hidden', !isVisible);
    if (isVisible) this.focusSparkBraille();
  }

  /** Focus the SparkBraille strip, which has to be visible. */
  focusSparkBraille() {
    this._sparkBrailleRef.value!.focus();
  }

  /**
   * The manifest as the author wrote it (the chart changes its own copy), with
   * the records filled in if they were loaded from a file, so that its
   * provenance can say where they came from.
   */
  protected get _manifestWithRecords(): unknown {
    const { originalManifest, model } = this._paraState;
    const [dataset, ...others] = originalManifest?.jim.datasets ?? [];
    if (!model || !dataset || dataset.series.every(({ records }) => records)) return originalManifest;
    const series = dataset.series.map(each => each.records ? each : {
      ...each,
      records: model.series.find(({ key }) => key === each.key)?.datapoints.map(point =>
        Object.fromEntries(Object.keys(dataset.facets).map(key => [key, point.facetBox(key)?.raw]))),
    });
    return { ...originalManifest, jim: { ...originalManifest!.jim, datasets: [{ ...dataset, series }, ...others] } };
  }

  render() {
    const source = sourceDetails(this._manifestWithRecords, this._globalState.l10n);
    return html`
      <div
        id="data-page"
        class="tab-content"
      >
        <!-- Three columns, without borders: the source, whose button opens Source Details; Data
             table and SparkBraille; Save (data or chart) and JIM -->
        <section id="data-source">
          ${source.groups.length
            ? html`
              <button
                aria-describedby="source-name"
                @click=${() => this._sourcesDialogRef.value?.show()}
              >
                ${this._globalState.l10n.localize('cpanel.tabs.data.source')}
              </button>`
            : nothing}
          <p id="source-name">${source.summary}</p>
        </section>
        <section id="data-view">
          <!-- Whether the data table is shown. It's the chart's
               isDataTableVisible property, not a setting, so it's hand-built. If the
               table is closed another way (its own control, a keyboard action), the
               box updates when this tab next renders. -->
          <label class="panel-toggle">
            <input
              type="checkbox"
              .checked=${live(this._controlPanel.paraChart.isDataTableVisible)}
              @change=${(e: Event) => {
                this._controlPanel.paraChart.isDataTableVisible = (e.target as HTMLInputElement).checked;
              }}
            >
            <span>${this._globalState.l10n.localize('cpanel.tabs.data.data_table')}</span>
          </label>
          ${this.controlPanel.config.isSparkBrailleControlVisible
            ? html`
              <!-- Whether SparkBraille is visible, with a gear for its settings.
                   Hand-built rather than a generated control, because toggling also
                   shows and focuses the braille display. -->
              ${settingWithGear(
                html`
                  <label class="sparkbraille-toggle">
                    <input
                      type="checkbox"
                      ${ref(this._sparkBrailleButtonRef)}
                      .checked=${this.isSparkBrailleVisible}
                      @change=${(e: Event) => this.setSparkBrailleVisible((e.target as HTMLInputElement).checked)}
                    >
                    ${this._globalState.l10n.localize('cpanel.tabs.data.sparkbraille')}
                  </label>
                `,
                this._globalState.l10n.localize('cpanel.gear.sparkbraille'),
                () => this._sparkBrailleDialogRef.value?.show())}
            `
            : nothing
          }
        </section>
        <section id="data-save">
          <!-- A menu button (WAI-ARIA menu button pattern). The menu floats below
               the button. Keyboard: Enter, Space or Down opens it on the first item,
               Up on the last; Up and Down move, Home and End jump; Escape closes and
               returns to the button; Tab closes. Clicking or focusing elsewhere
               closes it. Choosing an item saves and closes. -->
          <div class="menu-wrapper" @focusout=${this._onSaveMenuFocusOut}>
            <button
              id="save-menu-button"
              class="menu-button"
              aria-haspopup="menu"
              aria-expanded=${this._isSaveOpen ? 'true' : 'false'}
              aria-controls="save-menu"
              @click=${() => this._toggleSaveMenu()}
              @keydown=${this._onSaveButtonKeydown}
            >
              ${this._globalState.l10n.localize('cpanel.tabs.data.save')}
            </button>
            <div
              id="save-menu"
              role="menu"
              aria-labelledby="save-menu-button"
              ?hidden=${!this._isSaveOpen}
              @keydown=${this._onSaveMenuKeydown}
            >
              <button
                role="menuitem"
                tabindex="-1"
                @click=${() => { this._closeSaveMenu(true); this._saveData(); }}
              >
                ${this._globalState.l10n.localize('cpanel.tabs.data.save_data')}
              </button>
              <button
                role="menuitem"
                tabindex="-1"
                @click=${() => { this._closeSaveMenu(true); this._saveChart(); }}
              >
                ${this._globalState.l10n.localize('cpanel.tabs.data.save_chart')}
              </button>
            </div>
          </div>
          <!-- JIM comes after Save, so the menu opens over JIM rather than past
               the panel's edge -->
          <button
            @click=${() => {
              this.controlPanel.dialog.show(
                this._globalState.l10n.localize('cpanel.tabs.data.jim_title'),
                html`
                  <pre>
                    <code>
                      ${JSON.stringify(this._paraState.model!.manifest, undefined, 2)}
                    </code>
                  </pre>`
              )}
            }
          >
            JIM
          </button>
        </section>
      </div>
      <div
        ${ref(this._sparkBrailleWrapperRef)}
        id="sparkbraille"
        ?hidden=${!this.isSparkBrailleVisible}
      >
        <!-- Pressing a cell visits its points and reads their values -->
        <fizz-sparkbraille
          ${ref(this._sparkBrailleRef)}
          .globalState=${this._controlPanel.paraChart.globalState}
          ?bar=${sb.isFilled(
            this._paraState.config.controlPanel.sparkBrailleFill,
            !!this._paraState.sparkBrailleInfo?.isBar)}
          ?isProp=${this._paraState.sparkBrailleInfo?.isProportional}
          data=${this._paraState.sparkBrailleInfo?.isProportional
            ? ''
            : this._paraState.sparkBrailleInfo?.data ?? ''}
          labeledData=${this._paraState.sparkBrailleInfo?.isProportional
            ? this._paraState.sparkBrailleInfo?.data ?? ''
            : ''}
          currentSeries=${this._paraState.sparkBrailleInfo?.currentSeries ?? ''}
          cellLayout=${this._paraState.config.controlPanel.sparkBrailleCellLayout}
          ?isSixDot=${this._paraState.config.controlPanel.isSparkBrailleSixDot}
          labelPosition=${this._paraState.config.controlPanel.sparkBrailleLabelPosition}
          cellCount=${this._paraState.config.controlPanel.sparkBrailleCellCount}
          labelGap=${this._paraState.config.controlPanel.sparkBrailleLabelGap}
          @cellpress=${(e: CustomEvent<number[]>) => this._readPoints(e.detail)}
        >
        </fizz-sparkbraille>
      </div>
      <para-sources-dialog
        ${ref(this._sourcesDialogRef)}
        id="sources-dialog"
        .globalState=${this._globalState}
        .groups=${source.groups}
      ></para-sources-dialog>
      <para-sparkbraille-settings-dialog
        ${ref(this._sparkBrailleDialogRef)}
        id="sparkbraille-settings-dialog"
        .globalState=${this._globalState}
      ></para-sparkbraille-settings-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-data-panel': DataPanel;
  }
}