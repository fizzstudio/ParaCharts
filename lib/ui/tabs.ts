// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Changes from upstream:
// - `TabPanel` and `TabLabelMode` moved here from tabview.ts; the rest of tabview.ts
//   (fizz-tab, fizz-tab-list, fizz-tab-panel-group) was unused and is removed.
// - `TabPanel` trimmed to what `FizzTabs` uses: `FizzTabs` absorbs each panel's content
//   and removes the panel element, so the panel's own tabpanel wrapper, visibility state,
//   and `setSelected()` were never used (and briefly put a duplicate role="tabpanel" in
//   the DOM).
// - The default toggle-button icon is removed. ParaCharts always sets
//   `--toggle-button-icon`, and the default was an inline SVG interpolated with
//   `unsafeCSS()`, which is fragile in Lit `css` blocks.
// - The selected tab is scrolled into view only when the selection changes. Upstream
//   did it after every render, so any state change made the page jump to the tabs.
// - Setting `selectedTab` no longer moves focus to the tab; only clicking a tab or using
//   the arrow keys does. Upstream focused it from the setter, which stole focus when
//   code selected a tab and threw if the tab buttons hadn't rendered yet.
// - Arrow keys skip hidden tabs, and Home and End move to the first and last visible
//   tab. Upstream counted hidden tabs, so arrowing onto one selected a tab with no
//   button.
// - Hiding the selected tab moves the selection to the next visible tab (or the
//   previous one, if it was last). Upstream left it selected, so no tab appeared
//   selected and its panel was hidden.
// - The open/close toggle's `aria-controls` points at the tab list and panels it shows,
//   and is omitted while they aren't rendered. Upstream pointed it at its own container.
// - Clicking the toggle keeps focus on it. The button is re-created on each toggle, and
//   upstream let focus drop to the page body.

import { styles } from './styles';

import { LitElement, html, css, nothing, type PropertyValues, type PropertyDeclaration } from 'lit';
import { property, state, queryAssignedElements, queryAssignedNodes, customElement } from 'lit/decorators.js';
import { type Ref, ref, createRef } from 'lit/directives/ref.js';
import { styleMap } from 'lit/directives/style-map.js';

/**
 * Tab label display mode.
 * @public
 */
export type TabLabelMode = 'labels' | 'icons' | 'icons-labels' | 'icons-current-label';

type PromiseResolver = (value: void | PromiseLike<void>) => void;

/**
 * A single panel in a `fizz-tabs` element. Its content is moved into the tabs
 * element once all panels have rendered.
 * @public
 */
@customElement('fizz-tab-panel')
export class TabPanel extends LitElement {

  @property()
  tabLabel: string = 'TAB';

  @property()
  icon?: string;

  @queryAssignedNodes()
  contentNodes!: Node[];

  // Content stays hidden until FizzTabs moves it into its own panel section.
  static styles = css`
    :host {
      display: none;
    }
  `;

  protected firstUpdated(_changedProperties: PropertyValues) {
    this.dispatchEvent(new CustomEvent('firstupdate', {bubbles: true, composed: true}));
  }

  render() {
    return html`<slot></slot>`;
  }

}

/**
 * A tabbed interface.
 * @public
 */
@customElement('fizz-tabs')
export class FizzTabs extends LitElement {
  // `useDefault` (Lit 3.3) keeps the default `false` from being reflected to
  // the attribute at startup. The cast is for Lit typings older than 3.3.
  @property({type: Boolean, reflect: true, useDefault: true} as PropertyDeclaration) open = false;
  @property({type: Number}) default = 0;

  @property() tabLabelMode: TabLabelMode = 'labels';

  @property() tabListAriaLabel = 'Tabs';

  @property({ type: String, attribute: 'openbuttonarialabel' })
  openButtonAriaLabel = 'Toggle tab panel';

  @state() protected _tabLabels: string[] = [];
  @state() protected _tabIcons: string[] = [];
  @state() protected _hiddenTabs: string[] = [];

  @state()
  set selectedTab(i: number) {
    if (i >= this._tabLabels.length) throw new Error(`invalid tab index '${i}'`);
    // KNOWN ISSUE: selecting the tab that's already selected renews its
    // activate promise, but `updated()` resolves one only when the selection
    // changes, so anything awaiting it never goes on. No caller does this
    // yet; a guard for it comes later in this stack.
    this._prevSelectedTab = this._selectedTab;
    this._selectedTab = i;
    this._scrollToSelected = true;
    this._updateActivatePromises();
  }
  get selectedTab() {
    return this._selectedTab;
  }

