/* ParaCharts: ParaView Chart Views
Copyright (C) 2025 Fizz Studio

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.*/

import { PropertyValueMap, SVGTemplateResult, TemplateResult, css, html, nothing, render, svg } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { type Ref, ref, createRef } from 'lit/directives/ref.js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { Unsubscribe } from '@lit-app/state';
import { Logger, getLogger } from '@fizz/logger';
import { type ChartType, isPastryType, strToId } from '@fizz/chartsignal-internal';
import { PointerEventManager } from './pointermanager';
import { type ParaChart } from '../parachart/parachart';
import { ParaComponent, type AriaLive } from '../components';
import { type HotkeyEvent } from '../state';
import { AvailableActions } from '../state/action_map';
import { UserPreferenceManager } from '../state/preference_manager';
import { ConfigSetting, ViewBox, type ConfigGroup } from '../config/config_types';
import { defaultConfig } from '../config/config_defaults';
import { applyDyslexiaMode, type ModeSavedValue } from '../state/dyslexia_mode';
// Minimal mode, and saving a change made while it's on as its own value
import { applyMinimalMode, minimalWriteBack } from '../state/minimal_mode';
import { SettingsManager } from '../state/settings_manager';
import { primaryFamily } from '../common/fonts';
// Whether focus is on something inside the chart, which its visited
// highlight shows (Minimal mode's chart outline steps aside then)
import { isFocusInsideChart } from '../view/layers/focus/focus_layer';
// The axis gray and the gridlines' color, set as CSS variables (_rootStyles())
import { axisLineColor, gridColor } from '../view/axis_colors';
// The gridline widths, at rest and on hover ('0 2')
import { parseStrokeWidths } from '../view/axis/tick_indices';
import { type View } from '../view/base_view';
import { DocumentView } from '../view/document_view';
import { type ViewContext } from '../view/view_context';
import { loopParaviewRefresh, fixed, SVGNS } from '../common';
import { ParaViewController } from '.';
import { CSS_DPI, MM_PER_INCH, PAPER_INFO } from '../common/paper';

/**
 * Data provided for the on focus callback
 */
export type c2mCallbackType = {
  slice: string;
  index: number;
  //point: SupportedDataPointType;
};

const BRAILLE_FONT_SIZE_PT = 36;

export interface SVGView {
  x: number;
  y: number;
  width: number;
  height: number;
}

// DYSLEXIA MODE: the crosshair it starts, where the user hasn't changed
// these (ParaView._showDyslexiaCrosshair())
const DYSLEXIA_CROSSHAIR = { target: 'closestDatapoint', width: 2.5 } as const;

@customElement('para-view')
export class ParaView extends ParaComponent implements ViewContext {
  paraChart!: ParaChart;

  @property() type: ChartType = 'bar';
  @property({ type: Boolean }) scalable = false;
  @property() chartTitle?: string;
  @property() xAxisLabel?: string;
  @property() yAxisLabel?: string;
  @property() contrastLevel: number = 1;
  @property({ type: Boolean }) disableFocus = false;
  protected _ariaLiveRegionRef = createRef<AriaLive>();
  protected _controller!: ParaViewController;
  protected _viewBox!: ViewBox;
  protected _prevFocusLeaf?: View;
  protected _rootRef = createRef<SVGSVGElement>();
  protected _defsRef = createRef<SVGGElement>();
  protected _frameRef = createRef<SVGRectElement>();
  protected _dataspaceRef = createRef<SVGGElement>();
  protected _documentView?: DocumentView;
  protected _containerRef = createRef<HTMLDivElement>();
  private loadingMessageRectRef = createRef<SVGTextElement>();
  private loadingMessageTextRef = createRef<SVGTextElement>();
  protected _registeredPatternKeys: string[] = [];
  protected log: Logger = getLogger("ParaView");
  clipWidth: number = 1

  @state() private loadingMessageStyles: { [key: string]: any } = {
    display: 'none'
  };
  protected _chartRefs: Map<string, Ref<any>> = new Map();
  protected _fileSavePlaceholderRef = createRef<HTMLElement>();
  protected _pointerEventManager: PointerEventManager | null = null;
  // protected _hotkeyActions!: HotkeyActions;
  @state() protected _defs: { [key: string]: TemplateResult } = {};
  @state() protected _isFullscreen = false;
  protected _hotkeyListener: (e: HotkeyEvent) => void;
  protected _storeChangeUnsub!: Unsubscribe;
  // Stops _reapplyModes() running on config rebuilds
  protected _configResetUnsub?: () => void;

  protected _modeSaved = new Map<string, any>();
  // Saves the user's preferences on the device and restores them; created
  // in connectedCallback(), and shared through paraState.preferences
  protected _preferenceManager!: UserPreferenceManager;
  protected _jimReadyPromise: Promise<void>;
  protected _jimReadyResolver!: (() => void);
  protected _jimReadyRejector!: (() => void);
  @state() protected _svgViews = new Map<string, SVGView>();
  protected _viewRegistry = new Map<string, View>();
  protected _tourGuideNoSelfVoicing = false;
  protected _tourGuideSelfVoicingState = false;


