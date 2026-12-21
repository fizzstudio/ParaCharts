import { type Unsubscribe } from '@lit-app/state';
import { type GatedElement } from '../components/render_gate';
import {
  html, css, PropertyValues,
  nothing
} from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { Logger, getLogger } from '@fizz/logger';
import { MessageDialog, FizzTabs, TabLabelMode } from '../ui';
import '../ui';
import { type ParaChart } from '../parachart/parachart';
import { ParaDialog, ParaComponent } from '../components';
import { SettingsManager } from '../state/settings_manager';
import { TabLabelStyle, ControlpanelConfig } from '../config/config_types';
import {
  DescriptionPanel, DataPanel, ColorsPanel, ChartPanel,
  AnnotationPanel, ControlsPanel
} from '.';
import { Popup } from '../view/popup';
// The text, caption, voice and Tour Guide dialogs live here, outside the
// tabs (see renderHostedDialogs)
import { TextDialog } from './dialogs/text_dialog';
import { CaptionDialog } from './dialogs/caption_dialog';
import { ChartStyleDialog } from './dialogs/style_dialog';
import { VoicesDialog } from './dialogs/voices_dialog';
import { GuideOptionsDialog } from './dialogs/guide_options_dialog';
import '.';

import tabDescriptionIcon from '../assets/tab-description-icon.svg';
import tabDataIcon from '../assets/tab-data-icon.svg';
import tabColorsIcon from '../assets/tab-colors-icon.svg';
import tabAudioIcon from '../assets/tab-audio-icon.svg';
import tabControlsIcon from '../assets/tab-controls-icon.svg';
import tabChartIcon from '../assets/tab-chart-icon.svg';
import tabAnalysisIcon from '../assets/tab-analysis-icon.svg';
import warningIcon from '../assets/warning-icon.svg?raw';
// The one check of popup.activation (see popup_activation.ts)
import { popupsOn } from '../view/popup_activation';

/** A Control Panel tab, by name */
export type ControlPanelTab =
  'captions' | 'notes' | 'data' | 'colors' | 'audio' | 'chart' | 'controls';

