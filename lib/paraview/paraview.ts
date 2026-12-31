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
import { type ChartType, type Datapoint, isPastryType, strToId } from '@fizz/chartsignal-internal';
import { PointerEventManager } from './pointermanager';
import { type ParaChart } from '../parachart/parachart';
import { ParaComponent, type AriaLive, type QueryControls, type QueryMenu, type QueryMenuItem } from '../components';
import type { SourcesDialog } from '../control_panel/dialogs';
import { factText } from '../common/fact';
import type { SourceGroup } from '../common/provenance';
import type { BaseChartInfo } from '../chart_types';
import { operationsFor, placeKey, QUERY_OPERATIONS, queryHeading, usualOperation, type QueryOperation, type QueryTarget } from '../query';
import { voicingSwitchMessage } from '../components/aria_live/reader_presence';
import { HoverSpeech } from '../components/aria_live/hover_speech';
import { readerIsAt } from '../components/aria_live/reader_presence';
import { hostedVoices, hostedStatusNews, type HostedVoiceStatus } from '../speech/hosted_voice';
import { type HotkeyEvent, makeDatapointId } from '../state';
import { AvailableActions } from '../state/action_map';
import { UserPreferenceManager } from '../state/preference_manager';
import { ConfigSetting, ViewBox, type ConfigGroup } from '../config/config_types';
import { defaultConfig } from '../config/config_defaults';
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
// From their own modules, not lib/common/index.ts: that index and utils.ts
// are in an import cycle with this file, and under the unit tests' module
// runner the index copies utils' names while utils is still loading, so
// `fixed` was missing from it ("fixed is not a function" in render()). The
// browser's module loader resolved them anyway; this works in both.
import { loopParaviewRefresh, fixed } from '../common/utils';
import { SVGNS } from '../common/constants';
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
  protected _queryMenuRef = createRef<QueryMenu>();
  protected _sourcesDialogRef = createRef<SourcesDialog>();
  @state() protected _sourceGroups: readonly SourceGroup[] = [];
  // HOVER SPEECH (interim): speaks hover popups through self-voicing
  // (hover_speech.ts; checked after each update, in updated())
  // READY ANNOUNCEMENT: the downloaded voices' last status, and the
  // subscription that tells this chart of changes (connectedCallback())
  protected _hostedStatus: HostedVoiceStatus = 'off';
  protected _hostedUnsub?: () => void;
  protected _hoverSpeech = new HoverSpeech(
    text => this._ariaLiveRegionRef.value?.voicing.speak(text, []));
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

  // The values fullscreen will put back when it ends (the chart's width)
  protected _modeSaved = new Map<string, any>();
  // Saves the user's preferences on the device and restores them. Made and
  // started by the chart (ParaChart._startPreferences(), before its first
  // render), and found here through paraState.preferences. This view used
  // to make it, in its connectedCallback(), during the chart's first render,
  // which made every chart render twice (ParaChart explains).
  protected get _preferenceManager(): UserPreferenceManager | undefined {
    return this._paraState.preferences ?? undefined;
  }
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
      /* THE SEAL: the page's styles don't reach the chart's text. The chart
         is in shadow roots, so the page's selectors can't reach it, but
         inherited properties cross the boundary (italics, capitals, text
         shadow, color, font features, ...). all: initial sets every one of
         them back to its initial value on this element, so nothing from
         outside comes in; the chart's own values (its font and spacing on
         svg.canvas, its fills and strokes) are set below. It leaves custom
         properties alone, so the settings and the properties ParaChart
         sets get through, and direction. The text color is the chart's
         (--chart-text-color, set by ParaChart), for anything drawn in
         currentColor. Like the caption area's (caption.ts); an author can
         let the page's styles in (chart.isPageStyled: the page-styled
         attribute, set in render()). */
      :host(:not([page-styled])) {
        all: initial;
        color: var(--chart-text-color);
        text-decoration: none;
      }
      /* What the query list is placed in */
      #chart-area {
        position: relative;
      }
      /* Its text is HTML, so it doesn't get the chart's font from svg.canvas */
      para-sources-dialog {
        font-family: var(--chart-font-family);
      }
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
      /* The legend's swatches for estimated and projected values
         (status_legend.ts), if they aren't in a series' color, below */
      .status-swatch { fill: none; stroke: var(--label-color); }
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
      /* A visited slice's sketch, or symbol's, takes the visited color,
         below, from its group, in place of its own */
      .datapoint.visited:not(.highlighted):not(.visited-halo) .sketch-hatch,
      .datapoint.visited:not(.highlighted):not(.visited-halo) .sketch-outline { stroke: inherit; }
      .label-leader path { fill: none; }
      use.visited-mark {
       pointer-events: none;
      }
      .bar {
        stroke-width: 0;
      }
      /* Estimated and projected bars (uncertain_bar.ts). A dot is a dash of no
         length, with round ends. */
      .bar.dashed .sketch-outline { stroke-width: 2; stroke-dasharray: 8 5; }
      .bar.dotted .sketch-outline { stroke-width: 2.5; stroke-dasharray: 0 5; }
      .bar.dashed.bold-outline .sketch-outline { stroke-width: 3; }
      .bar.dotted.bold-outline .sketch-outline { stroke-width: 4; stroke-dasharray: 0 8; }
      /* Even lines are on the chart's background color. Every class is needed,
         here and below, to stay that way while visited (.datapoint.visited,
         below), when the lines and outline change color. */
      :is(.datapoint, .status-swatch).bar.uncertain.ruled .sketch > rect {
        opacity: 1;
        fill: var(--background-color);
        stroke-width: 0;
      }
      /* With the pattern palette, only the outline is different */
      :is(.datapoint, .status-swatch).bar.uncertain.dashed > rect {
        stroke-width: 3;
        stroke-dasharray: 8 5;
      }
      :is(.datapoint, .status-swatch).bar.uncertain.dotted > rect {
        stroke-width: 4;
        stroke-dasharray: 0 8;
        stroke-linecap: round;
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
      /* Its dashes are its own (line_pattern.ts): CSS would override them.
         It's in front of the data, but the pointer still reaches the data. */
      .threshold-line {
        pointer-events: none;
      }
      /* Dragging it by touch moves the threshold. Otherwise the browser
         takes the touch over to scroll the page, and cancels the drag. */
      .threshold-handle {
        touch-action: none;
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
         mode's, when it's hidden (ParaState.isFocusRingHidden): the
         reader's own choice, which always stands, or Minimal's, only while
         the other series are dimmed and the visited highlight stands out,
         since then the highlight shows focus inside the chart
         (focus_ring_guard.ts). After the rules above, so it wins over them */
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
      /* A popup that is, or shows, an annotation (Popup.hasAnnotation):
         a dashed outline, with rounded dashes, a little thicker than other
         popups' (which set no width, so draw at SVG's default of 1) */
      .has-annotation .popup-box {
        stroke-dasharray: 4 4;
        stroke-linecap: round;
        stroke-width: 1.5;
        /* A glow in the chart's theme color, all round, instead of other
           popups' dark shadow below and to the right (.popup-box above) */
        filter: drop-shadow(0 0 4px var(--theme-color));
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

  // Self-voicing for the query list. Not an announcement, which a screen reader
  // would say too, after saying the item itself.
  protected _speakInMenu = (text: string) => {
    const voicing = this._ariaLiveRegionRef.value?.voicing;
    if (!text) voicing?.shutUp();
    else if (this._paraState.config.ui.voicing.isEnabled) void voicing?.speak(text, []);
  };

  /**
   * Open the list of what can be asked about where the reader is. Returns false
   * if there's nothing to choose between, or no place for a list.
   */
  openQueryMenu(): boolean {
    // Or go to it, if it's in the exploration bar. In fullscreen, there's only the chart.
    if (!this._isFullscreen && this.paraChart.captionBox.enterQueryBar()) return true;
    const menu = this._queryMenuRef.value;
    const chart = this._paraState.chartInfo?.queriedChart;
    if (!menu || !chart || this.disableFocus || this._paraState.config.chart.isStatic) return false;
    const target = chart.queryTarget;
    const operations = operationsFor(target, chart);
    if (operations.length < 2) return false;
    const { l10n } = this._globalState;
    void menu.show(queryHeading(target, chart, l10n), operations.map(operation => ({
      label: l10n.localize(`messages.query.operations.${operation.id}`),
      choose: () => this._answerQuery(chart, operation, target),
    })), this._boxOf(target), operations.indexOf(usualOperation(target, chart)));
    return true;
  }

  // If there's something to do after an answer, the answer is the heading of a
  // second list, so it's said as that list opens, and not announced as well
  protected _answerQuery(chart: BaseChartInfo, operation: QueryOperation, target: QueryTarget) {
    const { l10n } = this._globalState;
    const next = this._followUps(chart, operation, target);
    if (!next.length) {
      chart.answerQuery(operation, target);
      return;
    }
    const answer = operation.answer(target, chart, l10n).map(factText).join('\r\n');
    this.ariaLiveRegion.noteSaid(answer);
    chart.noticeQuery(operation, target);
    void this._queryMenuRef.value!.show(answer, next, this._boxOf(target));
  }

  /** What can be done after an answer */
  protected _followUps(chart: BaseChartInfo, operation: QueryOperation, target: QueryTarget): QueryMenuItem[] {
    return (operation.next?.(target, chart, this._globalState.l10n) ?? []).map(({ label, url, details, select }) => ({
      label, url,
      choose: details ? returnFocus => void this._showSources(details, returnFocus) : select ? () => this._selectFromQuery(select) : undefined,
    }));
  }

  /** What can be asked about where the reader is, for the exploration bar. None before the chart has loaded, or if it can't be explored. */
  get queryControls(): QueryControls | undefined {
    const chart = this._paraState.chartInfo?.queriedChart;
    if (!chart?.navMap?.cursor || this.disableFocus || this._paraState.config.chart.isStatic) return undefined;
    const { l10n } = this._globalState;
    const about = chart.queryTarget;
    return {
      heading: queryHeading(about, chart, l10n),
      toggleLabel: l10n.localize('messages.query.questions'),
      said: this._paraState.announcement.text,
      place: placeKey(about),
      usual: usualOperation(about, chart).id,
      operations: QUERY_OPERATIONS.map(({ id, isFor }) => ({
        id, label: l10n.localize(`messages.query.operations.${id}`), isAvailable: isFor(about, chart),
      })),
      ask: id => {
        const operation = QUERY_OPERATIONS.find(each => each.id === id)!;
        // Where the reader is now, which may not have been drawn yet
        const target = chart.queryTarget;
        const isAvailable = operation.isFor(target, chart);
        return {
          place: placeKey(target),
          followUps: isAvailable ? this._followUps(chart, operation, target) : [],
          // Announced, unlike in the list, since the bar shows what's announced
          say: () => {
            const before = this._paraState.announcement;
            if (isAvailable) chart.answerQuery(operation, target);
            // Comparing is the only one that can be unavailable
            else this._paraState.announce(l10n.localize('messages.query.nothing_to_compare'));
            const { announcement } = this._paraState;
            return announcement === before ? undefined : announcement.text;
          },
        };
      },
      speak: this._speakInMenu,
      sayPlace: () => void this._paraState.chartInfo.navRunDidEnd(this._paraState.chartInfo.navMap!.cursor!),
      returnFocus: this._focusChart,
    };
  }

  protected async _showSources(groups: SourceGroup[], returnFocus = this._focusChart) {
    this._sourceGroups = groups;
    await this.updateComplete;
    await this._sourcesDialogRef.value!.show();
    returnFocus();
  }

  protected _selectFromQuery(points: Datapoint[]) {
    this._paraState.selectDatapoints(points.map(({ seriesKey, datapointIndex }) => makeDatapointId(seriesKey, datapointIndex)));
    this._paraState.announce(this._globalState.l10n.countMessage('messages.select.total', points.length, { count: `${points.length}` }));
  }

  protected _focusChart = () => this._rootRef.value?.focus({ preventScroll: true });

  /** Where the only datapoint that a query is about is on the screen */
  protected _boxOf({ points }: QueryTarget): DOMRect | undefined {
    if (points.length !== 1) return undefined;
    const view = this._documentView?.chartLayers.dataLayer.datapointView(points[0].seriesKey, points[0].datapointIndex);
    return view ? this._rootRef.value?.querySelector(`#${CSS.escape(view.id)}`)?.getBoundingClientRect() : undefined;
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
    // (The saved preferences were started here; the chart starts them now,
    // before its first render: ParaChart._startPreferences().)
    // Fullscreen's held setting (the chart's width), so a rebuild for a new
    // chart style or new CSS leaves it on top
    // (ParaState._rebuildKeepingChanges()). Set after the preferences were
    // applied, as before; nothing is held yet when they're applied (this
    // view hasn't been in fullscreen), so it makes no difference to them.
    this._paraState.modeHolder = {
      heldPaths: () => [...this._modeSaved.keys()],
      retarget: (path, from, to) => this._retargetModeSaved(path, from, to),
    };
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
    // READY ANNOUNCEMENT: when downloaded voices the reader switched on
    // finish loading (or fail), say so, whether or not the Voice Options
    // dialog is still open. The voices are page-wide, so every chart hears
    // this; only the one the reader is at speaks (reader_presence.ts).
    this._hostedStatus = hostedVoices.status;
    this._hostedUnsub = hostedVoices.subscribe(() => {
      const previous = this._hostedStatus;
      this._hostedStatus = hostedVoices.status;
      const news = hostedStatusNews(previous, this._hostedStatus, hostedVoices.isEnabledByReader);
      if (news && readerIsAt(this)) {
        this._paraState.announce(this._globalState.l10n.localize(
          `cpanel.tabs.audio.voices_dialog.voice_status_hosted_${news}`));
      }
    });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    // (The saved preferences are stopped by the chart now, in its own
    // disconnectedCallback(), since it starts them.)
    this._storeChangeUnsub();
    this._paraState.keymapManager.removeEventListener('hotkeyPress', this._hotkeyListener);
    this._hoverSpeech.dispose();
    this._hostedUnsub?.();
    // (The annotation layers' page-notice listeners were paused here, and
    // resumed in connectedCallback(). The layers no longer listen: their
    // set-up runs once per build, for this chart only, from DocumentView;
    // setUpModelAnnotations() in annotation_layer.ts explains.)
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

  // HOVER SPEECH (interim, hover_speech.ts): every hover popup is drawn by a
  // redraw of this view, so after each one, the hover popups now shown are
  // checked, and a new one is spoken once it has stayed up a moment
  protected updated(changedProperties: PropertyValueMap<any> | Map<PropertyKey, unknown>) {
    super.updated(changedProperties);
    const { isEnabled, isHoverSpoken } = this._paraState.config.ui.voicing;
    this._hoverSpeech.update(this._paraState.popupStore.get('hover'), isEnabled && isHoverSpoken);
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting) {
    this._documentView?.settingDidChange(path, oldValue, newValue);
    switch (path) {
      case 'ui.isFullscreenEnabled':
        this._handleFullscreen(newValue);
        break;
      case 'ui.isLowVisionModeEnabled':
        // ParaState rebuilds the config with or without the mode's values
        // once the settings observers have run (its _restyleIfNeeded(),
        // low_vision_mode.ts), announcing what changes, so each change is
        // handled as usual: fullscreen, the palette, the theme. While the
        // mode is on, a chart style based on Minimal or Sketchbook is built as
        // Standard.
        this._handleLowVisionMode(newValue);
        break;
      case 'chart.style':
        // Chosen by the reader: a style based on Minimal or Sketchbook turns low
        // vision mode off, since they're opposites (not a style applied by a reset,
        // an import, or the saved preferences at load, which low vision
        // mode, if on, just builds as Standard)
        if (!this._preferenceManager?.isProgrammaticUpdate
          && this._paraState.basisOf(newValue as string) !== 'standard'
          && this._paraState.config.ui.isLowVisionModeEnabled) {
          this._paraState.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = false; });
        }
        // ParaState rebuilds the config for the new style once the settings
        // observers have run (its _restyleIfNeeded()), announcing what it
        // changes, so each change is handled below as usual. One redraw
        // after all of them. Announced only when the reader chooses it: not
        // when a saved style is applied as the chart loads (or after Reset
        // or an import), which the preference manager does as a
        // programmatic update.
        // By the name the Style dropdown shows ("Acme Calm", "Minimal")
        if (this._ariaLiveRegionRef.value && !this._preferenceManager?.isProgrammaticUpdate) {
          const l10n = this._globalState.l10n;
          const { options, values } = this._paraState.styleChoices(key => l10n.localize(key));
          const name = options[values.indexOf(newValue as string)] ?? options[0];
          this._paraState.announce(l10n.localize('cpanel.announce.chart_style').replace('{style}', name));
        }
        this._redrawSoon();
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
        if (this._ariaLiveRegionRef.value) {
          this._paraState.announce(this._globalState.l10n.localize(`messages.dyslexia_${newValue ? 'on' : 'off'}`));
        }
        // ParaState rebuilds the config with or without the mode's values
        // once the settings observers have run (its _restyleIfNeeded()),
        // announcing what changes, so each change is handled as usual
        break;
      case 'crosshair.isShown':
        // A crosshair that's hidden (as when Dyslexia mode turns off) goes
        // at once, not on the next pointer move
        if (!newValue) {
          this._paraState.clearCrosshairs();
          this.requestUpdate();
        }
        break;
      default:
        // Highlight Options (highlight.*, and dimming the other series on a
        // visit): the visited style changes the data points' classes,
        // symbols and halos, and the dimming the series', so redraw the chart. Only
        // once the chart exists: at load, a saved chart style or mode is
        // applied (setting these) before there's a chart to draw, which then draws
        // with them anyway. (Redrawing then failed in DocumentView, with no
        // chart info yet.)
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
          // Sketching Options
          || path.startsWith('sketching.')
          || (path.startsWith('grid.') && path !== 'grid.color' && path !== 'grid.opacity'))) {
          this._redrawSoon();
        }
        // A pie's or donut's title moves between its center and above it, or
        // the hole that had it is filled in, or opened (hasCenterTitle())
        if (/^type\.\w+\.centerLabel$/.test(path)
          || (/^type\.\w+\.annularThickness$/.test(path) && (oldValue as number < 1) !== (newValue as number < 1))) {
          this._redrawSoon();
        }
        // A new chart font: DocumentView rebuilds at once, but labels are
        // measured in code, so redraw again once the font has loaded, in
        // case it hadn't (_redrawInFamily())
        if (path === 'chart.fontFamily') {
          this._redrawInFamily(this._paraState.config.chart.fontFamily);
        }
        break;
    }
  }

  // A rebuild changed the value fullscreen would put back for `path` from
  // `from` to `to` (ParaState._rebuildKeepingChanges()): if fullscreen
  // holds it and would put back `from` (or whatever it would put back, when
  // `from` is undefined: a style or mode now sets it), it puts back `to`
  // instead, so ending fullscreen lands on the new chart style or CSS, not
  // the old one.
  protected _retargetModeSaved(path: string, from: ConfigSetting | undefined, to: ConfigSetting) {
    const matches = (value: ConfigSetting) => from === undefined || value === from;
    if (this._modeSaved.has(path) && matches(this._modeSaved.get(path)!)) {
      this._modeSaved.set(path, to);
    }
  }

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

  /**
   * The settings the modes have set for now: fullscreen's, which it puts
   * back when it ends, and Dyslexia mode's and low vision mode's
   * (ParaState.modePaths). The Preferences dialog's Reset all leaves them
   * off its list, since their current values aren't the user's own.
   */
  get modeHeldPaths(): string[] {
    return [...new Set([...this._modeSaved.keys(), ...this._paraState.modePaths])];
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

  // Low vision mode's own settings are worked out by ParaState
  // (low_vision_mode.ts); here, only what isn't a setting: the announcement,
  // and stopping an animation that's running when the mode turns animation
  // off
  protected _handleLowVisionMode(newValue?: ConfigSetting) {
    // Not announced when the mode is set before the chart has rendered (an
    // author's config turning it on at load), as in _handleVoicing()
    if (this._ariaLiveRegionRef.value) {
      this._paraState.announce(this._globalState.l10n.localize(`messages.low_vision_${newValue ? 'on' : 'off'}`));
    }
    if (newValue && this._paraState.config.ui.lowVisionDisableAnimations) {
      this._documentView?.chartLayers.dataLayer.stopAnimation();
    }
  }

  protected _handleVoicing() {
    // A saved preference restored before the chart has rendered (its
    // aria-live region doesn't exist yet) is the starting state, not a
    // change, so it isn't announced. Self-voicing still works once the chart
    // renders.
    if (!this._ariaLiveRegionRef.value) return;
    // READER PRESENCE: announced only when the reader switches it, not when
    // the preference manager does (voicingSwitchMessage())
    const { voicing: { isEnabled }, isTourGuideEnabled } = this._paraState.config.ui;
    const msg = voicingSwitchMessage(isEnabled, isTourGuideEnabled,
      !!this._preferenceManager?.isProgrammaticUpdate);
    if (msg) this.ariaLiveRegion.voicing.speak(this._globalState.l10n.localize(msg), []);
    if (!isEnabled) {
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
        this.ariaLiveRegion.voicing.speak(this._globalState.l10n.localize('messages.tour_guide_on'), []);
        this._paraState.announce(this.paraChart.paraState.caption);
      } else {
        this._paraState.announce(this._globalState.l10n.localize('messages.tour_guide_on'));
      }
      this._paraState.startTourGuide();
      this.paraChart.api.enableTourGuideActions();
    } else {
      // if (this._paraState.settings.ui.isVoicingEnabled) {
      //   this.ariaLiveRegion.voicing.speak('Tour guide disabled.', []);
      // }
      this._paraState.announce(this._globalState.l10n.localize('messages.tour_guide_off'));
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
    if (this._paraState.colors.palette.isPattern) {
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

  registerPattern(name: string): string | undefined {
    const palette = this._paraState.colors.palettes.find(palette => palette.key === 'pattern');
    const patternIndex = palette?.patterns?.findIndex(pattern => pattern.name === name) ?? -1;
    if (!palette?.patterns || patternIndex < 0) return;

    const key = `Pattern${patternIndex}`;
    if (!this._registeredPatternKeys.includes(key)) {
      if (this._defs[key]) {
        throw new Error(`cannot register pattern '${name}': def '${key}' already exists`);
      }
      this.addDef(key, palette.patterns[patternIndex].value as SVGTemplateResult);
      this._registeredPatternKeys.push(key);
    }
    return `url(#${key})`;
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
    const palette = this._paraState.colors.palettes.find(palette => palette.key === 'pattern');
    if (!palette?.patterns) return;
    for (let i = 0; i < palette.patterns.length; i++) {
      const key = `Pattern${i}`;
      if (!this._registeredPatternKeys.includes(key)) {
        if (this._defs[key]) {
          throw new Error(`cannot register pattern: def '${key}' already exists`);
        }
        this.addDef(key, palette.patterns[i].value as SVGTemplateResult);
        this._registeredPatternKeys.push(key);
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
      // The style the chart is built with: Minimal or one based on it (not
      // while low vision mode builds it as Standard)
      'minimal-mode': this._paraState.styleInEffect === 'minimal',
      'focus-inside': isFocusInsideChart(this._paraState.chartInfo?.navMap?.cursor?.type),
      // No focus ring around the chart (static styles): the reader's
      // choice, or Minimal's while its conditions hold (focus_ring_guard.ts)
      'hide-focus-ring': this._paraState.isFocusRingHidden,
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
    // THE SEAL (static styles): sealed unless the author lets the page's
    // styles in
    this.toggleAttribute('page-styled', this._paraState.config.chart.isPageStyled);
    // The chart's names for screen readers, in the controls language, like the
    // messages
    const l10n = this._globalState.l10n;
    return html`
    <svg role="img"
    aria-label=${l10n.localize('messages.chart.press_tab')}
    height="1"
    width="1"
    viewBox="0 0 1 1"
    xmlns=${SVGNS}
      <rect x="0" y="0" width="1" height="1" fill="none" stroke="none" />
    </svg>
    <div id="chart-area" ${ref(this._containerRef)} @fullscreenchange=${() => this._onFullscreenChange()}>
    <svg
        role="application"
        tabindex=${this.disableFocus ? -1 : 0}
        aria-label=${this._documentView
          ? l10n.message('messages.chart.name', { title: this._documentView.titleText })
          : l10n.localize('messages.chart.loading')}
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
          @pointerleave=${(ev: PointerEvent) => {
            // Only what the pointer was showing goes; keyboard, selection
            // and annotation popups stay (this cleared every popup before)
            this.paraState.clearHoverPopups()
            // With the pointer gone, the keyboard is the input in use, so
            // under 'all' the keyboard's popup comes back
            this.paraState.setActiveInput('keyboard');
          }}
        >
        </rect>
        ${Array.from(this._svgViews.keys()).sort().map(id => {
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
      <para-query-menu
        ${ref(this._queryMenuRef)}
        .globalState=${this._globalState}
        .speak=${this._speakInMenu}
        .returnFocus=${this._focusChart}
      ></para-query-menu>
      <para-sources-dialog
        ${ref(this._sourcesDialogRef)}
        .globalState=${this._globalState}
        .groups=${this._sourceGroups}
      ></para-sources-dialog>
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