  @queryAssignedElements() protected _panelEls!: TabPanel[];

  protected _selectedTab!: number;
  protected _prevSelectedTab = -1;
  // Set when the selection changes, so `updated()` scrolls the new tab into view once.
  protected _scrollToSelected = false;
  protected _tabRefs: Ref<HTMLButtonElement>[] = [];
  protected _panelsWrapperRef = createRef<HTMLDivElement>();
  protected _toggleRef = createRef<HTMLButtonElement>();
  protected _allPanelContents: Node[][] = [];
  protected _ready = false;
  // ACTIVATE PROMISES: `activatePromise(i)` resolves once tab i is selected
  // and has rendered, so a caller can select a tab and then reach into its
  // panel. Each selection renews every tab's promise, and `updated()`
  // resolves the newly selected tab's.
  protected _activatePromises = new Map<number, Promise<void>>();
  protected _activatePromiseResolvers = new Map<number, PromiseResolver | null>();

  static styles = [
    styles,
    css`
      :host {
        display: block;
      }

      #tabs-container {
        display: grid;
        border-radius: var(--border-radius, 0.15rem);
      }
      #tabs-container.open {
        border: 1px solid var(--theme-color);
      }

      button.toggle {
        width: var(--toggle-button-size, 1.1rem);
        height: var(--toggle-button-size, 1.1rem);
        background-color: var(--toggle-button-color, ghostwhite);
        mask-image: var(--toggle-button-icon);
        mask-size: cover;
        border: none;
        cursor: pointer;
        vertical-align: text-top;
        padding: 0 0.25rem;
      }
      #tabs-container.open button.toggle {
        justify-self: center;
        align-self: center;
      }
      #tabs-container:not(.open) button.toggle {
        background-color: var(--theme-color, ghostwhite);
      }

      .tablist-wrapper {
        display: grid;
        grid-template-columns: 1.5rem 1fr;
        background: var(--tablist-background, var(--theme-color));
        margin: 0;
      }

      .tablist {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 0;
        margin: 0;
        padding: 0;
      }

      /* The li is there because a ul needs li children. role="presentation"
         drops it from the accessibility tree, so the tabs belong directly to
         the tablist, and display: contents drops its box, so each button is a
         flex item of .tablist. */
      li {
        display: contents;
        list-style-type: none;
        margin: 0;
      }

      .tab {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        padding: var(--tab-padding, 0.25rem 0.4rem);
        border: none;
        border-radius: var(--border-radius, 0.1rem) var(--border-radius, 0.1rem) 0 0;
        cursor: pointer;
        background: none;
        font-size: var(--tab-font-size);
        font-weight: var(--tab-font-weight);
        margin: 0;
        text-transform: var(--tab-text-transform, none);
      }

      [role='tab'] {
        color: var(--theme-unselected-text-color);
      }

      [role='tab'][aria-selected='true'] {
        background: var(--theme-extra-color);
        color: var(--theme-text-color);
        text-decoration: var(--theme-selected-text-decoration);
        text-underline-offset: 0.25rem;
      }

      .icon {
        height: 1rem;
        width: 1rem;
        vertical-align: middle;
        background-color: currentColor;
        display: inline-block;
      }

      .panels {
        background: var(--theme-contrast-color);
        padding: var(--contents-padding);
        margin: 0;
        border-radius: 0 0 var(--border-radius, 0.1rem) var(--border-radius, 0.1rem);
      }

      @media screen and (max-width: 600px) {
        .tablist {
          flex-direction: column;
          overflow-y: auto;
          height: 3.5rem;
        }

        .tab {
          width: 100%;
        }
      }
    `
  ];

  connectedCallback() {
    super.connectedCallback();
    this._selectedTab = this.default;
    this._initActivatePromises();
  }

  protected _initActivatePromises() {
    this._tabLabels.forEach((_label, i) => {
      if (i === this._selectedTab) {
        this._activatePromises.set(i, Promise.resolve());
        this._activatePromiseResolvers.set(i, null);
      } else {
        this._activatePromises.set(i, new Promise<void>(resolve => {
          this._activatePromiseResolvers.set(i, resolve);
        }));
      }
    });
  }

