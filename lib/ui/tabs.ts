// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Changes from upstream:
// - 2026-12-17: a `footer` slot at the foot of the open panels, inside their
//   frame, under the tab panels (ParaCharts' free-edition credit uses it).
//   Only the default slot's children are read as tab panels, so a footer
//   child isn't mistaken for one.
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
//   and is omitted while they're closed. Upstream pointed it at its own container.
// - Clicking the toggle keeps focus on it. Upstream re-created the button on each toggle
//   and let focus drop to the page body; it's one button now (2026-12-21, below).
// - Activate promises are set up once the panels are read, so each tab has one before
//   the first selection. Upstream set them up before the panels were read, which did
//   nothing.
// - The closed toggle's color can be set with `--toggle-button-closed-color`, falling
//   back to the theme color as upstream did, so ParaCharts can give it a color that
//   shows in dark mode.
// - 2026-12-21: after the first open, the tab list and panels stay on the page while
//   closed, hidden with the `hidden` attribute, and there is one toggle button for
//   good. Upstream rendered a different template open and closed, so every close took
//   every panel's content off the page and every open put it back, re-running each
//   element's connectedCallback() (ParaCharts' Control Panel re-registered about 100
//   setting controls per open), and the toggle was a new button each time. Before the
//   first open nothing changes: the panels are read and absorbed on first open, as
//   before.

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

  /** The tab's label; also the name hide() and show() take */
  @property()
  tabLabel: string = 'TAB';

  /** URL of the tab's icon. If the first panel has one, every panel must. */
  @property()
  icon?: string;

  /** The panel's children, as assigned to its slot */
  @queryAssignedNodes()
  contentNodes!: Node[];

  // Content stays hidden until FizzTabs moves it into its own panel section.
  static styles = css`
    :host {
      display: none;
    }
  `;

  // Lets FizzTabs know this panel's slot has rendered, so contentNodes can
  // be read (see FizzTabs._onSlotChange())
  protected firstUpdated(_changedProperties: PropertyValues) {
    this.dispatchEvent(new CustomEvent('firstupdate', {bubbles: true, composed: true}));
  }

  render() {
    return html`<slot></slot>`;
  }

}

/**
 * A tabbed interface, collapsed to a toggle button until opened.
 *
 * Its children are `fizz-tab-panel` elements. On first open, FizzTabs reads
 * their labels and icons, moves their content into its own tab panels, and
 * removes the panel elements; then it fires `ready`. Closing after that hides
 * the tabs and panels but keeps them on the page. It also fires `open` and
 * `close` when the toggle is used.
 * @public
 */
@customElement('fizz-tabs')
export class FizzTabs extends LitElement {
  // `useDefault` (Lit 3.3) keeps the default `false` from being reflected to
  // the attribute at startup. The cast is for Lit typings older than 3.3.
  /** Whether the tabs are shown (true) or collapsed to the toggle */
  @property({type: Boolean, reflect: true, useDefault: true} as PropertyDeclaration) open = false;
  /** Index of the tab selected at startup */
  @property({type: Number}) default = 0;

  /** Whether tabs show labels, icons, or both (see TabLabelMode) */
  @property() tabLabelMode: TabLabelMode = 'labels';

  /** Accessible name of the tab list */
  @property() tabListAriaLabel = 'Tabs';

  /** Accessible name of the open/close toggle */
  @property({ type: String, attribute: 'openbuttonarialabel' })
  openButtonAriaLabel = 'Toggle tab panel';

  // Read from the panels once (_onSlotChange()). Hidden tabs are kept by
  // label, not index.
  @state() protected _tabLabels: string[] = [];
  @state() protected _tabIcons: string[] = [];
  @state() protected _hiddenTabs: string[] = [];