@customElement('para-control-panel')
export class ParaControlPanel extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-21 (the last one in the panel): it draws the tabs and
  // hosts the dialogs, from config (which tabs, their labels, plain tabs,
  // open by default), localized text, and its own @state (open or closed,
  // dataState). It used to render on every state change, so once per arrow
  // key, open or closed; the tabs and dialogs it draws render on their own.
  static rendersOnStateReads = true;

  // TAB ORDER: render() draws the tabs in this order, and activateTab() and
  // isTabActive() find a tab's position here, since <fizz-tabs> selects tabs
  // by position. To move a tab, move its name; nothing else depends on the
  // order. A tab the author hides keeps its place.
  private static readonly TAB_ORDER: readonly ControlPanelTab[] =
    ['captions', 'notes', 'data', 'colors', 'audio', 'chart', 'controls'];

  private log: Logger = getLogger("ParaControlPanel");
  @property() sparkBrailleData!: string;

  @state() dataState: 'initial' | 'pending' | 'complete' | 'error' = 'initial';
  @state() private _panelOpenOverride: boolean | null = null;

  private get _panelOpen(): boolean {
    return this._panelOpenOverride ?? this._paraState?.config?.controlPanel?.isControlPanelDefaultOpen ?? false;
  }

  // RENDERS PUT OFF WHILE HIDDEN (Control Panel performance, 2026-12-20).
  // The panel is a render gate root (lib/components/render_gate.ts): while
  // it's closed, the components inside it skip their renders
  // (ParaComponent.shouldUpdate()), except in an open dialog, and register
  // here with deferRender(). _renderDeferred() asks them all to render again
  // when that may have changed: the panel opening (updated()), or a dialog
  // opening (the 'overlayshow' listener in the constructor). Each checks the
  // gate again, so the ones still hidden just register again.

  /** Whether the panel is open (the render gate reads this) */
  get isOpen(): boolean {
    return this._panelOpen;
  }

  // The components whose renders were put off, to render when they show
  private _deferredRenders = new Set<GatedElement>();
  // Whether the panel was open at the last updated(), to notice it opening
  private _wasOpen = false;

  /** For the render gate: render `element` when the panel or a dialog opens */
  deferRender(element: GatedElement) {
    this._deferredRenders.add(element);
  }

  // Ask every component whose render was put off to render now. Copied
  // first: those still hidden add themselves back as they're checked.
  private _renderDeferred() {
    const elements = [...this._deferredRenders];
    this._deferredRenders.clear();
    for (const element of elements) element.requestUpdate();
  }

  constructor() {
    super();
    // A dialog in the panel opened (sent by <fizz-overlay>, lib/ui/dialog.ts;
    // it bubbles out of the shadow DOM to here): render what it shows. This
    // matters while the panel is closed, as when Preview caption keeps Text
    // Options up, or a hosted dialog opens from a shortcut.
    this.addEventListener('overlayshow', () => this._renderDeferred());
  }
  dataError?: unknown;
  paraChart!: ParaChart;

  protected _tabsRef = createRef<FizzTabs>();
  protected _descriptionPanelRef = createRef<DescriptionPanel>();
  protected _dataPanelRef = createRef<DataPanel>();
  protected _colorsPanelRef = createRef<ColorsPanel>();
  protected _chartPanelRef = createRef<ChartPanel>();
  protected _annotationPanelRef = createRef<AnnotationPanel>();
  protected _controlsPanelRef = createRef<ControlsPanel>();
  protected _dialogRef = createRef<ParaDialog>();
  protected _textDialogRef = createRef<TextDialog>();
  protected _captionDialogRef = createRef<CaptionDialog>();
  protected _styleDialogRef = createRef<ChartStyleDialog>();
  protected _voicesDialogRef = createRef<VoicesDialog>();
  protected _guideOptionsDialogRef = createRef<GuideOptionsDialog>();
  protected _msgDialogRef = createRef<MessageDialog>();
  // TEMP FIX (contrast badge): FizzTabs builds its tab buttons and absorbs its
  // panels lazily, on first open, and announces completion with a 'ready' event.
  // Its own _ready flag is protected, so track readiness here. Resolved in the
  // @ready handler on <fizz-tabs> in render(). See
  // _ignore/ai/claude/contrast-badge-open-report.md.
  protected _tabsReadyResolver!: () => void;
  protected _tabsReady = new Promise<void>(resolve => this._tabsReadyResolver = resolve);

  static styles = [
    css`
      * {
        font-family: "Trebuchet MS", Helvetica, sans-serif;
        font-size: var(--control-panel-font-size, 1rem);
      }
      /* --closed-panel-lift: how far the closed panel's toggle sits up inside
         the chart, from the chart's bottom; the contrast warning badge beside
         it is lifted by the same amount */
      #wrapper {
        position: relative;
        --closed-panel-lift: 10px;
      }
      fizz-tabs {
        --background: #eee;
        --summary-marker-font-weight: bold;
        --control-panel-icon-size: 1.1rem;
        --toggle-button-size: 1.5em;
        --contents-margin: 2px 0 0 0;
      }
      /* Closed, the panel is just its toggle, lifted up inside the bottom left
         of the chart, about level with the x axis labels: out of the layout
         (so #wrapper has no height), its bottom --closed-panel-lift above the
         wrapper's top, which is the chart's bottom. This was the panel's
         design; the rule was commented out in 2026-05 and later deleted as
         dead code, which left the toggle below the chart. */
      fizz-tabs.collapsed {
        border: 2px solid transparent;
        position: absolute;
        bottom: var(--closed-panel-lift);
        left: 4px;
      }

      fizz-tabs.expanded {
        border: 2px solid var(--theme-color);
        border-radius: 4px;
        --background: none;
        --control-panel-icon-color: ghostwhite;
        --summary-padding: 0 0.35rem;
        --summary-margin: -2px 0;
      }

      /* PLAIN TABS (controlPanel.isPlainTabs; Minimal mode turns it on): the
         open panel's tabs as plain text in the panel's text color, the
         selected one underlined, no tab bar, and a faint 1px frame instead
         of the theme-colored one. The panel's contents keep the theme
         colors. The --tab-* hooks are in tabs.ts. */
      fizz-tabs.expanded.plain {
        border: 1px solid color-mix(in srgb, currentColor 15%, transparent);
        --tablist-background: transparent;
        --tabs-border-color: transparent;
        --tab-text-color: currentColor;
        --tab-selected-text-color: currentColor;
        --tab-selected-background: transparent;
        --tab-selected-text-decoration: underline;
        /* The open panel the same as the tab row: no background of its own */
        --tab-panels-background: transparent;
        /* The toggle and panel icons, ghostwhite for the theme-colored tab
           bar, would vanish with none */
        --toggle-button-color: currentColor;
        --control-panel-icon-color: currentColor;
      }

      /* The closed toggle sits on the chart, so its icon takes the chart's
         toggle color, which is light in dark mode (ParaChart sets
         --toggle-color); the theme color could vanish on the dark background */
      fizz-tabs.collapsed {
        --toggle-button-closed-color: var(--toggle-color, var(--theme-color));
      }

    `,
    css`
      /* The toggle's icon, by edition: set by ParaChart (--toggle-icon,
         edition_theme.ts): the Fizz logo when Fizz-branded, else the page's
         --control-panel-icon or the circle-i. (It used to be the Fizz logo
         here, through unsafeCSS().) */
      fizz-tabs {
        --toggle-button-icon: var(--toggle-icon);
      }
    `,
    css`
      /* FIZZ CREDIT: the footer of the open panel, in the free edition only
         (chart.isFizzBranded): small, quiet, in the panel's own text */
      .fizz-credit {
        margin: 0.5rem 0.5rem 0.2rem 0.2rem;
        font-size: 0.8rem;
        text-align: end;
      }
      .fizz-credit a {
        color: var(--theme-color);
      }
      /* Read by screen readers, not shown */
      .fizz-credit .new-tab {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
      /* Beside the closed panel's toggle, lifted with it */
      .contrast-warning-badge {
        position: absolute;
        bottom: calc(var(--closed-panel-lift) + 1px);
        left: 1.9rem;
        width: 1.1rem;
        height: 1.3rem;
        display: inline-flex;
        align-items: center;
        padding: 0;
        border: none;
        background: none;
        cursor: pointer;
        color: orangered;
        user-select: none;
        z-index: 10;
      }
    `,
  ];

  get config() {
    return SettingsManager.getGroupLink<ControlpanelConfig>(
      this.managedSettingKeys[0], this._paraState.config);
  }

  get managedSettingKeys() {
    return ['controlPanel'];
  }

  get descriptionPanel() {
    return this._descriptionPanelRef.value!;
  }

  get dataPanel() {
    return this._dataPanelRef.value!;
  }

  get chartPanel() {
    return this._chartPanelRef.value!;
  }

  get annotationPanel() {
    return this._annotationPanelRef.value!;
  }

  get controlsPanel() {
    return this._controlsPanelRef.value!;
  }

  // get statusBar() {
  //   return this._descriptionPanelRef.value!.statusBar;
  // }

  get dialog() {
    return this._dialogRef.value!;
  }

  connectedCallback() {
    super.connectedCallback();
    //this._isOpen = this.settings.isControlPanelDefaultOpen;
    // The dialogs hosted here (renderHostedDialogs()), registered before
    // anything renders (SettingControlContainer explains why)
    for (const dialog of [TextDialog, CaptionDialog, VoicesDialog, GuideOptionsDialog, ChartStyleDialog]) {
      dialog.registerControls(this._paraState);
    }
    // (The toggle's hover popup listeners were added here, by a polling
    // loop; they're bindings on <fizz-tabs> in render() now. See
    // _toggleIn() for why.)
  }

  noticePosted(key: string, value: any, count: number) {
    if (key === 'setData') {
      this.dataUpdated();
    }
  }

  // THE TOGGLE'S HOVER POPUP ("Open the control panel" and the like): shown
  // when the pointer is over the open/close toggle, removed when it leaves
  // or the toggle is clicked.
  //
  // How it used to work, and why it changed (found in review, 2026-12-20):
  // addButtonListeners(), called from connectedCallback(), looked for the
  // toggle inside <fizz-tabs>' shadow DOM every 100 ms until it found it,
  // then added pointerenter, pointerleave, and click listeners to that
  // button. Three problems:
  // - The polling never stopped on its own: a panel taken off the page
  //   before it rendered polled forever, and stayed in memory; each
  //   connectedCallback() started another loop.
  // - <fizz-tabs> replaces the toggle button every time it opens or closes
  //   (it renders in a different place; lib/ui/tabs.ts). The click listener
  //   called addButtonListeners() again, but synchronously, before the tabs
  //   re-rendered, so it added a second set of listeners to the old button,
  //   about to be thrown away, and the new button got none.
  // - The panel also opens and closes the tabs by setting `tabs.open`
  //   (showPanel() and the like), which replaces the button too, with no
  //   click to re-add anything.
  //
  // So instead of listeners on whichever button exists, render() binds
  // pointerover, pointerout, and click once on <fizz-tabs> itself. Those
  // events bubble and are composed, so they reach <fizz-tabs> from inside its
  // shadow DOM; _toggleIn() checks whether one started on the toggle. That
  // works for every button the tabs ever render, with nothing to find, add,
  // or remove. (pointerover/pointerout stand in for pointerenter/
  // pointerleave, which don't bubble; the toggle has no child elements, so
  // over and out fire only on entering and leaving it.)
  //
  // Since 2026-12-21 <fizz-tabs> keeps one toggle button for good (tabs.ts);
  // this still works as it is, and doesn't depend on it.

  /** The open/close toggle, if this event started on it. */
  protected _toggleIn(event: Event): HTMLElement | undefined {
    const tabsShadow = this._tabsRef.value?.shadowRoot;
    return event.composedPath().find((el): el is HTMLElement =>
      el instanceof HTMLElement
      // Only <fizz-tabs>' own toggle, not a button with that class in a panel
      && el.getRootNode() === tabsShadow
      && el.localName === 'button' && el.classList.contains('toggle'));
  }

  protected _onTabsPointerOver(event: PointerEvent) {
    const toggle = this._toggleIn(event);
    if (!toggle) return;
    if (this._paraState.config.chart.isShowPopups
      // Popups on hover? (one shared check: popup_activation.ts)
      && popupsOn(this._paraState.config, 'onHover')
      && !this._paraState.config.ui.isTourGuideEnabled) {
      this.addPopup(this._panelOpen, toggle);
    }
  }

  protected _onTabsPointerOut(event: PointerEvent) {
    if (this._toggleIn(event)) {
      this.paraChart.paraView.paraState.removePopup(this.id);
    }
  }

  protected _onTabsClick(event: MouseEvent) {
    if (this._toggleIn(event)) {
      this.paraChart.paraView.paraState.removePopup(this.id);
    }
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
  }

  // Anything that needs to be done when data is updated, do here
  private dataUpdated(): void {
    this.dataState = 'complete';
  }

  settingDidChange(key: string, value: any) {
    const shortKey = key.match(/controlPanel\.(\w+)/)![1];
    const regex = /is(\w+)TabVisible/;
    const tabName = shortKey.match(regex)?.[1];
    if (tabName) {
      if (value) {
        this._tabsRef.value!.show(tabName);
      } else {
        this._tabsRef.value!.hide(tabName);
      }
    } else if (shortKey === 'isControlPanelDefaultOpen'
      || shortKey === 'tabLabelStyle'
      // Plain tabs are a class on <fizz-tabs>, set in render()
      || shortKey === 'isPlainTabs'
    ) {
      if (shortKey === 'isControlPanelDefaultOpen') {
        this._panelOpenOverride = value as boolean;
        this.paraChart.isControlPanelOpen = value as boolean;
      }
      this.requestUpdate();
    } else if (shortKey === 'isCaptionVisible') {
      // While the panel is closed, the caption moves out from it (visible)
      // or back into it (hidden); while it's open, the caption stays in the
      // Captions tab either way
      if (!this.paraChart.isControlPanelOpen) {
        if (value) {
          this.externalizeCaptionBox();
        } else {
          this._descriptionPanelRef.value!.internalizeCaptionBox();
        }
      }
      this._descriptionPanelRef.value!.requestUpdate();
    } else if (shortKey === 'isExplorationBarVisible') {
        this._descriptionPanelRef.value!.requestUpdate();
    } else if (shortKey === 'isSparkBrailleVisible') {
      this._dataPanelRef.value!.isSparkBrailleVisible = value;
    } else if (shortKey === 'isSparkBrailleControlVisible') {
      this._dataPanelRef.value!.requestUpdate();
    } else if (shortKey === 'isColorPaletteControlVisible'
      || shortKey === 'isCVDControlVisible'
    ) {
      this._colorsPanelRef.value!.requestUpdate();
    } else {
      return false;
    }
    return true;
  }

  protected updated(changedProperties: PropertyValues) {
    // Keep ParaChart's isControlPanelOpen, which the caption box reads, in
    // step with whether the panel is really open. ParaChart sets it from
    // isControlPanelDefaultOpen when it connects, but a manifest's settings
    // are applied without notifying observers, so a manifest that starts
    // the panel closed left it true while the panel was closed.
    if (this.paraChart && this.paraChart.isControlPanelOpen !== this._panelOpen) {
      this.paraChart.isControlPanelOpen = this._panelOpen;
    }
    // The panel just opened, however it opened (the toggle, a shortcut that
    // shows a tab, a setting): render what was put off while it was closed.
    // Checked here, not in the @open handler, because a changed setting can
    // open it without that event.
    if (this._panelOpen && !this._wasOpen) this._renderDeferred();
    this._wasOpen = this._panelOpen;
    if (changedProperties.has('dataState') && this.dataState === 'complete') {
      //this.todo.signalManager.signal('controlPanelDataLoadComplete');
      // Any panels that need updating in response to changed data should
      // do so here
      // this.annotationPanel.requestUpdate();
      this.descriptionPanel.requestUpdate();

      // if (!this._isReady) {
      //   this.isReady = true;
      //   //this.descriptionPanelRef.value!.initStatusBar();
      // }
    }
  }

  /** Select the tab named `tab`; settles once it's showing */
  activateTab(tab: ControlPanelTab): Promise<void> {
    const i = ParaControlPanel.TAB_ORDER.indexOf(tab);
    this._tabsRef.value!.selectedTab = i;
    return this._tabsRef.value!.activatePromise(i)!;
  }

  /** Whether the tab named `tab` is the one selected */
  isTabActive(tab: ControlPanelTab): boolean {
    return this._tabsRef.value!.selectedTab === ParaControlPanel.TAB_ORDER.indexOf(tab);
  }

  // The name of the tab selected now
  private get _selectedTab(): ControlPanelTab {
    return ParaControlPanel.TAB_ORDER[this._tabsRef.value!.selectedTab];
  }

  externalizeCaptionBox() {
    this.after(this.paraChart.captionBox);
  }

  onFocus() {
    this._descriptionPanelRef.value!.clearStatusBar();
    //this.srb.render(this.currentSeriesSummary());
  }

  showHelpDialog(){
    return this._controlsPanelRef.value!.showHelpDialog();
  }

  async openColorPrefsViaAlert() {
    const tabs = this._tabsRef.value!;
    if (!this._panelOpen) {
      tabs.open = true;
      tabs.dispatchEvent(new CustomEvent('open', { bubbles: true, composed: true }));
      await this.updateComplete;
    }
    // TEMP FIX (contrast badge): this.updateComplete only covers the control
    // panel. On first open, FizzTabs needs more render passes before its tab
    // buttons exist; setting selectedTab before then throws in its setter
    // (_tabRefs[i].value.focus()). Wait for 'ready', then for the tabs to render.
    await this._tabsReady;
    await tabs.updateComplete;
    tabs.selectedTab = ParaControlPanel.TAB_ORDER.indexOf('colors');
    // TEMP FIX (contrast badge): when the panel is closed, FizzTabs doesn't render
    // the sections holding the absorbed panel content, so the dialog is detached.
    // Wait for the tabs (not just this element) to render it before showing it.
    // (Since 2026-12-21 that's only before the panel's first open: after it,
    // the tabs keep their panels on the page, hidden, while closed: tabs.ts.)
    await tabs.updateComplete;
    this._colorsPanelRef.value!.showColorPrefsDialog();
  }

  // NO SHORTCUTS WHILE TYPING: true if the key event comes from an element
  // that uses keys itself: a textarea, a select, an editable element, or an
  // input other than a checkbox, radio or button. The event is retargeted at
  // each shadow boundary, so its origin is the first item of its composed
  // path, not event.target.
  static isEditingKeyEvent(event: KeyboardEvent): boolean {
    const path = event.composedPath();
    // The SparkBraille strip is a contenteditable textbox, but nobody types
    // in it (it blocks every key but the arrows); its keys drive the chart.
    if (path.some(el => el instanceof HTMLElement && el.localName === 'fizz-sparkbraille')) {
      return false;
    }
    const origin = path[0];
    if (!(origin instanceof HTMLElement)) return false;
    if (origin.isContentEditable) return true;
    if (origin instanceof HTMLTextAreaElement || origin instanceof HTMLSelectElement) return true;
    if (origin instanceof HTMLInputElement) {
      return !['checkbox', 'radio', 'button', 'submit', 'reset', 'image', 'color', 'file']
        .includes(origin.type);
    }
    return false;
  }

  // Open the panel if it's closed, switch to the tab named `tab`, and let
  // the tabs render its content, so a control in it can be used or focused
  private async _showTab(tab: ControlPanelTab) {
    const tabs = this._tabsRef.value!;
    if (!this._panelOpen) {
      // Setting `open` doesn't send the event the panel's own toggle sends;
      // sending it runs the @open handler in render() (marks the panel open,
      // moves the caption inside)
      tabs.open = true;
      tabs.dispatchEvent(new CustomEvent('open', { bubbles: true, composed: true }));
      await this.updateComplete;
    }
    // On first open the tab buttons don't exist until 'ready' (see the TEMP
    // FIX in openColorPrefsViaAlert())
    await this._tabsReady;
    await tabs.updateComplete;
    await this.activateTab(tab);
    // As in openColorPrefsViaAlert(): let the tabs render the panel content
    await tabs.updateComplete;
  }

  /**
   * Open the panel if it's closed and switch to the Captions tab, where the
   * caption is.
   */
  async showDescriptionTab() {
    await this._showTab('captions');
  }

  // Open the panel if it's closed and switch to the Notes tab. Does nothing
  // if the author has hidden that tab.
  async showAnnotationsTab() {
    if (!this.config.isAnnotationsTabVisible) return;
    await this._showTab('notes');
  }

  /**
   * The toggleSparkBraille key (B) and ParaAPI action. When SparkBraille is
   * off, open the panel if it's closed, switch to the Data tab, and turn
   * SparkBraille on, focused; when it's on, turn it off. Does nothing if the
   * author has hidden the Data tab or the SparkBraille control.
   */
  async toggleSparkBraille() {
    if (!this.config.isDataTabVisible || !this.config.isSparkBrailleControlVisible) return;
    const dataPanel = this._dataPanelRef.value!;
    if (dataPanel.isSparkBrailleVisible) {
      dataPanel.setSparkBrailleVisible(false);
      return;
    }
    await this._showTab('data');
    await dataPanel.updateComplete;
    dataPanel.setSparkBrailleVisible(true);
  }

  // PREVIEW CAPTION: close the Control Panel, so just the chart, its caption
  // and the dialog that asked (Text Options or Captions & Descriptions
  // Options) show. Closing moves the caption outside the panel only when
  // controlPanel.isCaptionVisible is on (the default); when it's off,
  // closing would hide the caption, so the
  // Captions tab is shown instead. Closes the same way the fizz-tabs
  // toggle does: open = false, then its 'close' event, which the @close
  // handler below uses to move the caption out.
  async previewCaption() {
    if (!this.config.isCaptionVisible) {
      return this.showDescriptionTab();
    }
    if (this._panelOpen) {
      const tabs = this._tabsRef.value!;
      tabs.open = false;
      tabs.dispatchEvent(new CustomEvent('close', { bubbles: true, composed: true }));
      await this.updateComplete;
    }
  }

  // The toggle's tooltip: a chart popup, so it's drawn in the chart's SVG.
  // For the box shapes, at fixed offsets from the chart's bottom left, made
  // for the box with an arrow pointing down at the toggle. For the 'text'
  // shape, placed from where the toggle (`anchor`) actually is: its left
  // edge at the toggle's left edge, and its bottom at the chart's bottom
  // edge, which is just above the toggle (the SVG can't draw below its own
  // edge).
  addPopup(isOpen: boolean, anchor?: Element) {
    let paraview = this.paraChart.paraView
    let text = isOpen ? "Close control panel" : "Customize settings"
    const near = this.paraChart.paraState.config.popup.shape === 'text' && anchor
      ? this._chartPointAbove(anchor)
      : null;
    if (near) {
      const popup = new Popup(paraview,
        { text, x: near.x, y: near.y, margin: 0, id: this.id, type: "controlPanelIcon", inbounds: true },
        {});
      // A popup centers itself on its x; move it so its left edge is the
      // toggle's (the box is drawn at the grid's x, so both move)
      const shift = near.left - popup.grid.x;
      popup.grid.x += shift;
      popup.box.x += shift;
      // A hover popup, as below (owners: popup_store.ts)
      paraview.paraState.popupStore.add('hover', popup);
      return;
    }
    let y = paraview.documentView!.height! - 70
    let x = 0 - this.paraChart.paraView.documentView!.chartLayers.x
    let popup = new Popup(paraview,
      {
        text: text,
        x: x,
        y: y + (isOpen ? 26.4 : 0),
        id: this.id,
        type: "controlPanelIcon",
        fill: "hsl(0, 0%, 0%)",
        inbounds: true
      },
      {
        fill: "hsl(0, 0%, 100%)",
        shape: "boxWithArrow"
      })
    // A tooltip is a hover popup (owners: popup_store.ts). A second
    // hover before this popup is removed replaces it rather than stacking
    // a copy.
    paraview.paraState.popupStore.add('hover', popup)
  }

  // Where `element`'s center and left edge would be, horizontally, in the
  // chart's plot coordinates (the popups'), and the chart's bottom edge, or
  // the element's top if that's higher. Screen to SVG with the frame's screen
  // transform, as the pointer manager does, then less the padding and the
  // plot's offset. Null if the chart isn't drawn yet.
  protected _chartPointAbove(element: Element): { x: number, y: number, left: number } | null {
    const paraview = this.paraChart.paraView;
    const documentView = paraview.documentView;
    const toChart = paraview.frame?.getScreenCTM()?.inverse();
    if (!documentView || !paraview.root || !toChart) return null;
    const box = element.getBoundingClientRect();
    const chartBottom = paraview.root.getBoundingClientRect().bottom;
    const screen = paraview.root.createSVGPoint();
    screen.x = box.left + box.width / 2;
    screen.y = Math.min(box.top, chartBottom);
    const point = screen.matrixTransform(toChart);
    screen.x = box.left;
    const leftPoint = screen.matrixTransform(toChart);
    const offsetX = documentView.padding.left + documentView.chartLayers.x;
    return {
      x: point.x - offsetX,
      y: point.y - documentView.padding.top - documentView.chartLayers.y,
      left: leftPoint.x - offsetX,
    };
  }

  // FIZZ CREDIT: "ParaCharts from Fizz Studio", linking to Fizz Studio, at
  // the foot of the open panel, inside its frame (the tabs' footer slot, so
  // it's part of the panel, not the host page), only in the free edition
  // (chart.isFizzBranded, edition_theme.ts). Otherwise it isn't rendered at
  // all, so no one sees or hears it. It opens in a new tab, so the reader doesn't leave the page the
  // chart is on, and says so to screen readers.
  protected _renderFizzCredit() {
    if (!this._panelOpen || !this._paraState.config.chart.isFizzBranded) return nothing;
    const l10n = this._globalState.l10n;
    return html`
      <p class="fizz-credit" slot="footer">
        <a href="https://fizz.studio" target="_blank" rel="noopener">${l10n.localize('cpanel.footer.credit')}<span
          class="new-tab"> ${l10n.localize('cpanel.footer.new_tab')}</span></a>
      </p>`;
  }

  render() {
    const description = this._globalState.l10n?.localize('cpanel.tabs.description.title') ?? '';
    const deetsState = this._panelOpen ? 'expanded' : 'collapsed';

    const tabBarStyle = {
      //['--background-selected']: 'white'
      //['--title-font-size']: '1rem',
      ['--title-font-size']: '0.95rem',
      marginLeft: '0.25rem'
    };
    const tabLabelModes: {[labelStyle in TabLabelStyle]: TabLabelMode} = {
      icon: 'icons',
      iconLabel: 'icons-labels',
      label: 'labels'
    };
    // @keydown=${(event: KeyboardEvent) => {
    //   this.todo.canvas.handleKeyEvent(new KeyboardEvent('keydown', {
    //     key: event.key,
    //     code: event.code,
    //     location: event.location,
    //     repeat: event.repeat,
    //     isComposing: event.isComposing,
    //     ctrlKey: event.ctrlKey,
    //     shiftKey: event.shiftKey,
    //     altKey: event.altKey,
    //     metaKey: event.metaKey
    //   }));
    // }}
    return html`
      <div id="wrapper">
        <!-- With plain tabs on, the class 'plain' too (CSS: fizz-tabs.expanded.plain) -->
        <fizz-tabs
          ${ref(this._tabsRef)}
          ?open=${this.config.isControlPanelDefaultOpen}
          class=${deetsState + (this.config.isPlainTabs ? ' plain' : '')}
          tablabelmode=${tabLabelModes[this.config.tabLabelStyle]}
		      openbuttonarialabel="ParaCharts control panel"
          style="--tab-text-transform: capitalize"
          @pointerover=${(event: PointerEvent) => this._onTabsPointerOver(event)}
          @pointerout=${(event: PointerEvent) => this._onTabsPointerOut(event)}
          @click=${(event: MouseEvent) => this._onTabsClick(event)}
          @keydown=${(event: KeyboardEvent) => {
            // Keys typed into a text field (an annotation's textarea, a width
            // box...) or used to operate a slider or dropdown aren't chart
            // shortcuts
            if (ParaControlPanel.isEditingKeyEvent(event)) return;
            this.paraChart.paraView.controller.handleKeyEvent(new KeyboardEvent('keydown', {
              key: event.key,
              code: event.code,
              location: event.location,
              repeat: event.repeat,
              isComposing: event.isComposing,
              ctrlKey: event.ctrlKey,
              shiftKey: event.shiftKey,
              altKey: event.altKey,
              metaKey: event.metaKey
            }));
          }}
          @open=${
            () => {
              this.paraChart.isControlPanelOpen = true;
              this._panelOpenOverride = true;
              // The caption always shows in the panel while it's open; it
              // was outside, under the chart, if it's visible
              if (this.config.isCaptionVisible) {
                this._descriptionPanelRef.value!.internalizeCaptionBox();
              }
            }
          }
          @close=${
            () => {
              this.paraChart.isControlPanelOpen = false;
              this._panelOpenOverride = false;
              // Visible: the caption moves out, under the chart; else it
              // stays in the closed panel, out of sight
              if (this.config.isCaptionVisible) {
                this.externalizeCaptionBox();
              }
            }
          }
          @invalidvalue=${(e: CustomEvent) => this._msgDialogRef.value!.show(e.detail)}
          @ready=${(e: Event) => {
            // TEMP FIX (contrast badge): mark the tabs ready for
            // openColorPrefsViaAlert(). 'ready' bubbles, so ignore any that
            // come from descendants rather than <fizz-tabs> itself.
            if (e.target === this._tabsRef.value) {
              this._tabsReadyResolver();
            }
            // this.log.info('fizz-tab-details ready; focusing data layer');
            // if (this.todo.canvas.documentView) {
            //   this.todo.canvas.documentView.chartLayers.dataLayer.focus();
            // }
            //this.isReady = true;
          }}
        >
          <!-- One tab per name, in TAB_ORDER's order (see _renderTab()) -->
          ${ParaControlPanel.TAB_ORDER.map(tab => this._renderTab(tab))}
          <!-- In the tabs' footer slot, inside the panel's frame -->
          ${this._renderFizzCredit()}
        </fizz-tabs>
        ${!this._panelOpen && this._paraState.colorContrastWarnings.length > 0 ? html`
          <button
            class="contrast-warning-badge"
            title="Color contrast issues detected — click to review"
            aria-label="Color contrast issues detected"
            @click=${() => this.openColorPrefsViaAlert()}
          >${unsafeSVG(warningIcon)}</button>
        ` : nothing}
      </div>
      ${this.renderDialog()}
      ${this.renderHostedDialogs()}
    `;
  }

  // One tab: its label, icon, whether the author hides it, and its panel
  private _renderTab(tab: ControlPanelTab) {
    switch (tab) {
      case 'captions':
        return html`
          <fizz-tab-panel
            tablabel=${this._globalState.l10n.localize('cpanel.tabs.description.title')}
            icon=${tabDescriptionIcon}
          >
            <para-description-panel
              ${ref(this._descriptionPanelRef)}
              .controlPanel=${this}
            ></para-description-panel>
          </fizz-tab-panel>
        `;
      case 'notes':
        return html`
          <fizz-tab-panel
            tablabel=${this._globalState.l10n.localize('cpanel.tabs.annotations.title')}
            icon=${tabAnalysisIcon}
            ?hidden=${!this.config.isAnnotationsTabVisible}
          >
            <para-annotation-panel
              ${ref(this._annotationPanelRef)}
              .controlPanel=${this}
            ></para-annotation-panel>
          </fizz-tab-panel>
        `;
      case 'data':
        return html`
          <fizz-tab-panel
            tablabel=${this._globalState.l10n.localize('cpanel.tabs.data.title')}
            icon=${tabDataIcon}
            ?hidden=${!this.config.isDataTabVisible}
          >
            <para-data-panel
              ${ref(this._dataPanelRef)}
              .controlPanel=${this}
              .sparkBrailleData=${this.sparkBrailleData}
              .isSparkBrailleVisible=${this.config.isSparkBrailleVisible}
            ></para-data-panel>
          </fizz-tab-panel>
        `;
      case 'colors':
        return html`
          <fizz-tab-panel
            tablabel=${this._globalState.l10n.localize('cpanel.tabs.colors.title')}
            icon=${tabColorsIcon}
            ?hidden=${!this.config.isColorsTabVisible}
          >
            <para-colors-panel
              ${ref(this._colorsPanelRef)}
              .controlPanel=${this}
            ></para-colors-panel>
          </fizz-tab-panel>
        `;
      case 'audio':
        return html`
          <fizz-tab-panel
            tablabel=${this._globalState.l10n.localize('cpanel.tabs.audio.title')}
            icon=${tabAudioIcon}
            ?hidden=${!this.config.isAudioTabVisible}
          >
            <para-audio-panel
              .controlPanel=${this}
            ></para-audio-panel>
          </fizz-tab-panel>
        `;
      case 'chart':
        return html`
          <fizz-tab-panel
            tablabel=${this._globalState.l10n.localize('cpanel.tabs.chart.title')}
            icon=${tabChartIcon}
            ?hidden=${!this.config.isChartTabVisible}
          >
            <para-chart-panel
              ${ref(this._chartPanelRef)}
              .controlPanel=${this}
            ></para-chart-panel>
          </fizz-tab-panel>
        `;
      case 'controls':
        return html`
          <fizz-tab-panel
            tablabel=${this._globalState.l10n.localize('cpanel.tabs.controls.title')}
            icon=${tabControlsIcon}
            ?hidden=${!this.config.isControlsTabVisible}
          >
            <para-controls-panel
              ${ref(this._controlsPanelRef)}
              .controlPanel=${this}
            ></para-controls-panel>
          </fizz-tab-panel>
        `;
    }
  }

  // Text Options, Captions & Descriptions Options, Voice Settings, Tour
  // Guide Options, and the Chart Style dialog.
  // A dialog inside a tab panel is hidden whenever another tab is shown
  // (fizz-tabs hides inactive panels with display: none), or when the panel
  // closes, so these live here, where they stay on screen whatever tab is
  // showing, and through Preview caption, which closes the panel. The Chart
  // and Audio tabs open them through the show*Dialog() methods below.
  private renderHostedDialogs() {
    return html`
      <para-text-dialog
        ${ref(this._textDialogRef)}
        id="text-dialog"
        .globalState=${this._globalState}
        @preview-caption=${() => this.previewCaption()}
      ></para-text-dialog>
      <para-caption-dialog
        ${ref(this._captionDialogRef)}
        id="caption-dialog"
        .globalState=${this._globalState}
        @preview-caption=${() => this.previewCaption()}
        @show-text-dialog=${() => this.showTextDialog()}
      ></para-caption-dialog>
      <!-- VOICE SELECTION: .parachart gives the dialog the chart's Voicing,
           for the voice preview and the speech language -->
      <para-voices-dialog
        ${ref(this._voicesDialogRef)}
        id="voices-dialog"
        .globalState=${this._globalState}
        .parachart=${this.paraChart}
      ></para-voices-dialog>
      <para-guide-options-dialog
        ${ref(this._guideOptionsDialogRef)}
        id="guide-options-dialog"
        .globalState=${this._globalState}
      ></para-guide-options-dialog>
      <!-- CHART STYLE: hosted here, not on the Chart tab, since its Open
           buttons switch tabs to open other tabs' dialogs over it -->
      <para-style-dialog
        ${ref(this._styleDialogRef)}
        id="style-dialog"
        .globalState=${this._globalState}
        .controlPanel=${this}
      ></para-style-dialog>
    `;
  }

  // Open the dialogs above, for the Chart and Audio tabs' buttons and
  // gears, and the Chart Style dialog's Open buttons. Each returns the dialog's show() promise, or undefined if the
  // dialog hasn't rendered yet.
  showTextDialog() {
    return this._textDialogRef.value?.show();
  }

  showCaptionDialog() {
    return this._captionDialogRef.value?.show();
  }

  showVoicesDialog() {
    return this._voicesDialogRef.value?.show();
  }

  showGuideOptionsDialog() {
    return this._guideOptionsDialogRef.value?.show();
  }

  // The Chart Style dialog (style_dialog.ts), from the Chart tab's style gear
  showStyleDialog() {
    return this._styleDialogRef.value?.show();
  }

  // THE CHART STYLE DIALOG: the options dialogs its Open buttons open,
  // by name, and the tab each is in. Text Options and Captions &
  // Descriptions Options are hosted here instead, so they're not listed.
  private static readonly SETTINGS_DIALOG_TABS: Record<string, ControlPanelTab> = {
    highlight: 'colors', colorPrefs: 'colors',
    chartType: 'chart', symbols: 'chart', axes: 'chart', spacing: 'chart',
    popup: 'chart',
    controlPanel: 'controls',
  };

  // The tab panel that holds the dialog named `id`, which opens it
  // (hasDialog(), showDialog() on the Colors, Chart and Controls panels)
  private _settingsDialogPanel(id: string) {
    const tab = ParaControlPanel.SETTINGS_DIALOG_TABS[id];
    return tab === 'colors' ? this._colorsPanelRef.value
      : tab === 'chart' ? this._chartPanelRef.value
      : tab === 'controls' ? this._controlsPanelRef.value
      : undefined;
  }

  /** Whether this chart has the options dialog named `id` */
  hasSettingsDialog(id: string): boolean {
    if (id === 'text' || id === 'caption') return true;
    // Not on a tab the page hides
    const tab = ParaControlPanel.SETTINGS_DIALOG_TABS[id];
    const isTabShown = tab === 'colors' ? this.config.isColorsTabVisible
      : tab === 'chart' ? this.config.isChartTabVisible
      : tab === 'controls' ? this.config.isControlsTabVisible
      : false;
    return isTabShown && !!this._settingsDialogPanel(id)?.hasDialog(id);
  }

  /**
   * Open the options dialog named `id` over the Chart Style dialog, with the
   * controls for `highlight` (setting paths) highlighted
   * (ParaState.highlightedSettings). A tab's dialog shows only while its
   * tab does, so that tab is shown meanwhile, and the one before put back
   * when the dialog closes; the highlights go then too.
   */
  async openSettingsDialog(id: string, highlight: readonly string[]): Promise<void> {
    const paraState = this._paraState;
    // Reactive: the dialogs re-render with these controls highlighted
    // (settings_controls.ts, dialogLayoutStyles)
    paraState.highlightedSettings = new Set(highlight);
    // While it shows, a change goes into the reader's own style, if that's
    // the chart style (ParaState.writeBackToOverlay())
    paraState.isEditingStyle = true;
    const tabs = this._tabsRef.value!;
    const previousTab = this._selectedTab;
    try {
      // Each show() settles when its dialog closes
      if (id === 'text') {
        await this.showTextDialog();
      } else if (id === 'caption') {
        await this.showCaptionDialog();
      } else {
        const tab = ParaControlPanel.SETTINGS_DIALOG_TABS[id];
        if (tab === undefined) return;
        // Show the dialog's tab first, and let it render, so the dialog
        // isn't inside a hidden panel
        if (tab !== previousTab) await this.activateTab(tab);
        await tabs.updateComplete;
        await this._settingsDialogPanel(id)?.showDialog(id);
      }
    } finally {
      paraState.isEditingStyle = false;
      paraState.highlightedSettings = new Set();
      if (this._selectedTab !== previousTab) await this.activateTab(previousTab);
    }
  }

  private renderDialog() {
    return html`
      <para-dialog
        ${ref(this._dialogRef)}
        id="generic-dialog"
      ></para-dialog>
      <fizz-msg-dialog
        ${ref(this._msgDialogRef)}
      ></fizz-msg-dialog>
    `;
  }

  private renderTabDebug() {
    return html`
      <fizz-tab-panel tablabel="Debug">
        <div class="tab-content">
          <div
            class="setting-views"
          >
          </div>
        </div>
      </fizz-tab-panel>
    `;
  }

  private getJsonStr( json: object, isWrapped?: boolean, indents?: number ) {
    if (isWrapped) {
      return `
        <pre><code>${JSON.stringify(json, null, indents)}
        </code></pre>
      `;
    }
    else {
      return JSON.stringify(json, null, indents);
    }
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-control-panel': ParaControlPanel;
  }
}