  protected _updateActivatePromises() {
    this._tabLabels.forEach((_label, i) => {
      this._activatePromises.set(i, new Promise<void>(resolve => {
        this._activatePromiseResolvers.set(i, resolve);
      }));
    });
  }

  protected firstUpdated(_changedProperties: PropertyValues) {
    this.dispatchEvent(new CustomEvent('firstupdate', { bubbles: true, composed: true }));
  }

  protected updated(_changedProperties: PropertyValues<this>) {
    // The newly selected tab has rendered, so resolve its activate promise.
    if (this._prevSelectedTab !== this._selectedTab && this._prevSelectedTab !== -1) {
      this._prevSelectedTab = this._selectedTab;
      this._activatePromiseResolvers.get(this._selectedTab)!();
      this._activatePromiseResolvers.set(this._selectedTab, null);
    }
    if (this._scrollToSelected) {
      this._scrollToSelected = false;
      this._tabRefs[this.selectedTab]?.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (this._allPanelContents.length && !this._ready) {
      this._ready = true;
      this.dispatchEvent(new CustomEvent('ready', { bubbles: true, composed: true }));
    }
  }

  activatePromise(tabIndex: number): Promise<void> | undefined {
    return this._activatePromises.get(tabIndex);
  }

  hide(tabName: string) {
    if (!this._tabLabels.includes(tabName)) {
      throw new Error(`no tab with label '${tabName}'`);
    }
    if (!this._hiddenTabs.includes(tabName)) {
      this._hiddenTabs = [...this._hiddenTabs, tabName];
    }
    // If the selected tab was just hidden, select the next visible tab
    // (or the previous one, if it was last).
    if (this._tabLabels[this._selectedTab] === tabName) {
      const visible = this._visibleTabIndices();
      const next = visible.find(i => i > this._selectedTab) ?? visible.at(-1);
      if (next !== undefined) {
        this.selectedTab = next;
        // Not a user action, so don't scroll the page to the tabs.
        this._scrollToSelected = false;
      }
    }
  }

  show(tabName: string) {
    if (!this._tabLabels.includes(tabName)) {
      throw new Error(`no tab with label '${tabName}'`);
    }
    const i = this._hiddenTabs.indexOf(tabName);
    if (i !== -1) {
      this._hiddenTabs = this._hiddenTabs.toSpliced(i, 1);
    }
  }

  protected _activateTab(event: Event, i: number) {
    event.preventDefault();
    event.stopPropagation();
    this.selectedTab = i;
    // Only user activation moves focus; setting `selectedTab` from code doesn't.
    this._tabRefs[i].value?.focus();
  }

  // The toggle renders in a different place when open than when closed, so Lit
  // replaces the button on every toggle. Move focus to the new button so it isn't
  // dropped to the page body.
  protected async _onToggleClick() {
    this.open = !this.open;
    this.dispatchEvent(new CustomEvent(
      this.open ? 'open' : 'close', {bubbles: true, composed: true}));
    await this.updateComplete;
    this._toggleRef.value?.focus();
  }

  /** Indices of the tabs that aren't hidden, in order. */
  protected _visibleTabIndices(): number[] {
    return this._tabLabels.flatMap((label, i) => this._hiddenTabs.includes(label) ? [] : [i]);
  }

  // Arrow keys move to the previous or next visible tab, wrapping around;
  // Home and End move to the first and last visible tab.
  protected _onTabKeydown(event: KeyboardEvent, i: number) {
    const visible = this._visibleTabIndices();
    const pos = visible.indexOf(i);
    let target: number | undefined;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        target = visible[(pos - 1 + visible.length) % visible.length];
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        target = visible[(pos + 1) % visible.length];
        break;
      case 'Home':
        target = visible[0];
        break;
      case 'End':
        target = visible.at(-1);
        break;
    }
    if (target !== undefined) {
      this._activateTab(event, target);
    }
  }