  @state()
  set selectedTab(i: number) {
    if (i >= this._tabLabels.length) throw new Error(`invalid tab index '${i}'`);
    // Already selected: its activate promise has resolved (or will, in the
    // pending updated()). Renewing the promises here would leave it unresolved,
    // since updated() resolves one only when the selection changes, and anything
    // awaiting it (ControlPanel.showAnnotationsTab()) would never go on.
    if (i === this._selectedTab) return;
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
  // The tab buttons, by tab index
  protected _tabRefs: Ref<HTMLButtonElement>[] = [];
  protected _panelsWrapperRef = createRef<HTMLDivElement>();
  protected _toggleRef = createRef<HTMLButtonElement>();
  // Each panel's content nodes, by tab index, once absorbed
  protected _allPanelContents: Node[][] = [];
  // True once `ready` has fired
  protected _ready = false;
  // True once the tabs have been open: from then on render() keeps the tab
  // list and panels on the page, hidden while closed (willUpdate())
  protected _hasOpened = false;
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
      /* --tabs-border-color, --tab-text-color, --tab-selected-*: hooks for
         a tab style of the page's own, e.g. the Control Panel's plain tabs
         (control_panel.ts); tab-only names, so setting them doesn't reach
         the panels' contents the way the theme variables would */
      #tabs-container.open {
        border: 1px solid var(--tabs-border-color, var(--theme-color));
      }