  static styles = [
    //styles,
    css`
      #frame {
        fill: var(--background-color);
        stroke: none;
      }
      #frame.pending {
        fill: lightgray;
      }
      #frame.explainer {
        fill: aliceblue;
        stroke: cornflowerblue;
        stroke-width: 40;
      }
      #content {
        fill: white;
      }
      #content.explainer {
        fill: aliceblue;
      }
      .darkmode #frame, .darkmode #content {
        fill: var(--background-color);
      }
      .darkmode {
        --axis-line-color: ghostwhite;
        --label-color: ghostwhite;
        --background-color: black;
      }
      svg.canvas {
        width: var(--chart-width);
        height: var(--chart-height);
        /* FONT UNIFICATION (Plan A): chart text family, set on para-chart's
           :host (parachart.ts); was an inline style from _rootStyle() */
        font-family: var(--chart-font-family);
        /* TEXT OPTIONS: the chart's letter and word spacing (parachart.ts);
           labels are measured as drawn, so DocumentView rebuilds on a
           change */
        letter-spacing: var(--chart-letter-spacing);
        word-spacing: var(--chart-word-spacing);
      }
      svg.scalable {
        width: 100%;
      }
      #loading-message {
        fill: black;
      }
      #loading-message text {
        fill: white;
      }
      [role="graphics-document"] {
        cursor: var(--chart-cursor);
      }
      #chart-layers {
        cursor: var(--data-cursor);
      }
      /* Gridlines in their own color and opacity (grid.color, grid.opacity,
         set as variables in _rootStyles()): by default the axis lines' gray
         at 0.2 */
      .grid-horiz {
        stroke: var(--grid-color);
        opacity: var(--grid-opacity);
      }
      .grid-vert {
        stroke: var(--grid-color);
        opacity: var(--grid-opacity);
      }
      .grid-zero {
        opacity: 0.6;
        stroke-width: 2;
      }
      .tick {
        stroke: var(--label-color);
        stroke-linecap: round;
      }
      .chart-title {
        font-size: calc(var(--chart-title-font-size)*var(--chart-font-scale));
      }
      .chart-subtitle {
        font-size: calc(var(--chart-subtitle-font-size)*var(--chart-font-scale));
      }
      .axis-title-horiz {
        font-size: calc(var(--horiz-axis-title-font-size)*var(--chart-font-scale));
      }
      .axis-title-vert {
        font-size: calc(var(--vert-axis-title-font-size)*var(--chart-font-scale));
      }
      .direct-label {
        font-size: calc(var(--direct-label-font-size)*var(--chart-font-scale));
      }
      .legend-label {
        font-size: calc(var(--legend-label-font-size)*var(--chart-font-scale));
      }
      .label {
        fill: var(--label-color);
        stroke: none;
      }
      .label.tactile {
        font-size: ${BRAILLE_FONT_SIZE_PT}pt;
      }
      .tactile-braille-run {
        fill: #b3b3b3;
      }
      .tactile-latin-run {
        fill: #000;
      }
      .label-bg {
        fill: lightgray;
      }
      .label-highlight {
        stroke: red;
        stroke-width: 2;
        fill: none;
      }
      .view-highlight-fg {
        stroke: burlywood;
        stroke-width: 2;
        fill: none;
      }
      .view-highlight-bg {
        stroke: none;
        fill: cornsilk;
        opacity: 0.5;
      }
      .tick-label-horiz {
        font-size: calc(var(--horiz-axis-tick-label-font-size)*var(--chart-font-scale));
      }
      .tick-label-vert {
        font-size: calc(var(--vert-axis-tick-label-font-size)*var(--chart-font-scale));
      }
      .bar-label {
        font-size: calc(var(--bar-label-font-size)*var(--chart-font-scale));
        fill: white;
      }
      .bar-total-label {
        font-size: calc(var(--bar-label-font-size)*var(--chart-font-scale));
      }
      .column-label {
        font-size: calc(var(--column-label-font-size)*var(--chart-font-scale));
        fill: white;
      }
      .column-total-label {
        font-size: calc(var(--column-label-font-size)*var(--chart-font-scale));
                background-color: red;
      }
      .waterfall-label {
        font-size: calc(var(--waterfall-label-font-size)*var(--chart-font-scale));
      }
      .pastry-inside-label {
      }
      .pastry-outside-label-leader {
        fill: none;
        stroke-width: 2;
      }
      .pastry-slice {
        stroke: white;
        stroke-width: 2;
      }
      /* Leader lines from direct labels: type.line.leaderLineWidth, or 6
         in low-vision mode (--leader-line-width, set by ParaChart) */
      .label-leader {
        stroke-width: var(--leader-line-width, 2);
      }
      #vert-axis-line {
        fill: none;
        stroke: var(--axis-line-color);
        stroke-width: 2px;
        stroke-linecap: round;
      }
      #horiz-axis-line {
        fill: none;
        stroke: var(--axis-line-color);
        opacity: 1;
        stroke-width: 2px;
        stroke-linecap: round;
      }
      rect#data-backdrop {
        stroke: none;
        fill: none; /*lightgoldenrodyellow;*/
        /*opacity: 0.5;*/
        pointer-events: all;
      }
      /* Palette CSS custom properties — default (diva) values.
       * Overridden at runtime by Colors.paletteVars() injected onto the SVG
       * root element, so any palette (including author-defined) works. */
      :host {
        --color-palette-series-0: hsl(225, 30%, 52%);
        --color-palette-series-1: hsl(12, 69%, 35%);
        --color-palette-series-2: hsl(75, 43%, 45%);
        --color-palette-series-3: hsl(40, 100%, 49%);
        --color-palette-series-4: hsl(215, 37%, 66%);
        --color-palette-series-5: hsl(63, 100%, 23%);
        --color-palette-series-6: hsl(34, 57%, 46%);
        --color-palette-series-7: hsl(51, 56%, 64%);
        --color-palette-series-8: hsl(253, 26%, 43%);
        --color-palette-series-9: hsl(85, 65%, 36%);
        /* Precomputed diva lightened variants (reduced saturation, +25% lightness).
         * Overridden at runtime alongside base vars by Colors.paletteVars(). */
        --color-palette-series-0-light: hsl(225, 20%, 77%);
        --color-palette-series-1-light: hsl(12, 59%, 60%);
        --color-palette-series-2-light: hsl(75, 33%, 70%);
        --color-palette-series-3-light: hsl(40, 90%, 74%);
        --color-palette-series-4-light: hsl(215, 27%, 91%);
        --color-palette-series-5-light: hsl(63, 90%, 48%);
        --color-palette-series-6-light: hsl(34, 47%, 71%);
        --color-palette-series-7-light: hsl(51, 46%, 89%);
        --color-palette-series-8-light: hsl(253, 16%, 68%);
        --color-palette-series-9-light: hsl(85, 55%, 61%);
      }
      /* Series color rules. --series-color-light is a scoped helper var that
       * .symbol.lighten reads so it can vary per series without needing
       * a separate rule per series-N combination. */
      .series-0 { fill: var(--color-palette-series-0); stroke: var(--color-palette-series-0); --series-color-light: var(--color-palette-series-0-light); }
      .series-1 { fill: var(--color-palette-series-1); stroke: var(--color-palette-series-1); --series-color-light: var(--color-palette-series-1-light); }
      .series-2 { fill: var(--color-palette-series-2); stroke: var(--color-palette-series-2); --series-color-light: var(--color-palette-series-2-light); }
      .series-3 { fill: var(--color-palette-series-3); stroke: var(--color-palette-series-3); --series-color-light: var(--color-palette-series-3-light); }
      .series-4 { fill: var(--color-palette-series-4); stroke: var(--color-palette-series-4); --series-color-light: var(--color-palette-series-4-light); }
      .series-5 { fill: var(--color-palette-series-5); stroke: var(--color-palette-series-5); --series-color-light: var(--color-palette-series-5-light); }
      .series-6 { fill: var(--color-palette-series-6); stroke: var(--color-palette-series-6); --series-color-light: var(--color-palette-series-6-light); }
      .series-7 { fill: var(--color-palette-series-7); stroke: var(--color-palette-series-7); --series-color-light: var(--color-palette-series-7-light); }
      .series-8 { fill: var(--color-palette-series-8); stroke: var(--color-palette-series-8); --series-color-light: var(--color-palette-series-8-light); }
      .series-9 { fill: var(--color-palette-series-9); stroke: var(--color-palette-series-9); --series-color-light: var(--color-palette-series-9-light); }
      /* Symbol fill overrides — must appear after .series-N so they win. */
      .symbol.lighten { fill: var(--series-color-light); }
      .symbol.empty   { fill: none; }
      /* Cluster centroid: series color fills, black stroke forces centroid ring. */
      .cluster-centroid { stroke: black; }
      .symbol {
        /*stroke-width: 2;*/
        stroke-linejoin: round;
      }
      .symbol.outline {
        fill: white;
      }
      /* Pastry/leader overrides — same specificity as .series-N, later position wins */
      .pastry-outside-label-leader { fill: none; }
      .pastry-slice { stroke: white; }
      .label-leader path { fill: none; }
      use.visited-mark {
       pointer-events: none;
      }
      .bar {
        stroke-width: 0;
      }
      .data-line {
        fill: none;
        /*stroke-width: 3px;*/
        stroke-linecap: round;
      }
      .range-highlight {
        fill: silver;
        opacity: 0.5;
      }
      .linebreaker-marker {
        fill: hsl(0, 17.30%, 37.50%);
      }
      .user-linebreaker-marker {
        fill: hsl(0, 87%, 48%);
      }
      .trend-line{
        display: inline;
        stroke-width: 8px;
        stroke-linecap: butt;
        stroke-dasharray: 12 12;
        stroke-opacity: 0.8;
      }
      .user-trend-line{
        display: inline;
        stroke-width: 8px;
        stroke-linecap: butt;
        stroke-dasharray: 12 12;
        stroke-opacity: 0.8;
      }
      .threshold-line{
      stroke-dasharray: 12 12;
      stroke-opacity: 0.8;
      }
      .threshold-line{
      stroke-dasharray: 12 12;
      stroke-opacity: 0.8;
      }
      .candlestick.bullish {
        stroke: var(--color-palette-series-2);
        fill: var(--color-palette-series-2);
      }
      .candlestick.bearish {
        stroke: var(--color-palette-series-1);
        fill: var(--color-palette-series-1);
      }
      .candlestick.hollow.bullish.rising {
        stroke: var(--color-palette-series-2);
        fill: none;
      }
      .candlestick.hollow.bearish.falling {
        stroke: var(--color-palette-series-1);
        fill: var(--color-palette-series-1);
      }
      .candlestick.hollow.bullish.falling {
        stroke: var(--color-palette-series-1);
        fill: none;
      }
      .candlestick.hollow.bearish.rising {
        stroke: var(--color-palette-series-2);
        fill: var(--color-palette-series-2);
      }
      /* The visited point's color change; not with the halo style
         (.visited-halo, highlight.visitedStyle), where it keeps its color
         and size and gets a ring instead (DatapointView) */
      .datapoint.visited:not(.highlighted):not(.visited-halo) {
        stroke: var(--visited-color, hsl(0, 100%, 50%)) !important;
        fill: var(--visited-color, hsl(0, 100%, 50%));
        stroke-width: var(--visited-stroke-width);
      }
      .lowlighted {
        opacity: 0.20;
      }
      .hidden {
        display: none;
      }
      .popup-box {
        filter: drop-shadow(3px 3px 5px #333);
        pointer-events: none;
      }
      .popup-text {
        pointer-events: none;
        font-size: var(--popup-font-size);
      }
      /* MINIMAL MODE: the chart's own focus ring, a thin line in the label
         color instead of the browser's thick blue one, when the chart itself
         has keyboard focus at its top level; none once the reader is on a
         point, chord or series (.focus-inside), where the visited highlight
         shows focus, so there's always one focus indicator (WCAG 2.4.7) and
         never two */
      svg.canvas.minimal-mode:focus-visible {
        outline: 1px solid var(--label-color);
        outline-offset: 2px;
      }
      svg.canvas.minimal-mode.focus-inside:focus-visible {
        outline: none;
      }
      /* No focus ring around the chart at all, the browser's or Minimal
         mode's, when the reader hides it (ui.isHideSystemFocusRing, on in
         Minimal mode). The reader's own choice, so it's theirs to make;
         after the rules above so it wins over them */
      svg.canvas.hide-focus-ring:focus-visible {
        outline: none;
      }
      /* The 'text' popup shape: no outline or shadow */
      .popup-box.popup-box-text {
        stroke: none;
        filter: none;
      }
      /* The 'background' popup fill, and the 'text' shape's: the chart's own
         background color, at popup.opacity (the other fills put the opacity
         in their color, inline) */
      .popup-box.popup-box-background {
        fill: var(--background-color);
        fill-opacity: var(--popup-opacity);
      }
      .underlay-rect {
        pointer-events: none;
      }
      .control-column {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: flex-start;
        gap: 0.5em;
      }
      .debug-grid-territory {
        fill: lightblue;
        stroke: blue;
        stroke-width: 2;
        opacity: 0.5;
      }
      /* The crosshair's color, width and dashes come from the crosshair.*
         settings (PlanePlotView._styleCrosshairLine) */
      .crosshair {
      pointer-events: none;
      }
      /* -----------------------------------------------------------------------
       * forced-colors: active
       * Structural elements defer to system colour keywords; series colours are
       * preserved via forced-color-adjust: none because ParaCharts already
       * provides shape and pattern redundancy for non-colour differentiation.
       * ----------------------------------------------------------------------- */
      @media (forced-colors: active) {
        :host { background-color: Canvas; }
        #vert-axis-line,
        #horiz-axis-line  { stroke: CanvasText; }
        .chart-title,
        .axis-title-horiz,
        .axis-title-vert  { fill: CanvasText; }
        .tick-label-horiz,
        .tick-label-vert  { fill: CanvasText; }
        .tick             { stroke: CanvasText; opacity: 0.25; }
        .datapoint.visited { fill: GrayText; stroke: GrayText; }
        .series-0, .series-1, .series-2, .series-3,
        .series-4, .series-5, .series-6, .series-7,
        .series-8, .series-9 { forced-color-adjust: none; }
      }
      /* -----------------------------------------------------------------------
       * inverted-colors: inverted
       * Strengthen structural differentiation; shape/pattern redundancy is the
       * primary safeguard.
       * ----------------------------------------------------------------------- */
      @media (inverted-colors: inverted) {
        .focus-ring { stroke-width: 3px; }
      }
    `
  ];