  protected _renderTab(title: string, i: number) {
    this._tabRefs[i] ??= createRef();
    if (this._hiddenTabs.includes(title)) {
      return html``;
    }

    const selected = this.selectedTab === i;
    const iconStyles = {
      mask: this._tabIcons[i]
        ? `url("${this._tabIcons[i]}") no-repeat 50% 50%`
        : undefined,
      ['mask-size']: 'cover'
    };

    const showIcon = this.tabLabelMode === 'icons' || this.tabLabelMode === 'icons-labels' || (this.tabLabelMode === 'icons-current-label' && selected);
    const showLabel = this.tabLabelMode === 'labels' || this.tabLabelMode === 'icons-labels' || (this.tabLabelMode === 'icons-current-label' && selected);

    return html`
      <li role="presentation">
        <button
          ${ref(this._tabRefs[i])}
          role="tab"
          id="tab${i}"
          tabindex=${selected ? nothing : -1}
          aria-selected=${selected ? 'true' : 'false'}
          aria-controls="panel${i}"
          class="tab"
          @keydown=${(event: KeyboardEvent) => this._onTabKeydown(event, i)}
          @click=${(event: MouseEvent) => this._activateTab(event, i)}
        >
          ${showIcon && this._tabIcons[i]
            ? html`<span class="icon" style=${styleMap(iconStyles)}></span>`
            : nothing}
          ${showLabel ? html`<span>${title}</span>` : nothing}
        </button>
      </li>
    `;
  }

  protected _absorbPanels() {
    this._allPanelContents = this._panelEls.map(p => p.contentNodes);
    this._panelEls.forEach(p => p.remove());
    this.requestUpdate();
  }

  // The panels are read once, on the first slotchange: each <fizz-tab-panel>
  // gives a label, an optional icon and its hidden state. Their content is
  // moved in only after every panel has rendered, since a panel's
  // `contentNodes` (its own slot's nodes) are empty until then.
  protected _onSlotChange() {
    if (this._tabLabels.length) return;

    this._tabLabels = this._panelEls.map(panel => panel.tabLabel);

    if (this._panelEls[0]?.icon) {
      this._tabIcons = this._panelEls.map(panel => {
        if (panel.icon) return panel.icon;
        throw new Error(`panel '${panel.tabLabel}' icon missing`);
      });
    }

    this._panelEls.forEach(panel => {
      if (panel.hidden) this.hide(panel.tabLabel);
    });

    const notUpdated = this._panelEls.filter(p => !p.hasUpdated);
    if (notUpdated.length) {
      notUpdated.forEach(p =>
        p.addEventListener('firstupdate', (e: Event) => {
          e.stopPropagation();
          if (notUpdated.every(p => p.hasUpdated)) {
            this._absorbPanels();
          }
        }, { once: true })
      );
    } else {
      this._absorbPanels();
    }
  }

  protected render() {
    const toggleButton = html`
      <button
        ${ref(this._toggleRef)}
        class="toggle"
        @click=${this._onToggleClick}
        aria-label=${this.openButtonAriaLabel}
        aria-expanded=${this.open}
        aria-controls=${this.open ? 'tablist tabpanels' : nothing}
      ></button>
    `;
    return html`
      <div id="tabs-container" class=${this.open ? 'open' : ''}>
        ${this.open ? html`
          <div class="tablist-wrapper">
            ${toggleButton}
            <ul
              role="tablist"
              id="tablist"
              class="tablist"
              aria-label=${this.tabListAriaLabel}
            >
              ${this._tabLabels.map((tab, i) => this._renderTab(tab, i))}
            </ul>
          </div>

          <div id="tabpanels" class="panels" ${ref(this._panelsWrapperRef)}>
            ${this._allPanelContents.map((nodes, i) => html`
              <section
                id="panel${i}"
                ?hidden=${this._hiddenTabs.includes(this._tabLabels[i])}
                tabindex="0"
                role="tabpanel"
                aria-labelledby="tab${i}"
                class="panel ${this.selectedTab === i ? '' : 'hidden'}"
              >
                ${nodes}
              </section>
            `)}
            <!-- Holds the <fizz-tab-panel> children until _absorbPanels()
                 moves their content into the sections above. It renders only
                 while open, so the panels are absorbed on first open. -->
            <slot @slotchange=${this._onSlotChange}></slot>
          </div>` : html`
          ${toggleButton}
        `}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'fizz-tabs': FizzTabs;
    'fizz-tab-panel': TabPanel;
  }
}