      /* The toggle's icon is a mask over its background color, so the
         icon takes that color: --toggle-button-color while open,
         --toggle-button-closed-color (else the theme color) while closed */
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
        background-color: var(--toggle-button-closed-color, var(--theme-color, ghostwhite));
      }

      /* CLOSED (render() explains): the toggle stands alone, as a grid item
         of #tabs-container, because its wrapper's box is dropped (and with it
         the tab bar's background). The tab list and panels, kept on the page
         after the first open, have the hidden attribute; this makes it win
         over .tablist's own display, which would otherwise beat the
         browser's hidden style. */
      #tabs-container:not(.open) .tablist-wrapper {
        display: contents;
      }
      #tabs-container [hidden] {
        display: none !important;
      }

      /* The toggle in a narrow first column, the tabs beside it */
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

      /* The --tab-* hooks (see #tabs-container.open), each falling back to
         the theme's colors */
      [role='tab'] {
        color: var(--tab-text-color, var(--theme-unselected-text-color));
      }

      [role='tab'][aria-selected='true'] {
        background: var(--tab-selected-background, var(--theme-extra-color));
        color: var(--tab-selected-text-color, var(--theme-text-color));
        text-decoration: var(--tab-selected-text-decoration, var(--theme-selected-text-decoration));
        text-underline-offset: 0.25rem;
      }

      /* Tab icons are masks too (see _renderTab()), filled with
         currentColor so they match the tab's text color */
      .icon {
        height: 1rem;
        width: 1rem;
        vertical-align: middle;
        background-color: currentColor;
        display: inline-block;
      }

      /* --tab-panels-background: another tab hook (see #tabs-container.open) */
      .panels {
        background: var(--tab-panels-background, var(--theme-contrast-color));
        padding: var(--contents-padding);
        margin: 0;
        border-radius: 0 0 var(--border-radius, 0.1rem) var(--border-radius, 0.1rem);
      }

      /* On narrow screens the tabs stack, one per row, in a short box that
         scrolls */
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
  }

  // Settles the selected tab's promise and leaves the others pending, so
  // activatePromise() has a promise for every tab before the first
  // selection. Called once the panels are read (_onSlotChange()), since
  // it needs _tabLabels.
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

  // On each selection, a new pending promise for every tab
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

  // Remembered before rendering, so the render that first opens the tabs
  // already includes them, and every later one keeps them
  protected willUpdate(_changedProperties: PropertyValues<this>) {
    if (this.open) this._hasOpened = true;
  }

  protected updated(_changedProperties: PropertyValues<this>) {
    // The newly selected tab has rendered, so resolve its activate promise.
    // _prevSelectedTab is -1 until the first selection; it's then set to
    // the current tab, so each selection resolves only once.
    if (this._prevSelectedTab !== this._selectedTab && this._prevSelectedTab !== -1) {
      this._prevSelectedTab = this._selectedTab;
      this._activatePromiseResolvers.get(this._selectedTab)!();
      this._activatePromiseResolvers.set(this._selectedTab, null);
    }
    if (this._scrollToSelected) {
      this._scrollToSelected = false;
      this._tabRefs[this.selectedTab]?.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    // `ready` fires once, on the first render after the panels' content was
    // absorbed; the Control Panel waits for it
    if (this._allPanelContents.length && !this._ready) {
      this._ready = true;
      this.dispatchEvent(new CustomEvent('ready', { bubbles: true, composed: true }));
    }
  }

  /**
   * A promise that resolves once tab `tabIndex` is selected and rendered.
   * Get it right after setting `selectedTab`. Undefined only before the
   * panels are read; before the first selection, the default tab's promise
   * is already resolved.
   */
  activatePromise(tabIndex: number): Promise<void> | undefined {
    return this._activatePromises.get(tabIndex);
  }

  /** Hide the tab with this label; throws if there's none. */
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

  /** Show a hidden tab with this label; throws if there's none. Doesn't select it. */
  show(tabName: string) {
    if (!this._tabLabels.includes(tabName)) {
      throw new Error(`no tab with label '${tabName}'`);
    }
    const i = this._hiddenTabs.indexOf(tabName);
    if (i !== -1) {
      this._hiddenTabs = this._hiddenTabs.toSpliced(i, 1);
    }
  }

  // A tab clicked, or reached with the keyboard
  protected _activateTab(event: Event, i: number) {
    event.preventDefault();
    event.stopPropagation();
    this.selectedTab = i;
    // Only user activation moves focus; setting `selectedTab` from code doesn't.
    this._tabRefs[i].value?.focus();
  }

  // The toggle is the same button open and closed (render()), so focus simply
  // stays on it. (It used to be replaced on every toggle, so this moved focus
  // to the new button, or it would have dropped to the page body.)
  protected _onToggleClick() {
    this.open = !this.open;
    this.dispatchEvent(new CustomEvent(
      this.open ? 'open' : 'close', {bubbles: true, composed: true}));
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

  // One tab button. A hidden tab renders nothing (its ref is kept). Only the
  // selected tab is in the Tab order (roving tabindex); arrow keys reach the
  // others.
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

  // Take each panel's content nodes and remove the panel elements. render()
  // places the nodes in the tab panel sections, which moves them out of the
  // removed panels.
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
    // Now that there are tabs, each gets its activate promise
    this._initActivatePromises();

    if (this._panelEls[0]?.icon) {
      this._tabIcons = this._panelEls.map(panel => {
        if (panel.icon) return panel.icon;
        throw new Error(`panel '${panel.tabLabel}' icon missing`);
      });
    }

    this._panelEls.forEach(panel => {
      if (panel.hidden) this.hide(panel.tabLabel);
    });

    // Absorb now if every panel has rendered; otherwise when the last one
    // does. stopPropagation keeps the panels' firstupdate events from
    // bubbling out of the tabs.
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

  // ONE TEMPLATE, OPEN OR CLOSED (2026-12-21). The toggle is always the first
  // thing in .tablist-wrapper, so Lit keeps the same button for good. The tab
  // list and panels after it render once the tabs have first opened
  // (_hasOpened), and from then on stay, with the hidden attribute while
  // closed: out of sight and out of the accessibility tree, as when they
  // weren't rendered, but still on the page, so closing and opening move
  // nothing in or out. Closed, CSS drops the wrapper's box, so the toggle
  // stands alone as it always did.
  protected render() {
    return html`
      <div id="tabs-container" class=${this.open ? 'open' : ''}>
        <div class="tablist-wrapper">
          <button
            ${ref(this._toggleRef)}
            class="toggle"
            @click=${this._onToggleClick}
            aria-label=${this.openButtonAriaLabel}
            aria-expanded=${this.open}
            aria-controls=${this.open ? 'tablist tabpanels' : nothing}
          ></button>
          ${this._hasOpened ? html`
            <ul
              role="tablist"
              id="tablist"
              class="tablist"
              aria-label=${this.tabListAriaLabel}
              ?hidden=${!this.open}
            >
              ${this._tabLabels.map((tab, i) => this._renderTab(tab, i))}
            </ul>` : nothing}
        </div>
        ${this._hasOpened ? html`
          <div id="tabpanels" class="panels" ?hidden=${!this.open} ${ref(this._panelsWrapperRef)}>
            <!-- One section per tab. Unselected ones get .hidden (display:
                 none from styles.ts); a hidden tab's also gets the hidden
                 attribute. tabindex="0" lets keyboard users reach a panel
                 that has nothing focusable in it. -->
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
            <!-- A footer, under the tab panels and inside their frame
                 (children with slot="footer"); shown only while open -->
            <slot name="footer"></slot>
            <!-- Holds the <fizz-tab-panel> children until _absorbPanels()
                 moves their content into the sections above. It renders only
                 once the tabs have opened, so the panels are absorbed on
                 first open. -->
            <slot @slotchange=${this._onSlotChange}></slot>
          </div>` : nothing}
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
