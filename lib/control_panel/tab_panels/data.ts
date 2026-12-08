import {
  html, css, nothing,
} from 'lit';
import { property, customElement, state } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { live } from 'lit/directives/live.js';
import * as sb from '../../components/sparkbraille';
import '../../components/sparkbraille';
import { ControlPanelTabPanel } from './tab_panel';
import { type ParaView } from '../../paraview';
// SparkBraille's settings dialog, opened by a gear beside its checkbox
import { SparkBrailleSettingsDialog } from '../dialogs';
import { settingWithGear, gearStyles } from '../../ui';

/**
 * The Data tab: the data source, the Data table and SparkBraille checkboxes
 * (SparkBraille with a gear for its settings), and a Save menu with JIM.
 * The SparkBraille strip itself sits below the columns, hidden until its
 * checkbox is on.
 */
@customElement('para-data-panel')
export class DataPanel extends ControlPanelTabPanel {

  @property({type: Boolean}) isSparkBrailleVisible = false;
  // Whether the Save menu is open
  @state() protected _isSaveOpen = false;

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
        background: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
        color: var(--fizz-theme-color, navy);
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

  // The toggleSparkBraille keyboard action (paraapi.ts) comes here. It
  // clicks the checkbox, so the action and the checkbox share one path.
  // With controlPanel.isSparkBrailleControlVisible off, the author has hidden
  // SparkBraille and the checkbox isn't rendered, so the key does nothing,
  // as the Add annotation key does when the Annotations tab is hidden.
  toggleSparkBraille() {
    // Clicking the checkbox toggles it and runs _onSparkBrailleToggle()
    this._sparkBrailleButtonRef.value?.click();
  }

  // Run when the SparkBraille checkbox changes
  protected _onSparkBrailleToggle(paraView: ParaView) {
    this.isSparkBrailleVisible = !this.isSparkBrailleVisible;
    // The config is what's kept: the Control Panel passes
    // config.controlPanel.isSparkBrailleVisible back to this panel, and
    // ParaAPI reads it
    paraView.paraState.updateConfig(draft => {
      draft.controlPanel.isSparkBrailleVisible = this.isSparkBrailleVisible;
    })
    // In order to set focus on the sparkbraille element, it needs to
    // be currently visible, which is why we remove the hidden attribute
    // here rather than letting Lit do so on a re-render.
    if (this._sparkBrailleWrapperRef.value!.hasAttribute('hidden')) {
      this._sparkBrailleWrapperRef.value!.removeAttribute('hidden');
    } else {
      this._sparkBrailleWrapperRef.value!.setAttribute('hidden', '');
    }
    this._sparkBrailleRef.value!.focus();
  }

  render() {
    // The chart's ParaView is the first child of the element that holds the
    // Control Panel
    const paraView = this.controlPanel.parentElement!.firstElementChild as ParaView;
    return html`
      <div
        id="data-page"
        class="tab-content"
      >
        <!-- Three columns, without borders: the source and Source links; Data
             table and SparkBraille; Save (data or chart) and JIM -->
        <section id="data-source">
          <p>
            ${this._globalState.l10n.localize('cpanel.tabs.data.source')}:
            <span id="source-name">${this._globalState.l10n.localize('cpanel.tabs.data.unknown')}</span>
          </p>
          <button
            @click=${() => this.controlPanel.dialog.show('Source links')}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.data.source_links')}
          </button>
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
                      @change=${() => this._onSparkBrailleToggle(paraView)}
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
                'JSON Image Metadata',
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
        hidden
      >
        <!--
          What should happen when a braille cell is selected?
        -->
        <fizz-sparkbraille
          ${ref(this._sparkBrailleRef)}
          .globalState=${this._controlPanel.paraChart.globalState}
          ?bar=${this._paraState.sparkBrailleInfo?.isBar}
          ?isProp=${this._paraState.sparkBrailleInfo?.isProportional}
          data=${this._paraState.sparkBrailleInfo?.isProportional
            ? ''
            : this._paraState.sparkBrailleInfo?.data ?? ''}
          labeledData=${this._paraState.sparkBrailleInfo?.isProportional
            ? this._paraState.sparkBrailleInfo?.data ?? ''
            : ''}
          currentSeries=${this._paraState.sparkBrailleInfo?.currentSeries ?? ''}
          ?compact=${this._paraState.config.controlPanel.isSparkBrailleCompact}
          @select=${(e: CustomEvent) => {
            const index = e.detail*2;
            //chart.hiliteSegmentRangeById('series', `${index}`, `${index + 1}`);
          }}
        >
        </fizz-sparkbraille>
      </div>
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