  constructor() {
    super();
    // Create the listener here so it can be added and removed on connect/disconnect
    this._hotkeyListener = (e: HotkeyEvent) => {
      const handler = this.paraChart.api.actions[e.action as keyof AvailableActions];
      if (handler) {
        handler(e.args);
        //this._documentView!.postNotice(e.action, null);
      } else {
        this.log.warn(`no handler for action '${e.action}'`);
      }
    };
    this._jimReadyPromise = new Promise((resolve, reject) => {
      this._jimReadyResolver = resolve;
      this._jimReadyRejector = reject;
    });
  }

  registerView(view: View) {
    this._viewRegistry.set(view.id, view);
  }

  unregisterView(view: View) {
    this._viewRegistry.delete(view.id);
  }

  get views(): ReadonlyMap<string, View> {
    return this._viewRegistry;
  }

  get ariaLiveRegion() {
    return this._ariaLiveRegionRef.value!;
  }

  clearAriaLive() {
    this._ariaLiveRegionRef.value!.clear();
  }

  showAriaLiveHistory() {
    this._ariaLiveRegionRef.value!.showHistoryDialog();
  }

  get viewBox() {
    return this._viewBox;
  }

  get container() {
    return this._containerRef.value;
  }

  get root() {
    return this._rootRef.value;
  }

  get frame() {
    return this._frameRef.value;
  }

  get dataspace() {
    return this._dataspaceRef.value;
  }

  get documentView() {
    return this._documentView;
  }

  get prevFocusLeaf() {
    return this._prevFocusLeaf;
  }

  set prevFocusLeaf(view: View | undefined) {
    this._prevFocusLeaf = view;
  }

  get fileSavePlaceholder() {
    return this._fileSavePlaceholderRef.value!;
  }

  get defs() {
    return this._defs;
  }

  async jimReady() {
    await this._jimReadyPromise;
  }

  private _resetJimReady() {
    this._jimReadyPromise = new Promise((resolve, reject) => {
      this._jimReadyResolver = resolve;
      this._jimReadyRejector = reject;
    });
  }

  rejectJimReady() {
    this._jimReadyRejector();
  }

  get pointerEventManager() {
    return this._pointerEventManager;
  }

  get paraState() {
    return this._paraState;
  }

  get controller(): ParaViewController {
    return this._controller;
  }

  translateBraille(text: string, grade: 1 | 2): string {
    return this.paraChart.translateBraille(text, grade);
  }

  connectedCallback() {
    super.connectedCallback();
    // Registered before the preference manager's own callback, so on a
    // rebuild the modes are applied first and the reader's saved
    // preferences go over them, as in the cascade (modes, then the reader)
    this._configResetUnsub = this._paraState.onConfigReset(() => this._reapplyModes());
    this._preferenceManager = new UserPreferenceManager(this._paraState);
    // While Minimal mode is on, a change to a setting it holds is the
    // mode's own (_writeBackToMinimal()), not the user's everyday value
    this._preferenceManager.isModeOwned = path => this._isMinimalOwned(path);
    this._preferenceManager.init();
    // For the Control Panel and the API (exporting and importing preferences)
    this._paraState.preferences = this._preferenceManager;
    // create a default view box so the SVG element can have a size
    // while any data is loading
    this._controller ??= new ParaViewController(this._paraState);
    this._storeChangeUnsub = this._paraState.subscribe(async (key, value) => {
      await this._documentView?.storeDidChange(key, value);
      await this._paraState.chartInfo?.storeDidChange(key, value);
      if (key === 'clusterAnalyses') {
        // Scatter points are recolored by cluster
        this._preferenceManager?.refreshContrastWarnings();
      }
    });
    this.computeViewBox();
    // this._hotkeyActions ??= new NormalHotkeyActions(this);
    this._paraState.keymapManager.addEventListener('hotkeypress', this._hotkeyListener);
    if (!this._paraState.config.chart.isStatic) {
      this._pointerEventManager = new PointerEventManager(this);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._preferenceManager?.destroy();
    this._configResetUnsub?.();
    this._storeChangeUnsub();
    this._paraState.keymapManager.removeEventListener('hotkeyPress', this._hotkeyListener);
  }

  async noticePosted(key: string, value: any, count: number) {
    if (key === 'setData') {
      this._resetJimReady();
      await this._dataUpdated();
    }
  }

  // Anything that needs to be done when data is updated, do here
  protected async _dataUpdated(): Promise<void> {
    try {
      this._paraState.chartInfo.setParaView(this);
      this._paraState.comboChartInfo?.setParaView(this);
      await this.createDocumentView();
      // The chart's data colors are only known once the data and chart type are known
      this._preferenceManager?.refreshContrastWarnings();
      if (this.paraChart.headless) {
        await this.addJIMSeriesSummaries();
      }
      this._jimReadyResolver();
    } catch (error) {
      this.log.error('dataUpdated error:', error);
      this._jimReadyRejector();
    }
    this.paraState.postNotice('docView created', null)
  }

  protected willUpdate(changedProperties: PropertyValueMap<any> | Map<PropertyKey, unknown>) {
    //this.log.info('will update');
    // for (const [k, v] of changedProperties.entries()) {
    //   // @ts-ignore
    //   this.log.info(`- ${k.toString()}:`, v, '->', this[k]);
    // }
    if (changedProperties.has('width')) {
      this.computeViewBox();
    }
    if (changedProperties.has('chartTitle') && this.documentView) {
      this.documentView.setTitleText(this.chartTitle);
    }
    if (changedProperties.has('xAxisLabel') && this.documentView) {
      this.documentView.xAxis!.setAxisLabelText(this.xAxisLabel);
    }
    if (changedProperties.has('yAxisLabel') && this.documentView) {
      this.documentView.yAxis!.setAxisLabelText(this.yAxisLabel);
    }
  }

  protected firstUpdated(_changedProperties: PropertyValueMap<any> | Map<PropertyKey, unknown>) {
    this.log.info('ready');
    this.dispatchEvent(new CustomEvent('paraviewready', { bubbles: true, composed: true, cancelable: true }));
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting) {
    this._documentView?.settingDidChange(path, oldValue, newValue);
    this._writeBackToMinimal(path, newValue);
    switch (path) {
      case 'ui.isFullscreenEnabled':
        this._handleFullscreen(newValue);
        break;
      case 'ui.isLowVisionModeEnabled':
        // Low vision and Minimal mode are opposites: turning one on turns
        // the other off first, so it puts back its own values before these
        // are applied
        if (newValue && this._paraState.config.ui.isMinimalModeEnabled) {
          this._turnModeOff('ui.isMinimalModeEnabled');
        }
        this._handleLowVisionMode(newValue);
        break;
      case 'ui.isMinimalModeEnabled':
        // Not announced when restored before the chart has rendered, as
        // with Dyslexia mode below
        if (this._ariaLiveRegionRef.value) {
          this._paraState.announce(this._globalState.l10n.localize(
            `cpanel.announce.minimal_mode_${newValue ? 'on' : 'off'}`));
        }
        // Low vision steps aside first (see above)
        if (newValue && this._paraState.config.ui.isLowVisionModeEnabled) {
          this._turnModeOff('ui.isLowVisionModeEnabled');
        }
        this._applyMinimalMode(!!newValue);
        break;
      case 'ui.voicing.isEnabled':
        this._handleVoicing();
        break;
      case 'ui.isTourGuideEnabled':
        this._handleTourGuide();
        break;
      case 'ui.isTourGuidePaused':
        this._handleTourGuidePaused();
        break;
      case 'ui.isDyslexiaModeEnabled':
        // A saved preference restored before the chart has rendered (its
        // aria-live region doesn't exist yet) is the starting state, not a
        // change, so it isn't announced, as in _handleVoicing().
        // KNOWN ISSUE: the announcement is English only
        if (this._ariaLiveRegionRef.value) {
          this._paraState.announce(`Dyslexia mode ${newValue ? 'enabled' : 'disabled'}`);
        }
        this._applyDyslexiaMode(!!newValue);
        // Turning the mode on shows the crosshair, if the Dyslexia dialog's
        // Show crosshair is on; turning it off puts crosshair.isShown back
        this._showDyslexiaCrosshair(!!newValue && this._paraState.config.ui.dyslexia.isCrosshairShown);
        break;
      default:
        // While Dyslexia mode is on, a change in the Dyslexia dialog applies
        // at once: its Show crosshair shows or hides the crosshair; anything
        // else (what it applies to, or its typography) re-applies the mode
        if (path.startsWith('ui.dyslexia.') && this._paraState.config.ui.isDyslexiaModeEnabled) {
          if (path === 'ui.dyslexia.isCrosshairShown') {
            this._showDyslexiaCrosshair(!!newValue);
          } else {
            this._applyDyslexiaMode(true);
          }
        }
        // Highlight Options (highlight.*, and dimming the other series on a
        // visit): the visited style changes the data points' classes,
        // symbols and halos, and the dimming the series', so redraw the chart. Only
        // once the chart exists: at load, a saved Minimal mode turns on
        // (setting these) before there's a chart to draw, which then draws
        // with them anyway. (Redrawing then failed in DocumentView, with no
        // chart info yet.)
        // Not while Minimal mode is applying them (_minimalApplying): it
        // redraws the chart itself right after, so this would draw it twice.
        // The axes and gridlines (Axes and Grid Options: axis.*, grid.*) are
        // built when the chart is drawn (a gridline at width '0' is made
        // hidden), so they need the redraw too.
        // One redraw however many of these change together (_redrawSoon()),
        // as when re-applying saved preferences resets them all.
        // (Not the gridlines' color and opacity, which are CSS variables
        // the chart follows without one.)
        // The symbols' size, fill and outline (Symbol Options) likewise.
        if ((path.startsWith('highlight.') || path === 'chart.isDimOtherSeriesOnVisit'
          || ['chart.symbolRadius', 'chart.symbolFill', 'chart.symbolStrokeWidth'].includes(path)
          // The padding and the chart title's spacing (Spacing Options; the
          // axis titles' gaps are axis.*)
          || ['chart.padding', 'chart.title.margin'].includes(path)
          || path.startsWith('axis.')
          || (path.startsWith('grid.') && path !== 'grid.color' && path !== 'grid.opacity'))
          && !this._minimalApplying) {
          this._redrawSoon();
        }
        // A new chart font: DocumentView rebuilds at once, but labels are
        // measured in code, so redraw again once the font has loaded, in
        // case it hadn't (_redrawInFamily())
        if (path === 'chart.fontFamily') {
          this._redrawInFamily(this._paraState.config.chart.fontFamily);
        }
        // Likewise, a change to Minimal mode's settings while it's on
        // re-applies it. (Dark mode no longer does: the mode sets dark
        // mode's own palette, color.darkPalette, so the chart switches
        // palettes by itself.)
        if (path.startsWith('ui.minimal.')
          && this._paraState.config.ui.isMinimalModeEnabled) {
          this._applyMinimalMode(true);
        }
        break;
    }
  }

  // DYSLEXIA MODE: the settings it overrides, with their values before it
  // did and the values it set, so turning it off restores them unless
  // something else has changed them since (restoreModeValue() in
  // dyslexia_mode.ts). Kept apart from low-vision mode's _modeSaved, so
  // neither mode restores the other's values.
  protected _dyslexiaSaved = new Map<string, ModeSavedValue>();
  // crosshair.isShown before Dyslexia mode showed the crosshair (null when
  // it hasn't). Kept apart from _dyslexiaSaved, which applyDyslexiaMode
  // replays and clears whenever the typography changes.
  protected _dyslexiaCrosshairSaved: boolean | null = null;

  // Turn Dyslexia mode's settings on or off, in one update (see
  // applyDyslexiaMode). The mode's changes aren't saved as the user's
  // preferences.
  // Minimal mode also changes the chart's font, size and spacing, so
  // Dyslexia hands values to and from it (_minimalSaved).
  protected _applyDyslexiaMode(on: boolean) {
    this._withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        applyDyslexiaMode(draft as unknown as ConfigGroup, this._dyslexiaSaved, on,
          draft.ui.dyslexia.applyTo, this._minimalSaved);
      });
    });
  }

  // AFTER A REBUILD (ParaState._createSettings()): the config is new, so it
  // holds none of the modes' values, and what the modes recorded (the
  // values they replaced and set) belongs to the old one. Forget that, then
  // apply the modes that are on in the new config: Minimal, then Dyslexia,
  // which goes over it, as when both are turned on in that order. This is
  // how an author's manifest or page starts a chart in a mode; before, a
  // mode switched on there was set but never applied. A mode the reader's
  // saved preferences turn on is applied when that change is announced,
  // as before. Low vision isn't saved or set by authors, and is left as it
  // was. (Steps 4 and 5 of the chart style plan make the modes layers of
  // the config, and this goes.)
  protected _reapplyModes() {
    this._minimalSaved.clear();
    this._dyslexiaSaved.clear();
    if (this._paraState.config.ui.isMinimalModeEnabled) this._applyMinimalMode(true);
    if (this._paraState.config.ui.isDyslexiaModeEnabled) this._applyDyslexiaMode(true);
  }

  // MINIMAL MODE: the settings it overrides, with their values before it
  // did and the values it set, like _dyslexiaSaved (applyMinimalMode() in
  // minimal_mode.ts). The chart's font and size, which Dyslexia mode also
  // sets, are handed between the two.
  protected _minimalSaved = new Map<string, ModeSavedValue>();

  // Whether Minimal mode is on, has set `path`, and has one of its own
  // settings behind it (not the palettes, set together from one checkbox):
  // a change to it while the mode is on is then the mode's. Only whether
  // minimalWriteBack() finds the setting matters here, not the value, so
  // any value will do.
  protected _isMinimalOwned(path: string): boolean {
    return this._paraState.config.ui.isMinimalModeEnabled && this._minimalSaved.has(path)
      && minimalWriteBack(path, null as unknown as ConfigSetting) !== undefined;
  }

  // While Minimal mode is on, a change the user makes to a setting it holds
  // (in Symbol Options, Popup Options, and the rest, opened from Minimal
  // Options) is saved to the mode's own setting, so it sticks the next time
  // the mode turns on; with the mode off, those dialogs change the everyday
  // settings. The value the mode set is updated first, so re-applying (on
  // the ui.minimal.* change) still puts back the user's own value from
  // before the mode, and gives a shared setting's partners (the other axis,
  // the other popup sides) the new value too.
  // Only the user's own changes: not a mode's (Dyslexia mode sets the
  // chart's font and size too) or saved preferences being applied, which
  // all run as programmatic updates.
  protected _writeBackToMinimal(path: string, newValue?: ConfigSetting) {
    if (this._minimalApplying || this._preferenceManager?.isProgrammaticUpdate
      || !this._isMinimalOwned(path)) return;
    const saved = this._minimalSaved.get(path)!;
    // Still what the mode set: nothing to save
    if (saved.applied === newValue) return;
    const [ownPath, ownValue] = minimalWriteBack(path, newValue as ConfigSetting)!;
    saved.applied = newValue as ConfigSetting;
    // Saved as the user's preference for Minimal mode (not inside
    // _withoutSaving()); the ui.minimal.* change re-applies the mode
    this._paraState.updateConfig(draft => {
      SettingsManager.set(ownPath, ownValue, draft as unknown as ConfigGroup);
    });
  }
  // True while _applyMinimalMode() changes the config, so settingDidChange()
  // leaves the redraw to it (one redraw, not one per setting group). The
  // settings observers run synchronously, inside that update.
  protected _minimalApplying = false;

  // Whether a redraw from _redrawSoon() is waiting to run
  protected _redrawPending = false;

  // Redraw the chart once, after the settings changes now under way (the
  // settings observers run synchronously, inside the config update), so a
  // group of settings changed together draws the chart once. Only once the
  // chart exists, checked when the redraw runs: at load, saved settings
  // change before there's a chart to draw, which then draws with them
  // anyway. (Redrawing then failed in DocumentView, with no chart info
  // yet.)
  protected _redrawSoon() {
    if (this._redrawPending) return;
    this._redrawPending = true;
    queueMicrotask(() => {
      this._redrawPending = false;
      if (this._documentView && this._paraState.chartInfo) {
        this.createDocumentView();
      }
    });
  }

  // Turn Minimal mode's settings on or off, in one update, then redraw the
  // chart: the axis lines, gridlines and symbols only change when it's
  // drawn again. The mode's changes aren't saved as the user's preferences.
  protected _applyMinimalMode(on: boolean) {
    // Kept to tell, after applying, whether the mode changed them (see below)
    const captionFormat = this._paraState.config.description.captionFormat;
    const fontFamily = this._paraState.config.chart.fontFamily;
    // One redraw: the highlight.* changes below leave it to this method
    this._minimalApplying = true;
    try {
      this._withoutSaving(() => {
        this._paraState.updateConfig(draft => {
          applyMinimalMode(draft as unknown as ConfigGroup, this._minimalSaved, on, this._dyslexiaSaved);
        });
      });
    } finally {
      // Even if applying throws, later changes redraw as usual
      this._minimalApplying = false;
    }
    this._redrawWithFont(fontFamily);
    // The caption is made again only when its format setting's own control
    // changes it (refresh: 'description'), so a change made by the mode
    // remakes it here
    if (this._paraState.config.description.captionFormat !== captionFormat) {
      this._paraState.setCaption();
    }
  }

  // Redraw the chart after a mode has changed its settings. If the chart's
  // font family changed (from `previousFamily`), wait for that font to load
  // first: labels are measured in code, and a font that isn't loaded yet
  // would be measured as its fallback, so they'd overlap or gap once it
  // arrived. The fonts are only loaded ahead at startup (ParaChart), so a
  // font a mode switches to later may not be. A font that fails to load
  // still redraws, in the fallback.
  protected _redrawWithFont(previousFamily: string) {
    if (!this._documentView) return;
    const family = this._paraState.config.chart.fontFamily;
    if (family === previousFamily || !document.fonts?.load) {
      this.createDocumentView();
      return;
    }
    document.fonts.load(`16px "${primaryFamily(family)}"`)
      .catch(() => { /* drawn in the fallback font */ })
      .finally(() => this.createDocumentView());
  }

  // Redraw the chart in `family` (a font family setting, such as 'Inter'),
  // once that font has loaded, so its labels are measured in it, not in a
  // fallback; a font that fails to load still redraws. Only once the chart
  // exists.
  protected _redrawInFamily(family: string) {
    if (!this._documentView || !this._paraState.chartInfo) return;
    if (!document.fonts?.load) {
      this.createDocumentView();
      return;
    }
    document.fonts.load(`16px "${primaryFamily(family)}"`)
      .catch(() => { /* drawn in the fallback font */ })
      .finally(() => this.createDocumentView());
  }

  // Turn a mode off because its opposite is turning on, without saving: a
  // saved Minimal mode stays saved, so it's back after a reload (low vision
  // is never saved)
  protected _turnModeOff(path: 'ui.isLowVisionModeEnabled' | 'ui.isMinimalModeEnabled') {
    this._withoutSaving(() => {
      this._paraState.updateConfig(draft => { draft.ui[path.slice(3) as 'isLowVisionModeEnabled' | 'isMinimalModeEnabled'] = false; });
    });
  }

  // Dyslexia mode shows the crosshair the way low-vision mode changes its
  // settings (_modeSaved): the previous crosshair.isShown is kept in
  // _dyslexiaCrosshairSaved and put back when the mode (or its Show
  // crosshair checkbox) turns off, so the Chart tab's checkbox shows the
  // truth. The mode's change isn't saved as the user's preference, so a
  // reload doesn't keep it. Showing also starts the crosshair at the closest
  // datapoint with 2.5px lines where the user hasn't already changed those;
  // those, and any change the user makes, are saved as usual and stay when
  // the mode turns off. crosshair.isShown too: if the user has hidden the
  // crosshair themselves while the mode was on, turning the mode off leaves
  // it hidden.
  protected _showDyslexiaCrosshair(show: boolean) {
    if (show) {
      if (this._dyslexiaCrosshairSaved === null) {
        this._dyslexiaCrosshairSaved = this._paraState.config.crosshair.isShown;
      }
      this._withoutSaving(() => {
        this._paraState.updateConfig(draft => { draft.crosshair.isShown = true; });
      });
      this._paraState.updateConfig(draft => {
        if (draft.crosshair.target === defaultConfig.crosshair.target) {
          draft.crosshair.target = DYSLEXIA_CROSSHAIR.target;
        }
        if (draft.crosshair.width === defaultConfig.crosshair.width) {
          draft.crosshair.width = DYSLEXIA_CROSSHAIR.width;
        }
      });
    } else if (this._dyslexiaCrosshairSaved !== null) {
      const previous = this._dyslexiaCrosshairSaved;
      this._dyslexiaCrosshairSaved = null;
      // Shown is what the mode set; anything else is the user's own choice
      if (!this._paraState.config.crosshair.isShown) return;
      this._withoutSaving(() => {
        this._paraState.updateConfig(draft => { draft.crosshair.isShown = previous; });
      });
      if (!previous) {
        // A crosshair the mode was showing goes at once, not on the next
        // pointer move
        this._paraState.clearCrosshairs();
        this.requestUpdate();
      }
    }
  }

  /**
   * The settings the modes (low vision, Dyslexia, Minimal, fullscreen) have changed
   * for now and will put back when they turn off. Advanced Settings' Reset
   * all leaves them off its list, since their current values aren't the
   * user's own.
   */
  get modeHeldPaths(): string[] {
    return [...new Set([
      ...this._modeSaved.keys(),
      ...this._dyslexiaSaved.keys(),
      ...this._minimalSaved.keys(),
      ...(this._dyslexiaCrosshairSaved !== null ? ['crosshair.isShown'] : []),
    ])];
  }

  /**
   * The settings that are a mode's own starting values, by the setting
   * that turns the mode on, while the mode is on: Dyslexia mode's crosshair
   * target and width, while they're still the values it starts them at.
   * Unlike modeHeldPaths these are saved as the user's (so they stay when
   * the mode turns off), but Reset all treats them as part of the mode: it
   * doesn't list them, and resets them with the mode.
   */
  get modeDefaults(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    if (this._dyslexiaCrosshairSaved !== null) {
      const crosshair = this._paraState.config.crosshair;
      out['ui.isDyslexiaModeEnabled'] = [
        ...(crosshair.target === DYSLEXIA_CROSSHAIR.target ? ['crosshair.target'] : []),
        ...(crosshair.width === DYSLEXIA_CROSSHAIR.width ? ['crosshair.width'] : []),
      ];
    }
    return out;
  }

  // GRIDLINE HOVER, in the plot: the gridlines the pointer is near, by id,
  // so the next move can un-hover them. Tick labels hover their gridlines
  // separately (TickLabelTier._hoverGridline()).
  protected _plotHoveredGridlines: string[] = [];

  /**
   * Hover the gridlines within a few pixels of `point` (in the plot's
   * coordinates, as paraState.pointerCoords; null when the pointer leaves
   * the chart), drawing them at their hover width (grid.horizStrokeWidth,
   * grid.vertStrokeWidth), and un-hover the ones it hovered before. Only
   * for directions whose hover width differs from their rest width (so
   * other charts don't redraw on every pointer move; both 0 isn't drawn,
   * and so is left out too). Called
   * by the pointer manager on each move.
   */
  updatePlotGridlineHover(point: { x: number, y: number } | null) {
    const REACH = 6;
    const documentView = this._documentView;
    const grid = this._paraState.config.grid;
    const next: string[] = [];
    const layers = documentView?.chartLayers;
    if (point && layers && point.x >= 0 && point.y >= 0 && point.x <= layers.width && point.y <= layers.height) {
      const changes = (setting: string) => {
        const { rest, hover } = parseStrokeWidths(setting);
        return rest !== hover;
      };
      // Horizontal gridlines belong to the vertical axis, and the reverse
      if (changes(grid.horizStrokeWidth)) {
        const id = documentView.vertAxis?.tickStrip?.gridlineIdNear(point.y, REACH);
        if (id) next.push(id);
      }
      if (changes(grid.vertStrokeWidth)) {
        const id = documentView.horizAxis?.tickStrip?.gridlineIdNear(point.x, REACH);
        if (id) next.push(id);
      }
    }
    for (const id of this._plotHoveredGridlines) {
      if (!next.includes(id)) this._paraState.setGridlineHovered(id, false);
    }
    for (const id of next) {
      this._paraState.setGridlineHovered(id, true);
    }
    this._plotHoveredGridlines = next;
  }

  // A settings change made by a mode, not the user, so it isn't saved as
  // their preference. Runs it directly if the preference manager doesn't
  // exist yet (a mode switched on by the page's config before the chart
  // finished setting up).
  protected _withoutSaving(change: () => void) {
    if (this._preferenceManager) {
      this._preferenceManager.withoutSaving(change);
    } else {
      change();
    }
  }

  protected _handleFullscreen(newValue?: ConfigSetting) {
    if (newValue && !document.fullscreenElement) {
      try {
        this._containerRef.value!.requestFullscreen();
      } catch {
        this.log.error('failed to enter fullscreen');
        this._paraState.updateConfig(draft => {
          draft.ui.isFullscreenEnabled = false;
        }, true);
      }
    } else if (!newValue && document.fullscreenElement) {
      try {
        document.exitFullscreen();
      } catch {
        this.log.error('failed to exit fullscreen');
        this._paraState.updateConfig(draft => {
          draft.ui.isFullscreenEnabled = true;
        }, true);
      }
    }
  }

  protected _onFullscreenChange() {
    if (document.fullscreenElement) {
      this._isFullscreen = true;
      if (!this._paraState.config.ui.isFullscreenEnabled) {
        // fullscreen was entered manually
        this._paraState.updateConfig(draft => {
          draft.ui.isFullscreenEnabled = true;
        }, true);
      }
    } else {
      this._isFullscreen = false;
      if (this._paraState.config.ui.isLowVisionModeEnabled) {
        this._paraState.updateConfig(draft => {
          draft.ui.isLowVisionModeEnabled = false;
        });
      } else if (this._paraState.config.ui.isFullscreenEnabled) {
        // fullscreen was exited manually
        this._paraState.updateConfig(draft => {
          draft.ui.isFullscreenEnabled = false;
        }, true);
      }
    }
    if (this.documentView) {
      const delayedUpdate = () => {
        setTimeout(() => {
          const newWidth = (window.innerWidth / window.innerHeight) * this._paraState.config.chart.height;
          if (this._isFullscreen) {
            this._paraState.updateConfig(draft => {
              this._modeSaved.set('chart.width', draft.chart.width);
              draft.chart.width = newWidth;
            }, true);
          } else {
            this._paraState.updateConfig(draft => {
              draft.chart.width = this._modeSaved.get('chart.width');
              this._modeSaved.delete('chart.width');
            }, true);
          }
          this.paraChart.styleManager.update();
          this.createDocumentView();
        }, 40);
      };
      delayedUpdate();
    }
  }

  protected _handleLowVisionMode(newValue?: ConfigSetting) {
    const cc = this._paraState.config.color;
    const ui = this._paraState.config.ui;
    // Not announced when the mode is set before the chart has rendered (an
    // author's config turning it on at load), as in _handleVoicing()
    if (this._ariaLiveRegionRef.value) {
      this._paraState.announce(`Low vision mode ${newValue ? 'enabled' : 'disabled'}`);
    }
    if (newValue) {
      const themeDefault = cc.lowVisionThemeDefault as 'system' | 'light' | 'dark';
      if (themeDefault !== 'system') {
        this._modeSaved.set('color.themeMode', cc.themeMode);
        this._modeSaved.set('color.themeSource', cc.themeSource);
        this._preferenceManager.setModeDefault('themeMode', themeDefault, true);
      }
      const contrastDefault = cc.lowVisionContrastDefault as 'system' | 'lower' | 'normal' | 'higher' | 'custom';
      if (contrastDefault !== 'system') {
        this._modeSaved.set('color.contrastMode', cc.contrastMode);
        this._modeSaved.set('color.contrastLevel', cc.contrastLevel);
        this._modeSaved.set('color.contrastSource', cc.contrastSource);
        this._preferenceManager.setContrastModeDefault(contrastDefault, cc.lowVisionContrastLevel as number, true);
      }
    } else {
      if (this._modeSaved.has('color.themeMode')) {
        this._preferenceManager.restoreTheme(
          this._modeSaved.get('color.themeMode') as 'auto' | 'light' | 'dark',
          this._modeSaved.get('color.themeSource') as any,
        );
        this._modeSaved.delete('color.themeMode');
        this._modeSaved.delete('color.themeSource');
      } else {
        this._preferenceManager.clearModeDefault('themeMode');
      }
      if (this._modeSaved.has('color.contrastMode')) {
        this._preferenceManager.restoreContrast(
          this._modeSaved.get('color.contrastMode') as any,
          this._modeSaved.get('color.contrastLevel') as number,
          this._modeSaved.get('color.contrastSource') as any,
        );
        this._modeSaved.delete('color.contrastMode');
        this._modeSaved.delete('color.contrastLevel');
        this._modeSaved.delete('color.contrastSource');
      } else {
        this._preferenceManager.clearContrastModeDefault();
      }
    }

    // --- Config (updateConfig path: palette, gridlines, fullscreen) ---
    // (The text size isn't a setting the mode changes: the chart's
    // --chart-font-scale multiplies by ui.lowVisionFontScale while the mode
    // is on; ParaChart)
    // The mode's changes aren't saved as the user's preferences
    // Palette, gridlines and the rest are saved settings, so without
    // this, turning the mode on would save its values as the user's own,
    // and they'd come back after a reload with the mode off.
    this._withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        if (newValue) {
          if (ui.lowVisionDisableAnimations) {
            this._modeSaved.set('animation.isAnimationEnabled', draft.animation.isAnimationEnabled);
            this._documentView!.chartLayers.dataLayer.stopAnimation();
            draft.animation.isAnimationEnabled = false;
          }
          if (ui.lowVisionIsFullscreen) {
            this._modeSaved.set('ui.isFullscreenEnabled', draft.ui.isFullscreenEnabled);
            draft.ui.isFullscreenEnabled = true;
          }
          if (cc.lowVisionColorPalette) {
            this._modeSaved.set('color.colorPalette', draft.color.colorPalette);
            draft.color.colorPalette = 'low-vision';
            // And no dark mode palette meanwhile, which would win over it
            // in dark mode (palette_choice.ts)
            this._modeSaved.set('color.darkPalette', draft.color.darkPalette);
            draft.color.darkPalette = '';
          }
          // Vertical gridlines shown: at 1px (low vision draws gridlines at
          // least 3px anyway, AxisRule._gridStrokeWidth())
          if (ui.lowVisionIsVertGridlines) {
            this._modeSaved.set('grid.vertStrokeWidth', draft.grid.vertStrokeWidth);
            draft.grid.vertStrokeWidth = '1';
          }
        } else {
          if (this._modeSaved.has('animation.isAnimationEnabled')) {
            draft.animation.isAnimationEnabled = this._modeSaved.get('animation.isAnimationEnabled');
            this._modeSaved.delete('animation.isAnimationEnabled');
          }
          if (this._modeSaved.has('ui.isFullscreenEnabled')) {
            draft.ui.isFullscreenEnabled = this._modeSaved.get('ui.isFullscreenEnabled');
            this._modeSaved.delete('ui.isFullscreenEnabled');
          }
          if (this._modeSaved.has('color.colorPalette')) {
            draft.color.colorPalette = this._modeSaved.get('color.colorPalette');
            this._modeSaved.delete('color.colorPalette');
          }
          // Dark mode's own palette back too, set aside while the mode was on
          if (this._modeSaved.has('color.darkPalette')) {
            draft.color.darkPalette = this._modeSaved.get('color.darkPalette');
            this._modeSaved.delete('color.darkPalette');
          }
          // The vertical gridlines' width back as it was (often '0', off)
          if (this._modeSaved.has('grid.vertStrokeWidth')) {
            draft.grid.vertStrokeWidth = this._modeSaved.get('grid.vertStrokeWidth');
            this._modeSaved.delete('grid.vertStrokeWidth');
          }
        }
      });
    });
  }

  protected _handleVoicing() {
    // A saved preference restored before the chart has rendered (its
    // aria-live region doesn't exist yet) is the starting state, not a
    // change, so it isn't announced. Self-voicing still works once the chart
    // renders.
    if (!this._ariaLiveRegionRef.value) return;
    if (this._paraState.config.ui.voicing.isEnabled) {
      if (this._paraState.config.ui.isTourGuideEnabled) {
        this.ariaLiveRegion.voicing.speak('Tour guide enabled.', []);
      }
      else {
        this.ariaLiveRegion.voicing.speak('Self-voicing enabled.', []);
      }
    } else {
      if (this._paraState.config.ui.isTourGuideEnabled) {
        this.ariaLiveRegion.voicing.speak('Tour guide disabled.', []);
      }
      else {
        this.ariaLiveRegion.voicing.speak('Self-voicing disabled.', []);
      }
      //this.ariaLiveRegion.voicing.shutUp();
      // if (this._paraState.settings.ui.isNarrativeHighlightEnabled) {
      //   this._paraState.updateSettings(draft => {
      //     draft.ui.isNarrativeHighlightEnabled = false;
      //   });
      // }
    }
  }

  protected _handleTourGuide() {
    if (this._paraState.config.ui.isTourGuideEnabled) {
      // if (this._paraState.settings.ui.isVoicingEnabled) {
      //   this.ariaLiveRegion.voicing.speak('Tour guide enabled.', []);
      // }
      if (this._paraState.config.ui.voicing.isEnabled) {
        this.ariaLiveRegion.voicing.speak('Tour guide enabled.', []);
        this._paraState.announce(this.paraChart.paraState.caption);
      } else {
        this._paraState.announce('Tour guide enabled.');
      }
      this._paraState.startTourGuide();
      this.paraChart.api.enableTourGuideActions();
    } else {
      // if (this._paraState.settings.ui.isVoicingEnabled) {
      //   this.ariaLiveRegion.voicing.speak('Tour guide disabled.', []);
      // }
      this._paraState.announce('Tour guide disabled.');
      this._paraState.endTourGuide();
      this.paraChart.captionBox.clearSpanHighlights();
      this.paraChart.api.disableTourGuideActions();
    }
  }

  protected _handleTourGuidePaused() {
    this.ariaLiveRegion.voicing.togglePaused();
  }

  enableTourGuide(noSelfVoicing: boolean) {
    this._tourGuideNoSelfVoicing = noSelfVoicing;
    // Tour Guide switching self-voicing on isn't saved as the user's preference
    this._withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        draft.ui.isTourGuideEnabled = true;
        if (!noSelfVoicing) {
          this._tourGuideSelfVoicingState = draft.ui.voicing.isEnabled;
          draft.ui.voicing.isEnabled = true;
        }
      });
    });
  }

  disableTourGuide() {
    // Nor is switching it back
    this._withoutSaving(() => {
      this._paraState.updateConfig(draft => {
        if (!this._tourGuideNoSelfVoicing) {
          draft.ui.voicing.isEnabled = this._tourGuideSelfVoicingState;
        }
        this._tourGuideNoSelfVoicing = true;
      });
    });
    // Outside withoutSaving(): ui.isTourGuideEnabled is never saved anyway
    // (NOT_SAVED in preference_manager.ts)
    this._paraState.updateConfig(draft => {
      draft.ui.isTourGuideEnabled = false;
    });
  }

  /*protected updated(changedProperties: PropertyValues) {
    this.log.info('canvas updated');
    if (changedProperties.has('dataState')) {
      if (this.dataState === 'pending') {
        const bbox = this._rootRef.value!.getBoundingClientRect();
        const textLength = bbox.width / 3;
        const fontSize = 20;
        const rectHPadding = 5;
        const rectVPadding = 3;
        const rectWidth = textLength + rectHPadding * 2;
        const rectHeight = fontSize + rectVPadding * 2;
        this.loadingMessageRectRef.value!.setAttribute('x', `${bbox.width / 2 - rectWidth / 2}`);
        this.loadingMessageRectRef.value!.setAttribute('y', `${bbox.height / 2}`);
        this.loadingMessageRectRef.value!.setAttribute('width', `${rectWidth}`);
        this.loadingMessageRectRef.value!.setAttribute('height', `${rectHeight}`);
        this.loadingMessageTextRef.value!.setAttribute('x', `${bbox.width / 2 - textLength / 2}`);
        this.loadingMessageTextRef.value!.setAttribute('y', `${bbox.height / 2 + fontSize}`);
        this.loadingMessageTextRef.value!.setAttribute('textLength', `${textLength}`);
        this.loadingMessageStyles = {
          'font-size': `${fontSize}px`,
          color: 'black'
        };
      } else if (this.dataState === 'complete') {
        this.loadingMessageStyles = {
          display: 'none'
        };
        //this.todo.signalManager.signal('canvasDataLoadComplete');
        // this.isReady = true;
      }
    }
  }*/

  ref<T>(key: string): Ref<T> {
    if (!this._chartRefs.has(key)) {
      this._chartRefs.set(key, createRef());
    }
    return this._chartRefs.get(key) as Ref<T>;
  }

  unref(key: string): void {
    if (key.endsWith('*')) {
      // assume key looks like 'foo.*'
      const prefix = key.slice(0, -1);
      for (const refKey of this._chartRefs.keys()) {
        if (refKey.startsWith(prefix)) {
          this._chartRefs.delete(refKey);
        }
      }
    } else if (!this._chartRefs.has(key)) {
      throw new Error(`no ref for key '${key}'`);
    } else {
      this._chartRefs.delete(key);
    }
  }

  async createDocumentView() {
    // Wait for browser fonts to finish loading and remeasure text-dependent sizes.
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready.catch(() => { /* ignore font-load failures */ });
    }
    this._documentView = new DocumentView(this);
    this._documentView.init();
    this.computeViewBox();
    // The style manager may get declaration values from chart objects
    this.paraChart.styleManager.update();
    // Ensure defs container is present before adding defs
    // register/remove pattern defs based on current palette
    if (this._paraState.colors.palette?.isPattern) {
      this._registerPatternDefs();
    } else {
      this._removePatternDefs();
    }
  }

  destroyDocumentView() {
    this._removePatternDefs();
    this._documentView = undefined;
  }

  computeViewBox() {
    // The page size in effect, which in tactile mode is its own setting
    // (ParaState.pageSize)
    if (this._paraState.pageSize === 'auto') {
      this._viewBox = {
        x: 0,
        y: 0,
        width: this._paraState.config.chart.width,
        height: this._paraState.config.chart.height
      };
    } else {
      const paperInfo = PAPER_INFO[this._paraState.pageSize];
      const width = (paperInfo.widthMm / MM_PER_INCH) * CSS_DPI;
      const height = (paperInfo.heightMm / MM_PER_INCH) * CSS_DPI;
      this._viewBox = {
        x: 0,
        y: 0,
        width,
        height
      };
    }
  }

  updateViewbox(x?: number, y?: number, width?: number, height?: number) {
    this.viewBox.x = x ?? this.viewBox.x;
    this.viewBox.y = y ?? this.viewBox.y;
    this.viewBox.width = width ?? this.viewBox.width;
    this.viewBox.height = height ?? this.viewBox.height;
  }

  // updateDefs(el: SVGLinearGradientElement) {
  //   this._defsRef.value!.appendChild(el);
  // }

  async addJIMSeriesSummaries() {
    if (isPastryType(this._paraState.type)) {
      this._addJIMSliceSummaries();
      return;
    }
    if (!this._paraState.chartInfo.summarizer) {
      this.log.warn('Cannot add JIM series summaries: documentView or summarizer not available');
      return;
    }
    const summarizer = this._paraState.chartInfo.summarizer;
    const seriesKeys = this._paraState.model?.originalSeriesKeys || [];
    for (const seriesKey of seriesKeys) {
      const summary = await summarizer.getSeriesSummary(strToId(seriesKey));
      const summaryText = typeof summary === 'string' ? summary : summary.text;
      this._paraState.jimerator?.addSeriesSummary(seriesKey, summaryText);
    }
    this.requestUpdate();
  }

  private _addJIMSliceSummaries() {
    const model = this._paraState.model;
    if (!model) {
      this.log.warn('Cannot add JIM slice summaries: model not available');
      return;
    }
    const series = model.series[0];
    const datapoints = series.datapoints;
    const totalValue = datapoints.reduce(
      (sum, dp) => sum + (dp.facetValueNumericized('y') ?? 0), 0
    );
    datapoints.forEach((dp, index) => {
      const value = dp.facetValueNumericized('y') ?? 0;
      const pct = totalValue > 0 ? Math.round(value / totalValue * 100) : 0;
      const description = `${dp.facetValue('x')}, ${pct}%`;
      this._paraState.jimerator?.addSliceSummary(index, description);
    });
    this.requestUpdate();
  }

  serialize() {
    const svg = this.root!.cloneNode(true) as SVGSVGElement;
    svg.id = 'para' + (window.crypto.randomUUID?.() ?? '');

    // Build a #svgId { } rule from the canonical palette state and append it after the
    // extracted shadow DOM styles so it wins the cascade over the diva fallback values
    // in the rewritten :host block. Reading from the model (paletteVars()) rather than
    // back from the DOM avoids coupling this code to the naming conventions used by
    // _rootStyle().
    const paletteVars = this._paraState.colors.paletteVars();
    const paletteRule = Object.keys(paletteVars).length
      ? `#${svg.id} {\n${Object.entries(paletteVars).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}\n`
      : '';
    // Remove palette vars from the cloned element's inline style — they now live in <style>.
    for (const key of Object.keys(paletteVars)) {
      svg.style.removeProperty(key);
    }

    // Generate id-scoped series rules so exported SVG contains enough .series-N selectors
    const baseKeys = Object.keys(paletteVars).filter(k => /^--color-palette-series-\d+$/.test(k));
    let seriesRule = '';
    if (baseKeys.length) {
      const indices = baseKeys.map(k => Number(k.replace('--color-palette-series-', '')));
      const maxIndex = Math.max(...indices);
      const cap = Math.min(maxIndex, 255);
      for (let i = 0; i <= cap; i++) {
        seriesRule += `#${svg.id} .series-${i} { fill: var(--color-palette-series-${i}); stroke: var(--color-palette-series-${i}); --series-color-light: var(--color-palette-series-${i}-light); }\n`;
      }
    }

    const styles = this.paraChart.extractStyles(svg.id) + '\n' + this.extractStyles(svg.id) + '\n' + paletteRule + '\n' + seriesRule;
    const styleEl = document.createElementNS(SVGNS, 'style');
    styleEl.textContent = styles;
    svg.prepend(styleEl);

    const toPrune: Comment[] = [];
    const pruneComments = (nodes: NodeList) => {
      for (const node of nodes) {
        if (node instanceof Comment) {
          toPrune.push(node);
        } else if (node.childNodes.length) {
          pruneComments(node.childNodes);
        }
      }
    };
    pruneComments(svg.childNodes);
    toPrune.forEach(c => c.remove());

    // Selection state is interactive UI and should not appear in exported SVGs.
    svg.querySelector('#selection-layer')?.remove();

    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.removeAttribute('role');

    // XXX Also remove visited styling (not just the layer)

    return new XMLSerializer().serializeToString(svg)
      .split('\n')
      .filter(line => !line.match(/^\s*$/))
      .join('\n');
  }

  downloadSVG() {
    const data = this.serialize();
    const svgBlob = new Blob([data], {
      type: 'image/svg+xml;charset=utf-8'
    });
    const svgURL = URL.createObjectURL(svgBlob);
    this.downloadContent(svgURL, 'svg');
    URL.revokeObjectURL(svgURL);
  }

  downloadPNG() {
    // hat tip: https://takuti.me/note/javascript-save-svg-as-image/
    const data = this.serialize();
    const svgBlob = new Blob([data], {
      type: 'image/svg+xml;charset=utf-8'
    });
    const svgURL = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.addEventListener('load', () => {
      const bbox = this._rootRef.value!.getBBox();
      const canvas = document.createElement('canvas');
      canvas.width = bbox.width;
      canvas.height = bbox.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(img, 0, 0, bbox.width, bbox.height);
      URL.revokeObjectURL(svgURL);
      canvas.toBlob(canvasBlob => {
        if (canvasBlob) {
          const blobURL = URL.createObjectURL(canvasBlob);
          this.downloadContent(blobURL, 'png');
          URL.revokeObjectURL(blobURL);
        } else {
          throw new Error('failed to create image download blob');
        }
      });
    });
    img.src = svgURL;
  }

  downloadContent(url: string, extension: string) {
    const downloadLinkEl = document.createElement('a');
    this.fileSavePlaceholder.appendChild(downloadLinkEl);
    const title = this._documentView!.titleText || 'parachart';
    downloadLinkEl.download = `${title.replace(/\W/g, '_')}.${extension}`;
    downloadLinkEl.href = url;
    downloadLinkEl.click();
    downloadLinkEl.remove();
  }

  addDef(key: string, template: SVGTemplateResult) {
    if (this._defs[key]) {
      throw new Error('view already in defs');
    }
    this.log.info('ADDING DEF', key);
    this._defs = { ...this._defs, [key]: template };
    // this.requestUpdate();
    render(template, this._defsRef.value as unknown as HTMLElement, {
      renderBefore: this._defsRef.value!.firstChild
    });
  }

  hasDef(key: string) {
    if (this._defs[key]) {
      return true;
    }
    return false;
  }

  /** Remove a previously-registered def and its DOM node (no-op if missing). */
  removeDef(key: string) {
    // Remove from the reactive defs map so lit stops rendering it.
    if (!this._defs[key]) return;
    const remaining = { ...this._defs };
    delete remaining[key];
    this._defs = remaining;

    // Remove from registered pattern keys if present.
    const idx = this._registeredPatternKeys.indexOf(key);
    if (idx !== -1) this._registeredPatternKeys.splice(idx, 1);

    // Best-effort DOM cleanup for nodes rendered under the defs container.
    try {
      const defsEl = this._defsRef.value;
      if (defsEl && defsEl.querySelector) {
        // Remove any element with the id equal to the key.
        const nodeById = defsEl.querySelector(`#${key}`);
        if (nodeById && nodeById.parentNode) nodeById.parentNode.removeChild(nodeById);

        // Also remove any remaining elements that reference the key (def templates vary).
        const nodes = Array.from(defsEl.querySelectorAll(`[id="${key}"], [data-def-key="${key}"]`));
        for (const n of nodes) {
          if (n.parentNode) n.parentNode.removeChild(n);
        }
      }
    } catch {
      // ignore DOM removal failures; state map is already updated
    }
  }

  protected _registerPatternDefs() {
    const palette = this._paraState.colors.palette;
    if (!palette || !palette.isPattern || !palette.patterns) return;
    for (let i = 0; i < palette.patterns.length; i++) {
      const key = `Pattern${i}`;
      if (!this._defs[key]) {
        try {
          this.addDef(key, palette.patterns[i].value as SVGTemplateResult);
          this._registeredPatternKeys.push(key);
        } catch {
          // ignore if addDef failed (def already present)
        }
      }
    }
  }

  protected _removePatternDefs() {
    if (!this._registeredPatternKeys.length) return;
    // remove entries from this._defs and from DOM
    const remaining = { ...this._defs };
    for (const key of this._registeredPatternKeys) {
      if (remaining[key]) {
        delete remaining[key];
        // also attempt DOM removal for safety (defs rendered under _defsRef)
        try {
          const node = this._defsRef.value?.querySelector ? this._defsRef.value.querySelector(`#${key}`) : null;
          if (node && node.parentNode) node.parentNode.removeChild(node);
        } catch {
          // ignore DOM removal errors
        }
      }
    }
    this._defs = remaining;
    this._registeredPatternKeys = [];
  }

  addSVGView(id: string, svgView: SVGView) {
    this._svgViews.set(id, svgView);
  }

  hasSVGView(id: string): boolean {
    return this._svgViews.has(id);
  }

  removeSVGView(id: string) {
    this._svgViews.delete(id);
  }

  protected _rootStyle() {
    // FONT UNIFICATION (Plan A): font-family is no longer set inline here. The
    // old fontFamilyClasses table had no entry for the default (Atkinson
    // Hyperlegible), giving "Atkinson Hyperlegible,undefined". The family now
    // comes from --chart-font-family (parachart.ts, using lib/common/fonts.ts),
    // applied by the `svg.canvas` rule in static styles.
    const style: { [prop: string]: any } = {
      fontWeight: this._paraState.config.chart.fontWeight
    };
    if (this._isFullscreen) {
      const vbWidth = Math.round(this._viewBox.width);
      const vbHeight = Math.round(this._viewBox.height);
      const vbRatio =
        (Math.min(vbWidth, vbHeight) / Math.max(vbWidth, vbHeight)) * 100;
      style.width = "100vw";
      style.height = "100vh";
    }
    // The axis lines' and labels' gray, from the theme and contrast level,
    // and the gridlines' color, that gray unless the reader picked one
    // (axis_colors.ts), and their opacity (grid.opacity)
    const { isDarkModeEnabled, contrastLevel } = this._paraState.config.color;
    const axisGray = axisLineColor(isDarkModeEnabled, contrastLevel);
    style["--axis-line-color"] = axisGray;
    style["--label-color"] = axisGray;
    style["--grid-color"] = gridColor(this._paraState.config.grid.color, isDarkModeEnabled, contrastLevel);
    style["--grid-opacity"] = this._paraState.config.grid.opacity;
    // backgroundColor is always set by UserPreferenceManager._resolve() to the
    // theme-appropriate default (white / computed dark) unless the user has
    // explicitly chosen a custom color, in which case their choice wins.
    style["--background-color"] = this._paraState.config.color.backgroundColor || '#ffffff';
    // Inject per-palette CSS custom properties so .series-N rules resolve
    // correctly for any palette, including author-defined ones.
    Object.assign(style, this._paraState.colors.paletteVars());
    return style;
  }

  protected _seriesCss(): string {
    try {
      const paletteVars = this._paraState.colors.paletteVars();
      // collect base series keys like --color-palette-series-0 (ignore -light variants)
      const baseKeys = Object.keys(paletteVars).filter(k => /^--color-palette-series-\d+$/.test(k));
      if (!baseKeys.length) return '';
      // determine max index so we generate contiguous rules up to the highest index
      const indices = baseKeys.map(k => Number(k.replace('--color-palette-series-', '')));
      const maxIndex = Math.max(...indices);
      // safety cap to avoid massive generation
      const cap = Math.min(maxIndex, 255);
      let css = '';
      for (let i = 0; i <= cap; i++) {
        css += `.series-${i} { fill: var(--color-palette-series-${i}); stroke: var(--color-palette-series-${i}); --series-color-light: var(--color-palette-series-${i}-light); }\n`;
      }
      return css;
    } catch (err) {
      this.log.error('failed to build series css', err);
      return '';
    }
  }

  protected _rootClasses() {
    const sys = this._preferenceManager?.getSystemState();
    return {
      canvas: true,
      darkmode: this._paraState.config.color.isDarkModeEnabled,
      // MINIMAL MODE: its quieter focus ring (static styles), hidden while
      // the reader is on something inside the chart, which its visited
      // highlight shows instead (isFocusInsideChart())
      'minimal-mode': this._paraState.config.ui.isMinimalModeEnabled,
      'focus-inside': isFocusInsideChart(this._paraState.chartInfo?.navMap?.cursor?.type),
      // No focus ring around the chart (static styles), the reader's choice
      'hide-focus-ring': this._paraState.config.ui.isHideSystemFocusRing,
      // These JS classes mirror the @media (forced-colors: active) and
      // @media (inverted-colors: inverted) blocks in static styles. The @media blocks
      // handle standard browser support. These classes exist as the fallback hook for
      // -para- prefixed custom media queries (e.g. (-para-forced-colors: active)) that
      // browsers won't detect natively — _preferenceManager detects those via JS and
      // surfaces them here so static styles can target .forced-colors and
      // .inverted-colors as selectors alongside the standard @media blocks.
      // When -para- query detection is implemented, add matching CSS rules for
      // .forced-colors { ... } and .inverted-colors { ... } in static styles.
      'forced-colors': sys?.forcedColorsActive ?? false,
      'inverted-colors': sys?.invertedColorsActive ?? false,
    };
  }

  navToDatapoint(seriesKey: string, index: number) {
    this._paraState.chartInfo.navToDatapoint(seriesKey, index);
  }

  clipTo(seriesKey: string, index: number) {
    const fraction = this.documentView!.chartLayers.dataLayer.datapointView(seriesKey.toLowerCase(), index)!.x / this.documentView!.chartLayers.width;
    const oldWidth = this.clipWidth;
    this.clipWidth = Number(fraction);
    for (let dpView of this.documentView!.chartLayers.dataLayer.datapointViews) {
      const pointDpView = dpView;
      dpView.completeLayout();
      pointDpView.stopAnimation();
    }
    for (let dpView of this.documentView!.chartLayers.dataLayer.datapointViews) {
      const pointDpView = dpView;
      pointDpView.alwaysClip = true;
      if (pointDpView.x - 1 <= Number(fraction) * this.documentView!.chartLayers.width
        && pointDpView.x - 1 > oldWidth * this.documentView!.chartLayers.width
      ) {
        pointDpView.popInAnimation();
      }
      else if (pointDpView.x - 1 > Number(fraction) * this.documentView!.chartLayers.width) {
        pointDpView.baseSymbolScale = 0;
      }
    }
    loopParaviewRefresh(
      this,
      this._paraState.config.animation.popInAnimateRevealTimeMs,
      50
    );
  }

  render(): TemplateResult {
    return html`
    <svg role="img"
    aria-label= "Press tab to interact with ParaChart"
    height="1"
    width="1"
    viewBox="0 0 1 1"
    xmlns=${SVGNS}
      <rect x="0" y="0" width="1" height="1" fill="none" stroke="none" />
    </svg>
    <div ${ref(this._containerRef)} @fullscreenchange=${() => this._onFullscreenChange()}>
    <svg
        role="application"
        tabindex=${this.disableFocus ? -1 : 0}
        aria-label=${this._documentView ? `${this._documentView.titleText}, accessible chart. Use the arrow keys to navigate.` : 'loading...'}
        ${ref(this._rootRef)}
        xmlns=${SVGNS}
        data-charttype=${this.paraChart.type ?? this.type}
        width=${this.scalable ? '100%' : fixed`${this._viewBox.width}px`}
        height=${this.scalable ? '100%' : fixed`${this._viewBox.height}px`}
        class=${classMap(this._rootClasses())}
        viewBox=${fixed`${this._viewBox.x} ${this._viewBox.y} ${this._viewBox.width} ${this._viewBox.height}`}
        style=${styleMap(this._rootStyle())}
        @focus=${() => {
        if (!this._paraState.config.chart.isStatic) {
          //this.log.info('focus');
          //this.todo.deets?.onFocus();
          //this._paraState.chartInfo.navMap?.visitDatapoints();
        }
      }}
        @keydown=${(event: KeyboardEvent) => this._controller.handleKeyEvent(event)}
        @pointerdown=${(ev: PointerEvent) => this._pointerEventManager?.handleStart(ev)}
        @pointerup=${(ev: PointerEvent) => this._pointerEventManager?.handleEnd(ev)}
        @pointercancel=${(ev: PointerEvent) => this._pointerEventManager?.handleCancel(ev)}
        @pointermove=${(ev: PointerEvent) => this._pointerEventManager?.handleMove(ev)}
        @pointerleave=${(ev: PointerEvent) => {
          // The pointer has left the chart: no gridline is near it any more
          this.updatePlotGridlineHover(null);
          this.requestUpdate();
        }}
        @click=${(ev: PointerEvent | MouseEvent) => this._pointerEventManager?.handleClick(ev)}
        @dblclick=${(ev: PointerEvent | MouseEvent) => this._pointerEventManager?.handleDoubleClick(ev)}
      >
        <defs>
          <g ${ref(this._defsRef)}>
          </g>
          ${svg`${this._seriesCss() ? svg`<style>${this._seriesCss()}</style>` : ''}`}
          ${this._documentView?.horizAxis ? svg`
            <clipPath id="clip-path" >
              <rect
                x=${0}
                y=${0}
                width=${this._documentView.chartLayers ? this.clipWidth * this._documentView.chartLayers.width : 0}
                height=${this._documentView.chartLayers ? this._documentView.chartLayers.height : 0}>
              </rect>
            </clipPath>
          ` : ''
      }
        </defs>
        <metadata data-type="application/jim+json">
          ${this._paraState.jimerator ? JSON.stringify(this._paraState.jimerator.manifest, undefined, 2) : ''}
        </metadata>
        <rect
          ${ref(this._frameRef)}
          id="frame"
          class=${this._paraState.index === 0 ? 'explainer' : nothing}
          pointer-events="all"
          x="0"
          y="0"
          width="100%"
          height="100%"
          @pointerleave=${(ev: PointerEvent) => { this.paraState.clearPopups() }}
        >
        </rect>
        ${this._svgViews.keys().toArray().sort().map(id => {
          const svgView = this._svgViews.get(id)!;
          return svg`
            <view id=${id} viewBox="${fixed`${svgView.x} ${svgView.y} ${svgView.width} ${svgView.height}`}"/>
          `;
        })}
        ${this._paraState.model ? (this._documentView?.render() ?? '') : ''}
      </svg>
      <para-aria-live-region
        ${ref(this._ariaLiveRegionRef)}
        .globalState=${this._globalState}
        .announcement=${this._paraState.announcement}
      ></para-aria-live-region>
      <div
        ${ref(this._fileSavePlaceholderRef)}
        hidden
      ></div>
      </div>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-view': ParaView;
  }
}
