/* ParaCharts: ParaState Data Store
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

import { property } from '@lit-app/state';
import { type UserPreferenceManager } from './preference_manager';
import papa from 'papaparse';
import { produceWithPatches, enablePatches, applyPatches, type Patch } from 'immer';
enablePatches();

import { Logger, getLogger } from '@fizz/logger';
import {
  dataFromManifest, type AllSeriesData, type ChartType, isPastryType, isVennType, type Point,
  numberToScaledNumberRounded, SequenceInfo, SeriesAnalysis, clusterObject, facetsFromDataset,
  Model, modelFromExternalData, modelFromInlineData, FacetSignature, PlaneDatapoint,
  planeModelFromInlineData, planeModelFromExternalData, PlaneModel, type Datapoint,
  Facet, FormatType, formatXYDatapointX, formatXYDatapointY, HighlightedSummary, type Highlight,
  formatBox, DatapointAnnotation,
  SequenceAnnotation,
  AxisAnnotation,
  Jimerator,
  hasInlineData,
  strToId
} from '@fizz/chartsignal-internal';

import { BaseState, SettingObserver } from './base_state';
import {
  FORMAT_CONTEXT_SETTINGS, FormatContext,
} from './settings_types';
import { ConfigGroup, ConfigSetting, SettingsInput, Config } from '../config/config_types';
import { SettingsManager, SETTING_ALIASES } from './settings_manager';
import { SettingControlManager } from './settings_controls';
import { chartTypeDefaults } from './settings_defaults';
import { defaultConfig } from '../config/config_defaults';
// The config built in layers, and the author's settings read from a
// manifest or the page
import {
  buildConfig, changedSettings, readAuthorSettings, splitSettings, type ParachartsExtension,
} from './config_cascade';
// Settings from CSS that were ignored, for the Preferences dialog
import { type CssSettingProblem } from './css_settings';
// Minimal's values, the basis of the config when it's the chart style
import { minimalTargets, minimalWriteBack, MINIMAL_PATHS } from './minimal_mode';
import {
  BASE_STYLES, BASE_STYLE_NAMES, baseStylePaths, baseStyleValues, isBaseStyle, isTableStyle, readerWinsOver, styleEditsKey,
  type BaseStyle,
} from './built_in_styles';
// Whether the focus ring is hidden (isFocusRingHidden)
import { isFocusRingHidden, visitedHighlightContrast, HIGHLIGHT_PATHS } from './focus_ring_guard';
import { dyslexiaValues, dyslexiaWriteBack, DYSLEXIA_PATHS, DYSLEXIA_CROSSHAIR } from './dyslexia_mode';
import { lowVisionValues, isLowVisionOption } from './low_vision_mode';
import { isKeptWithAnyStyle, isPerChartSetting, RESOLVED_PATHS, USER_STYLE_PREFIX, type StoredStyle } from './preference_manager';
import { Colors } from '../common/colors';
import { plottedFacets } from '../common/point_status';
import { type NavNodeType } from '../view/layers/data/navigation';
import { type ContrastWarning } from '../common/contrast';
import { type Fact, factsHTML, factText } from '../common/fact';
import { joinStrArray, preciseAdd, preciseMultiply } from '../common/utils';
import { DataSymbols } from '../view/symbol';
import { SeriesPropertyManager } from './series_properties';
import { actionMap } from './action_map';
import { KeymapManager } from './keymap_manager';
import { Popup } from '../view/popup';
import { type DatapointCursor } from '../view/layers/data/navigation';
import { type PathShape } from '../view/shape';
// Which input is in use, for 'all' (popup_activation.ts)
import { type ActiveInput } from '../view/popup_activation';
// The popup and crosshair stores, and who owns a popup (popup_store.ts)
import { PopupStore, type PopupOwner } from './popup_store';
import { describeRun, trendName } from './query_utils';
// Persistent popups: what's kept, and when each shows (persistent_popups.ts)
import {
  type PersistentPopup, type PopupConditions, type PopupSource,
  conditionsHold, popupContext, sameContent, samePersistentPopup, annotationPopupId,
} from './persistent_popups';
import { type GlobalState } from './global_state';
import { type BaseChartInfo, chartInfoClasses, ComboChartInfo, LineChartInfo, PlaneChartInfo, ScatterChartInfo } from '../chart_types';
import { firstDataset, type Manifest } from '../loader/common';
import { ClusterShellView } from '../view/layers';
import { computeLabels } from '../common/axisinfo';
import { Legend } from '../view/legend';
import { Threshold } from '../view/layers/annotation/threshold';
import { resolveLanguages, browserLanguages, type ResolvedLanguages } from '../l10n/languages';
import { isSeriesDimmed as isSeriesDimmedBy } from './series_dimming';
import { ArrowShape } from '../view/shape/arrow';

export type DataState = 'initial' | 'pending' | 'complete' | 'error';

// Settings an author may set that are never part of their style's overlay
// (ParaState._authorLookPaths): the mode and feature switches, Minimal's and
// Dyslexia mode's own settings, the style choice and basis, and how the
// Chart Style dialog shows its list (controlPanel.isStyleListView). Nor are
// they listed for Standard (styleSettings()) or put into the reader's own
// styles (writeBackToOverlay())
const NOT_STYLE_SETTINGS = /^(ui\.is\w+Enabled|chart\.isTactileEnabled|chart\.style(Basis)?|controlPanel\.isStyleListView)$|^ui\.(minimal|dyslexia)\./;

/** What sets a setting over the authored config: the chart style (Minimal, another built-in style, the author's style, one of the reader's own), Dyslexia mode, or low vision mode */
export type OverlayOwner = 'minimal' | 'builtIn' | 'author' | 'custom' | 'dyslexia' | 'lowVision';

/** A setting the chart style sets (ParaState.styleSettings()) */
export interface StyleSetting {
  path: string;
  value: ConfigSetting;
  /**
   * Where the value comes from: the style itself; the reader's change to
   * the style (which the Chart Style dialog's Reset forgets); or the
   * reader's saved preference, which applies on every chart
   */
  from: 'style' | 'change' | 'preference';
}

export type AnnounceTarget = 'all' | 'sr' | 'sv' | 'voice' | 'explorationbar';

// This mostly exists so that each new announcement will be considered
// distinct, even if the text is the same
export interface Announcement {
  text: string;
  html: string;
  /** What it says, if that's facts, for the exploration bar to show as a list or sentences */
  facts?: readonly Fact[];
  highlights: Highlight[];
  clear?: boolean;
  startFrom: number;
  target: AnnounceTarget;
}

export interface RangeHighlight {
  startPortion: number;
  endPortion: number;
}

export interface LineBreak {
  startPortion: number;
  index: number;
  seriesKey: string;
}

export interface TrendLine {
  startPortion: number;
  endPortion: number;
  startIndex: number;
  endIndex: number;
  seriesKey: string;
}

export interface SparkBrailleInfo {
  data: string;
  isProportional?: boolean;
  isBar?: boolean;
  /** The series to name in the strip's label, or '' for no label */
  currentSeries: string;
  /** The series the data comes from, or null if it's not from one */
  seriesKey: string | null;
}

export interface HighlightAxisOptions {
  tierIndex: number;
  labelIndex: number;
  orientation: "horiz" | "vert";
}

const synchronizedSettings = [
  'ui.isFullscreenEnabled',
  'ui.isLowVisionModeEnabled',
  'color.isDarkModeEnabled',
  'chart.fontSize',
  'color.colorPalette',
  // Dark mode's own palette (palette_choice.ts), kept alongside the palette
  'color.darkPalette',
  'grid.vertStrokeWidth',
  'chart.width',
  'chart.height',
];

// NB: Must be disallowed in series keys
const DATAPOINT_ID_SEP = '@';

/**
 * Convert a datapoint ID string of format `${seriesKey}@${index}` into a DatapointCursor.
 * @param id - The ID
 * @returns DatapointCursor
 */
export function datapointIdToCursor(id: string): DatapointCursor {
  const [seriesKey, index] = id.split(DATAPOINT_ID_SEP);
  return {
    seriesKey,
    index: parseInt(index)
  };
}

/**
 * Make a datapoint ID string.
 * @param seriesKey - Series key
 * @param index - Datapoint index
 * @returns Datapoint ID string
 */
export function makeDatapointId(seriesKey: string, index: number): string {
  return `${seriesKey}${DATAPOINT_ID_SEP}${index}`;
}

/**
 * Make a sequence ID string.
 * @param seriesKey - Series key
 * @param index1 - Index of first sequence point.
 * @param index2 - Index of second sequence point (not included in sequence).
 * @returns Sequence ID string
 */
export function makeSequenceId(seriesKey: string, index1: number, index2: number): string {
  return `${seriesKey}${DATAPOINT_ID_SEP}${index1}-${index2}`;
}

/**
 * One crosshair: its lines and its axis value labels, drawn together and
 * removed together. The same shape as the old `crossHairs` array's items,
 * now with a name so the crosshair store can say what it holds.
 */
export interface Crosshair {
  id: string;
  // The labels are ordinary Popups; the lines are PathShapes
  popups: Array<PathShape | Popup>;
}

export class ParaState extends BaseState {
  readonly symbols = new DataSymbols();

  @property() darkMode = false;
  @property() announcement: Announcement = { text: '', html: '', highlights: [], startFrom: 0, target: 'all' };
  // Every popup on the chart, by owner and id (popup_store.ts says why).
  // These replace four arrays (popups, focusPopups, selectPopups,
  // crossHairs) that any code could push onto or splice out of. There are
  // deliberately no getters under the old names: `paraState.popups.push(p)`
  // on a getter's copy would compile and silently do nothing, while with the
  // names gone the compiler finds every old use.
  // Not @property(): the arrays' push() and splice() never triggered a
  // redraw anyway (Lit only notices a field being given a new value), so
  // redraws stay with the callers that ask for them, as before.
  readonly popupStore = new PopupStore<Popup>();
  readonly crosshairStore = new PopupStore<Crosshair>();
  // Persistent popups, as descriptions, by id (persistent_popups.ts says
  // why descriptions, not Popups). PopupLayer builds the popups from them.
  // A new Map each time one is added or removed, never one changed in
  // place: PopupLayer rebuilds when this object changes, so a change made
  // in place would go unnoticed.
  protected _persistentPopups: ReadonlyMap<string, PersistentPopup> = new Map();
  // For persist(): the number in the next made-up id
  protected _nextPersistentId = 1;

  /**
   * Settings whose controls are highlighted, by path: those the chart style
   * sets, while a dialog opened from the Chart Style dialog is showing
   * (ParaControlPanel.openSettingsDialog). Empty otherwise.
   */
  @property() highlightedSettings: ReadonlySet<string> = new Set();

  /**
   * What a control for `path` is described as while it's highlighted
   * (highlightedSettings): "set by the chart style", localized; undefined
   * otherwise. Controls take it as their aria-description, and that
   * attribute is also what draws the highlight (dialogLayoutStyles), so a
   * screen reader is told what the highlight shows, and the two can't
   * disagree.
   */
  styleSetDescription(path: string): string | undefined {
    return this.highlightedSettings.has(path)
      ? this._globalState.l10n.localize('cpanel.tabs.chart.style_dialog.set_by_style')
      : undefined;
  }

  /**
   * Whether a dialog opened from the Chart Style dialog is showing
   * (ParaControlPanel.openSettingsDialog): while one of the reader's own
   * styles is the chart style, every change made there goes into it
   * (writeBackToOverlay())
   */
  isEditingStyle = false;

  /**
   * Bumped when the reader's own styles change (made, renamed, deleted) but
   * the config doesn't, so the Style dropdowns show the new list
   */
  @property() customStylesVersion = 0;

  /**
   * The chart's preference manager (set by ParaView), so the Control Panel
   * and the API can export and import the user's saved preferences
   */
  // Null until ParaView's connectedCallback() creates the manager; callers
  // check for it. Not a reactive @property: nothing renders from it.
  preferences: UserPreferenceManager | null = null;

  /**
   * The page size in effect: chart.tactilePageSize in tactile mode,
   * chart.pageSize otherwise.
   */
  get pageSize() {
    const chart = this.config.chart;
    return chart.isTactileEnabled ? chart.tactilePageSize : chart.pageSize;
  }
  @property() sparkBrailleInfo: SparkBrailleInfo | null = null;
  @property() clusterAnalyses: clusterObject[] | null = null;
  @property() frontSeries = '';
  @property() frontDatapoints: Datapoint[] = [];
  @property() pointerCoords: Point = { x: 0, y: 0 }
  /**
   * The pointer that's dragging something in the chart now, if any. Its
   * capture has to be left alone until it lets go (PointerEventManager's
   * handleMove() explains). Nothing is drawn from it, so it isn't a property.
   */
  dragPointerId: number | null = null;
  // GRIDLINE HOVER: the ids of the gridlines hovered now (the pointer on
  // one, or on its tick label), drawn at their hover width
  // (grid.horizStrokeWidth, grid.vertStrokeWidth). Replaced, never changed
  // in place, so setting it redraws.
  @property() hoveredGridlines: readonly string[] = [];

  // The input in use now, pointer or keyboard (popup_activation.ts,
  // ActiveInput). @property(), so a change redraws: under 'all' it decides
  // whose popup shows. The keyboard to start with, since nothing's hovered.
  @property() protected _activeInput: ActiveInput = 'keyboard';
  @property() isTitleHighlighted = false;
  @property() isHorizontalAxisHighlighted = false;
  @property() isVerticalAxisHighlighted = false;
  @property() isEastLegendHighlighted = false;
  @property() isWestLegendHighlighted = false;
  @property() isNorthLegendHighlighted = false;
  @property() isSouthLegendHighlighted = false;

  @property() protected _caption: HighlightedSummary = { text: '', html: '' };
  @property() protected _pinnedSeriesKey: string | null = null;
  @property() protected _pinnedBubbleSize: string | null = null;
  @property() protected _pinnedCluster: number | null = null;
  @property() protected _dimmedSeries: string[] = [];
  @property() protected _hiddenSeries: string[] = [];
  @property() protected _hiddenBubbleSize: string[] = [];
  @property() protected _hiddenCluster: number[] = [];
  @property() protected focused = 'chart';
  @property() protected selected = null;
  @property() protected queryLevel = 'default';
  /** `${seriesKey}-${index}` */
  @property() protected _visitedDatapoints = new Set<string>();
  // What the visited points were visited as (see visit())
  protected _visitType: NavNodeType = 'datapoint';
  protected _prevVisitedDatapoints = new Set<string>();
  protected _everVisitedDatapoints = new Set<string>();
  @property() protected _highlightedDatapoints = new Set<string>();
  @property() protected _lowlightedDatapoints = new Set<string>();
  @property() protected _hiddenDatapoints = new Set<string>();
  _prevHighlightedElements = new Set<string>();
  @property() protected _selectedDatapoints = new Set<string>();
  @property() protected _crosshairedDatapoints = new Set<string>();
  @property() protected _prevSelectedDatapoints = new Set<string>();
  @property() protected _dataSpaceCrosshairs = new Set<{ x: string, y: string }>();
  /** `${seriesKey}-${index1}-${index2}` */
  @property() protected _highlightedSequences = new Set<string>();
  @property() protected _highlightedIntersections = new Set<number>();
  @property() protected _highlightedClusters = new Set<number>();
  @property() protected _highlightedAxisLabels = new Set<HighlightAxisOptions>();
  @property() protected _rangeHighlights: RangeHighlight[] = [];
  @property() protected _modelLineBreaks: LineBreak[] = [];
  @property() protected _userLineBreaks: LineBreak[] = [];
  @property() protected _modelTrendLines: TrendLine[] = [];
  @property() protected _userTrendLines: TrendLine[] = [];
  @property() protected _clusterShellViews: ClusterShellView[] = [];

  @property() protected _thresholds: Threshold[] = [];
  @property() protected _arrows: ArrowShape[] = [];
  @property() _selectedAnnotations: string[] = [];
  protected _data: AllSeriesData | null = null;
  protected _dataState: DataState = 'initial';
  protected _settingControls = new SettingControlManager(this);
  protected _settingObservers: { [path: string]: SettingObserver[] } = {};
  protected _manifest: Manifest | null = null;
  // The config as the author made it (see authoredConfig)
  protected _authoredConfig!: Config;
  protected _originalManifest: Manifest | null = null;
  protected _jimerator: Jimerator | null = null;
  protected _model: Model | null = null;
  protected _comboModel: Model | null = null;
  protected _facets: FacetSignature[] | null = null;
  protected _type: ChartType = 'line';
  protected _title = '';
  protected _seriesProperties: SeriesPropertyManager;
  protected _comboSeriesProperties: SeriesPropertyManager;
  protected _colors: Colors;
  protected _keymapManager = new KeymapManager(actionMap);
  //protected _summarizer!: Summarizer;
  protected _legendID: number = 0;
  protected _markerID: number = 0;
  protected log: Logger = getLogger("ParaState");
  protected _chartInfo!: BaseChartInfo;
  protected _seriesAnalyses: Record<string, SeriesAnalysis | null> = {};
  protected _comboChartInfo: LineChartInfo | null = null;
  protected _currentDataset = 0;
  _legends: Legend[] = [];
  public idList: Record<string, boolean> = {};

  /** Runtime contrast warnings from the last UserPreferenceManager resolution. Empty when all colors pass. */
  @property() colorContrastWarnings: ContrastWarning[] = [];

  constructor(
    protected _globalState: GlobalState,
    protected _inputSettings: SettingsInput,
    // suppleteSettingsWith?: DeepReadonly<Settings>
  ) {
    super();
    this._createSettings(_inputSettings);
    this._colors = new Colors(this);
    this._seriesProperties = new SeriesPropertyManager(this);
    this._comboSeriesProperties = new SeriesPropertyManager(this, true);
    //this._getUrlAnnotations();
  }

  get dataState(): DataState {
    return this._dataState;
  }

  set dataState(dataState: DataState) {
    this._dataState = dataState;
  }

  get data(): AllSeriesData | null {
    return this._data;
  }

  set data(data: AllSeriesData | null) {
    this._data = data;
    this.postNotice('setData', data);
  }

  get globalState() {
    return this._globalState;
  }

  get settingControls() {
    return this._settingControls;
  }

  /**
   * The config as the author made it: the general defaults, this chart
   * type's, then the manifest's and the page's settings, as built by
   * _createSettings(), before the reader's saved preferences, the modes, or
   * any change since. Reset goes back to these values (authoredValue()).
   */
  get authoredConfig(): Config {
    return this._authoredConfig;
  }

  /**
   * A setting's value as the author made it (authoredConfig): what Reset
   * puts it back to. Undefined for a path that isn't a chart-wide setting.
   */
  authoredValue(path: string): ConfigSetting | undefined {
    try {
      return SettingsManager.get(path, this._authoredConfig as unknown as ConfigGroup);
    } catch {
      return undefined;
    }
  }

  get type() {
    return this._type;
  }

  get manifest() {
    return this._manifest;
  }

  /**
   * The manifest as the author wrote it (the chart changes its own copy), with
   * the records filled in if they were loaded from a file, so that its
   * provenance can say where they came from.
   */
  get manifestWithRecords(): unknown {
    const { originalManifest, model } = this;
    if (this._withRecords?.originalManifest !== originalManifest || this._withRecords?.model !== model) {
      this._withRecords = { originalManifest, model, manifest: this._fillRecords() };
    }
    return this._withRecords!.manifest;
  }

  // Kept until either changes, since it's asked for about every datapoint
  private _withRecords?: { originalManifest: Manifest | null; model: Model | null; manifest: unknown };

  private _fillRecords(): unknown {
    const { originalManifest, model } = this;
    const [dataset, ...others] = originalManifest?.jim.datasets ?? [];
    if (!model || !dataset || dataset.series.every(({ records }) => records)) return originalManifest;
    const series = dataset.series.map(each => each.records ? each : {
      ...each,
      // The model's keys are made from the manifest's: "industry" from "Industry"
      records: model.series.find(({ key }) => key === strToId(each.key))?.datapoints.map(point =>
        Object.fromEntries(Object.keys(dataset.facets).map(key => [key, point.facetBox(key)?.raw]))),
    });
    return { ...originalManifest, jim: { ...originalManifest!.jim, datasets: [{ ...dataset, series }, ...others] } };
  }

  get originalManifest() {
    return this._originalManifest;
  }

  get model() {
    return this._model;
  }

  get comboModel() {
    return this._comboModel;
  }

  get title() {
    return this._title;
  }

  get jimerator() {
    return this._jimerator;
  }

  get seriesProperties() {
    return this._seriesProperties;
  }

  get comboSeriesProperties() {
    return this._comboSeriesProperties;
  }

  get colors() {
    return this._colors;
  }

  get keymapManager() {
    return this._keymapManager;
  }

  get rangeHighlights() {
    return this._rangeHighlights;
  }

  get modelLineBreaks() {
    return this._modelLineBreaks;
  }

  get userLineBreaks() {
    return this._userLineBreaks;
  }

  get modelTrendLines() {
    return this._modelTrendLines;
  }

  get userTrendLines() {
    return this._userTrendLines;
  }

  get clusterShellViews() {
    return this._clusterShellViews;
  }

  set clusterShellViews(views: ClusterShellView[]) {
    this._clusterShellViews = views;
  }

  get caption() {
    return this._caption;
  }

  get thresholds() {
    return this._thresholds;
  }

  // LANGUAGE OPTIONS: the description, controls and speech languages in
  // effect, from the ui.* language settings and the browser's languages
  // Worked out on every read, not stored, so it always matches the settings
  // and the browser. It's cheap, but it runs on every localized string.
  get languages(): ResolvedLanguages {
    const ui = this.config.ui;
    return resolveLanguages({
      isCustomLanguageEnabled: ui.isCustomLanguageEnabled,
      language: ui.language,
      parts: {
        descriptions: ui.isDescriptionLanguageEnabled,
        chart: ui.isChartLanguageEnabled,
        controls: ui.isControlsLanguageEnabled,
        voice: ui.isVoiceLanguageEnabled,
      },
    }, browserLanguages());
  }

  get arrows() {
    return this._arrows;
  }

  async setCaption(summary?: HighlightedSummary): Promise<void> {
    if (this.dataState === 'complete') {
      if (summary !== undefined) {
        this._caption = summary;
      } else {
        const shouldGetConcise = this.config.description.captionFormat === 'concise';
        const generatedSummary = await (shouldGetConcise
          ? this._chartInfo.summarizer.getConciseSummaryHighlighted()
          : this._chartInfo.summarizer.getChartSummaryHighlighted()
        );
        if (generatedSummary !== undefined) {
          this._caption = generatedSummary;
        } else {
          this._caption = { text: '', html: '' };
        }
      }
    }
  }

  nextLegendID(): number {
    return this._legendID++;
  }

  nextMarkerID(): number {
    return this._markerID++;
  }

  resetLegendID(): void {
    this._legendID = 0;
  }

  resetMarkerID(): void {
    this._markerID = 0;
  }

  get index(): number {
    return this._globalState.paraStates.indexOf(this);
  }

  get chartInfo() {
    return this._chartInfo;
  }

  get seriesAnalyses() {
    return this._seriesAnalyses;
  }

  get comboChartInfo() {
    return this._comboChartInfo;
  }

  get currentDataset(): number {
    return this._currentDataset;
  }

  set currentDataset(currentDataset: number) {
    this._currentDataset = currentDataset;
  }

  createChartInfo() {
    if (this._manifest!.jim.datasets.length > 1) {
      this._chartInfo = new ComboChartInfo(this.type, this);
      this._comboChartInfo = new LineChartInfo('line', this);
    } else {
      this._chartInfo = new chartInfoClasses[this.type](this.type, this);
    }
  }

  updateContrastWarnings(warnings: ContrastWarning[]): void {
    this.colorContrastWarnings = warnings;
  }

  private _configResetCallbacks = new Set<() => void>();

  onConfigReset(cb: () => void): () => void {
    this._configResetCallbacks.add(cb);
    return () => this._configResetCallbacks.delete(cb);
  }

  /**
   * Build the config from scratch, in the cascade's order
   * (config_cascade.ts): the general defaults, this chart type's own
   * defaults (settings_defaults.ts), then the author's settings, from the
   * manifest's extensions.paracharts (`extension`) and then the page's own
   * (`inputSettings`: the `config` and the CSS custom properties), each
   * split into the chart's look and its per-chart settings
   * (_buildAuthoredConfig()). Then the config-reset callbacks run:
   * UserPreferenceManager applies the reader's saved preferences over all
   * of it and turns saved modes on. So the reader's preferences beat the
   * author's, as the cascade has it. Minimal and Dyslexia mode, if the
   * author starts the chart in them, are worked out before the callbacks
   * (_rebuildKeepingChanges()), and so is low vision mode, which stays on
   * if it was on: it isn't saved or authored, so a build from scratch would
   * turn it off. The reader's saved preferences are still applied by the
   * callbacks, so they're announced, rather than built in as the cascade's
   * reader layer (dropped from the plan, 2026-12-16: no visible gain).
   */
  protected _createSettings(inputSettings: SettingsInput, extension?: ParachartsExtension) {
    // Undefined while the constructor builds the first config
    const wasLowVision = this.config?.ui.isLowVisionModeEnabled;
    // Clear instance-scoped overrides for any instance IDs owned by this ParaState
    SettingsManager.clearInstanceOverrides();
    this.idList = {};
    SettingsManager.clearMergedCache();
    const config = this._buildAuthoredConfig(inputSettings, extension);
    this._overlayValues.clear();
    this._overlayOwners.clear();
    // A copy, kept unchanged whatever happens to the live config
    this._authoredConfig = structuredClone(config);
    // Low vision mode as it was, without announcing it: the mode didn't change
    if (wasLowVision !== undefined) config.ui.isLowVisionModeEnabled = wasLowVision;
    this.config = config;
    // The overlays (the chart style, Dyslexia mode if the author starts the
    // chart in it, low vision mode): a silent rebuild works them out
    this._rebuildKeepingChanges(inputSettings, extension);
    this._configResetCallbacks.forEach(cb => cb());
  }

  /**
   * The config for the chart style chosen: the general defaults, this
   * chart type's, the style's basis (Minimal's values, when the style in
   * effect is Minimal), then the author's look (the page's CSS, the
   * manifest's settings and the page's own, each split into the chart's look
   * and its per-chart settings), unless the style chosen drops it. Settings
   * the config doesn't have, and values that aren't strings, numbers or
   * booleans, are dropped (splitSettings()); an author's style can't hide
   * the focus ring or choose the reader's style (readAuthorSettings()).
   *
   * `choice` is the chart style the reader has chosen (chart.style), if
   * they have; else the author's. With the author's ('author', or
   * 'asAuthored'), the basis is the author's (chart.styleBasis) and their
   * look is included. With 'standard' or 'minimal', the author's look is
   * dropped, all of it, and only what's kept with any style stays: the
   * per-chart settings (size, y-range, data columns), the content, the page
   * behavior, and the modes (isKeptWithAnyStyle(), #1520). The config keeps chart.style at its default
   * ('author'), so Reset all goes back to the author's style, but the other
   * settings are the chosen style's, so resetting one goes back to that
   * style's value. The reader's own changes to Minimal aren't part of it:
   * the rebuild puts them on top (_rebuildKeepingChanges()).
   */
  protected _buildAuthoredConfig(inputSettings: SettingsInput, extension?: ParachartsExtension,
    choice?: string): Config {
    // Kept for a rebuild when the CSS changes (setCssSettings()). The
    // extension is a copy, as the manifest had it when the chart loaded:
    // every announced change is written into the manifest's own settings
    // (_syncPatchesToManifest()), so a rebuild from the manifest itself would
    // take the reader's choices, and CSS that arrived late, as the author's.
    this._pageSettings = inputSettings;
    this._extension = extension && structuredClone(extension);
    // Each split into the author's look and what's kept with any style
    // (isKeptWithAnyStyle(): per-chart settings, and those that aren't look)
    const css = splitSettings(this._cssSettings, isKeptWithAnyStyle);
    const author = readAuthorSettings(extension, isKeptWithAnyStyle);
    const page = splitSettings(inputSettings, isKeptWithAnyStyle);
    // The page's config can't choose the reader's style either (CSS can't:
    // CSS_FORBIDDEN), nor hide the focus ring: only the reader, or Minimal
    // with its conditions (focus_ring_guard.ts), can
    delete page.look['chart.style'];
    delete page.look['ui.isHideSystemFocusRing'];
    // nor the edition's branding (edition_theme.ts)
    delete page.look['chart.isFizzBranded'];
    // The page's CSS, then the manifest's settings, then the page's own
    // (its `config`): a chart's own manifest is more specific than a
    // site-wide or organization style sheet
    const look = { ...css.look, ...author.style?.settings, ...page.look };
    this._authorStyle = author.style || Object.keys(look).length
      ? { name: author.style?.name ?? '' } : undefined;
    // What the author's style sets: its overlay's settings, with Minimal's
    // when it's based on Minimal (_overlays()). Not the modes' switches or
    // their own settings, nor the style choice: those are saved as they
    // always are, not as changes to the style
    this._authorLookPaths = Object.keys(look).filter(path => !NOT_STYLE_SETTINGS.test(path));
    const basis = look['chart.styleBasis'];
    this._authorBasis = isBaseStyle(basis) ? basis : 'standard';
    // One of the reader's own styles that's gone (deleted, say): the default
    const custom = this._customStyle(choice);
    if (choice?.startsWith(USER_STYLE_PREFIX) && !custom) choice = 'author';
    const dropLook = isBaseStyle(choice) || !!custom;
    const layers = {
      typeDefaults: this._type ? chartTypeDefaults[this._type] : undefined,
      style: dropLook ? {} : look,
      chart: { ...css.chart, ...author.chart, ...page.chart },
    };
    // Built once without a basis, to read Minimal's values from; then again
    // with the basis's values under everything the author set, unless it's
    // Standard, which has none
    const plain = buildConfig(defaultConfig, layers).config;
    this._choiceInEffect = choice ?? 'author';
    this._styleInEffect = custom ? custom.basis : isBaseStyle(choice) ? choice : this._authorBasis;
    if (this._styleInEffect === 'standard') return plain;
    return buildConfig(defaultConfig, {
      ...layers,
      basis: baseStyleValues(this._styleInEffect, plain as unknown as ConfigGroup),
    }).config;
  }

  // The author's style, if the chart has one (a manifest's style, or any
  // appearance setting from the manifest, the page's CSS or its config),
  // with its name ('' when it has none); and the reader's choice of style
  // the config was last built for
  protected _authorStyle?: { name: string };
  protected _authorBasis: BaseStyle = 'standard';
  protected _authorLookPaths: string[] = [];
  protected _choiceInEffect = 'author';

  /** The author's style, if the chart has one, with its name ('' if unnamed) */
  get authorStyle(): Readonly<{ name: string }> | undefined {
    return this._authorStyle;
  }

  // One of the reader's own styles, by its key (chart.style), if it's that
  // and it exists
  protected _customStyle(choice: string | undefined): StoredStyle | undefined {
    if (!choice?.startsWith(USER_STYLE_PREFIX)) return undefined;
    return this.preferences?.customStyles[choice];
  }

  /** Whether the chart has an author's style, so the built-in styles drop a look */
  get hasAuthorStyle(): boolean {
    return !!this._authorStyle;
  }

  /**
   * The Style dropdown's entries for this chart, as `options` (shown) and
   * `values` (chart.style). With an author's style: it, by its name
   * ("Author" when it has none, or its name is a built-in style's), the
   * built-in styles (BASE_STYLES), the reader's own, and As authored.
   * Without one: the built-in styles and the reader's own, where Standard is the
   * default ('author', the same look), so choosing it forgets a saved
   * Standard instead of saving one; but a Standard saved on another chart
   * shows as chosen. A style based on another says so ("Desert (Minimal)");
   * one of the reader's named like the author's style is marked as theirs
   * ("Calm (Minimal, mine)").
   */
  styleChoices(localize: (key: string) => string): { options: string[]; values: string[] } {
    // The built-in styles' names, in the controls language
    const nameOf = (style: BaseStyle) => localize(`cpanel.tabs.chart.style_${style}`);
    const builtIn = BASE_STYLES.map(nameOf);
    // A name with what's in parentheses after it: its basis if it isn't
    // Standard, and "mine"
    const label = (name: string, basis: BaseStyle, mine = false) => {
      const notes = [...basis !== 'standard' ? [nameOf(basis)] : [],
        ...mine ? [localize('cpanel.tabs.chart.style_mine')] : []];
      return notes.length ? `${name} (${notes.join(', ')})` : name;
    };
    const authorName = this._authorStyle ? this.styleName(localize, 'author').toLowerCase() : undefined;
    const custom = Object.entries(this.preferences?.customStyles ?? {});
    const customOptions = custom.map(([, style]) =>
      label(style.name, style.basis, style.name.trim().toLowerCase() === authorName));
    const customValues = custom.map(([key]) => key);
    if (this._authorStyle) {
      // The strings are lowercase, like the others; a dropdown entry is
      // capitalized, like Standard and Minimal
      const asAuthored = localize('cpanel.tabs.chart.style_as_authored');
      return {
        options: [
          label(this.styleName(localize, 'author'), this._authorBasis),
          ...builtIn, ...customOptions, asAuthored.charAt(0).toUpperCase() + asAuthored.slice(1),
        ],
        values: ['author', ...BASE_STYLES, ...customValues, 'asAuthored'],
      };
    }
    return {
      options: [...builtIn, ...customOptions],
      values: BASE_STYLES.map((style): string =>
        style === 'standard' && this.config.chart.style !== 'standard' ? 'author' : style).concat(customValues),
    };
  }

  /**
   * A style's own name, without its basis: the author's ("Author" when it
   * has none, or its name is a built-in style's, as an author's copy of
   * Minimal keeps its name until they rename it), a built-in style's, or one
   * of the reader's. For New's copy name. `choice` is a chart.style value;
   * the style in effect if it's left out.
   */
  styleName(localize: (key: string) => string, choice: string = this._choiceInEffect): string {
    const custom = this._customStyle(choice);
    if (custom) return custom.name;
    if (isBaseStyle(choice)) return localize(`cpanel.tabs.chart.style_${choice}`);
    if (!this._authorStyle) return localize('cpanel.tabs.chart.style_standard');
    const name = this._authorStyle.name.trim();
    if (name && !isBaseStyle(name.toLowerCase())) return name;
    const author = localize('cpanel.tabs.chart.style_author');
    return author.charAt(0).toUpperCase() + author.slice(1);
  }

  /** The built-in style the style in effect is based on */
  get styleBasis(): BaseStyle {
    return this.basisOf(this._choiceInEffect);
  }

  // The chart style the config is built for: the reader's choice, except
  // that one with another basis is built as Standard while low vision mode
  // is on, since Minimal's and Sketchbook's thin lines are its opposite. So is
  // one based on Sketchbook while tactile mode is on, which needs plain, solid
  // lines (but As authored is always the author's own). The choice itself
  // (chart.style) stays, so the style is back when the mode turns off.
  protected _buildChoice(): string {
    const choice = this.config.chart.style;
    const basis = this.basisOf(choice);
    const isPlain = (this.config.ui.isLowVisionModeEnabled && basis !== 'standard')
      || (this.config.chart.isTactileEnabled && basis === 'sketchbook' && choice !== 'asAuthored');
    return isPlain ? 'standard' : choice;
  }

  /** Whether chart.style `choice` would put Minimal's values under the chart */
  isMinimalChoice(choice: string): boolean {
    return this.basisOf(choice) === 'minimal';
  }

  /** The built-in style that chart.style `choice` is, or is based on */
  basisOf(choice: string): BaseStyle {
    if (isBaseStyle(choice)) return choice;
    return this._customStyle(choice)?.basis ?? this._authorBasis;
  }

  // The name the reader's changes to the style in effect are saved under
  // (UserPreferenceManager.styleEdits()): the author's style's, or a
  // built-in style's from the table (built_in_styles.ts). Undefined for a
  // style whose changes aren't saved there: Standard, Minimal, As authored,
  // and the reader's own.
  protected get _styleEditsName(): string | undefined {
    if (isTableStyle(this._choiceInEffect)) return styleEditsKey(this._choiceInEffect);
    return this._choiceInEffect === 'author' ? this._authorStyle?.name : undefined;
  }

  // The chart style the config was last built for (the reader's choice,
  // else the author's); and the settings Minimal and Dyslexia mode set (the
  // overlays) as the last rebuild set them, with which of the two set each:
  // what's on the chart if nothing has changed them since
  protected _styleInEffect: BaseStyle = 'standard';
  protected _overlayValues = new Map<string, ConfigSetting>();
  protected _overlayOwners = new Map<string, OverlayOwner>();

  /** The chart style the config is built for: the reader's choice, else the author's */
  get styleInEffect(): string {
    return this._styleInEffect;
  }

  /**
   * The settings Dyslexia mode and low vision mode set now, and won't put
   * back when they turn off (their values are the modes', not the
   * reader's). The Preferences dialog's Reset all leaves them off its list.
   */
  get modePaths(): string[] {
    // Theirs, and the crosshair's starting target and width under Dyslexia
    // mode, which are the only overlay values with no owner
    return [...this._overlayValues.keys()].filter(path => !this._overlayOwners.has(path)
      || ['dyslexia', 'lowVision'].includes(this._overlayOwners.get(path)!));
  }

  /**
   * Whether the chart style (Minimal, or the author's style) or Dyslexia
   * mode sets `path` now, so a saved value for it (the reader's for
   * Standard) isn't applied over theirs
   */
  overlayOwns(path: string): boolean {
    return this._overlayOwners.has(path);
  }

  /**
   * Whether the chart's focus ring is hidden: ui.isHideSystemFocusRing,
   * guarded (focus_ring_guard.ts). The reader's own choice to hide it
   * always stands; otherwise only Minimal hides it, while the other series
   * are dimmed and the visited highlight stands out. ParaView's
   * hide-focus-ring class reads this.
   */
  get isFocusRingHidden(): boolean {
    const config = this.config;
    // ParaView reads this on every render of the chart's classes: with
    // nothing hiding the ring, ask nothing else. Otherwise the reader's
    // saved settings are read once, for all the "who chose it" questions,
    // and the highlight's contrast is worked out only if the rule needs it.
    if (!config.ui.isHideSystemFocusRing) return false;
    const saved = this._savedValues();
    const isReaders = (path: string) => this.isReadersSetting(path, saved);
    return isFocusRingHidden({
      hide: true,
      isReadersHide: isReaders('ui.isHideSystemFocusRing'),
      isMinimal: this.styleInEffect === 'minimal',
      dimsOtherSeries: config.chart.isDimOtherSeriesOnVisit,
      isReadersDimming: isReaders('chart.isDimOtherSeriesOnVisit'),
      highlightContrast: () => visitedHighlightContrast(this),
      isReadersHighlight: HIGHLIGHT_PATHS.some(isReaders),
    });
  }

  /**
   * Whether the reader chose `path`'s value, rather than ParaCharts, the
   * author, or a style: it's one of their saved preferences; or, where
   * Minimal or Dyslexia mode sets it, their own value for the mode (its
   * ui.minimal.* or ui.dyslexia.* setting saved); or, under the author's
   * style, their saved change to it; or, under one of their own styles, a
   * value the style holds; or, where nothing above sets it, changed this
   * page view (Advanced Settings, the API). Not low vision's values, or a
   * mode's held ones. The focus ring guard (focus_ring_guard.ts) asks this,
   * since the reader's own choices always stand. `saved`: the reader's saved
   * settings, for a caller asking about several paths, so they're read from
   * storage once.
   */
  isReadersSetting(path: string, saved: ReadonlyMap<string, ConfigSetting> = this._savedValues()): boolean {
    const get = SettingsManager.get;
    const live = this.config as unknown as ConfigGroup;
    if (saved.has(path)) return true;
    const owner = this._overlayOwners.get(path);
    if (owner === 'minimal' || owner === 'dyslexia') {
      const back = (owner === 'minimal' ? minimalWriteBack : dyslexiaWriteBack)(path, get(path, live));
      return !!back && saved.has(back[0]);
    }
    if (owner === 'author' || owner === 'builtIn') {
      const name = this._styleEditsName;
      return name !== undefined && path in (this.preferences?.styleEdits(name) ?? {});
    }
    if (owner === 'custom') {
      return path in (this._customStyle(this._choiceInEffect)?.settings ?? {});
    }
    if (owner || this.modeHolder?.heldPaths().includes(path)) return false;
    return !!this._authoredConfig && get(path, live) !== get(path, this._authoredConfig as unknown as ConfigGroup);
  }

  /**
   * A change the reader makes to a setting the chart style (Minimal, or the
   * author's style) or Dyslexia mode sets is theirs for that style or mode:
   * it's written back to Minimal's or the mode's own setting (ui.minimal.*,
   * ui.dyslexia.*), and the config is rebuilt with it; or, for an author's
   * style, saved as the reader's change to that style, by its name
   * (UserPreferenceManager.saveStyleEdit()). So it stays while the style or
   * mode is on, and Standard keeps its own value. Where both set a
   * setting, it goes to the one whose value shows. Returns whether it was
   * written back; if not, the change is an ordinary preference. Called by
   * the preference manager when it would save the change.
   */
  writeBackToOverlay(path: string, value: ConfigSetting): boolean {
    const owner = this._overlayOwners.get(path);
    const custom = this._customStyle(this._choiceInEffect);
    // One of the reader's own styles: a change to a setting it sets, or any
    // change made in a dialog opened from the Chart Style dialog (except the
    // modes', the style choice, per-chart settings, and values worked out
    // rather than chosen), goes into it; at its basis's value, out of it
    if (custom && this.preferences && (owner === 'custom' || (!owner && this.isEditingStyle
      && !NOT_STYLE_SETTINGS.test(path) && !isKeptWithAnyStyle(path) && !RESOLVED_PATHS.includes(path)))) {
      const basis = this._basisValue(path, this._authoredConfig as unknown as ConfigGroup, this._savedValues());
      this.preferences.setCustomStyleSetting(this._choiceInEffect, path, value === basis ? undefined : value);
      this._overlayValues.set(path, value);
      this._overlayOwners.set(path, 'custom');
      return true;
    }
    if (owner === 'builtIn') {
      // Saved as the reader's change to this built-in style; at the value
      // it has without one, forgotten
      const name = this._styleEditsName;
      if (!this.preferences || name === undefined) return false;
      const own = this._basisValue(path, this._authoredConfig as unknown as ConfigGroup, this._savedValues());
      this.preferences.saveStyleEdit(name, path, value === own ? undefined : value);
      this._overlayValues.set(path, value);
      return true;
    }
    if (owner === 'author') {
      // Saved as the reader's change to this author's style, by its name;
      // at the author's own value, forgotten
      if (!this.preferences || !this._authorStyle) return false;
      const without = this._authorStyleValues(this._authoredConfig as unknown as ConfigGroup,
        this._savedValues(), false).get(path);
      this.preferences.saveStyleEdit(this._authorStyle.name, path, value === without ? undefined : value);
      this._overlayValues.set(path, value);
      return true;
    }
    const back = owner === 'minimal' ? minimalWriteBack(path, value)
      : owner === 'dyslexia' ? dyslexiaWriteBack(path, value)
      : undefined;
    if (!back) return false;
    const [ownPath, ownValue] = back;
    if (SettingsManager.get(ownPath, this.config as unknown as ConfigGroup) !== ownValue) {
      this.updateConfig(draft => {
        SettingsManager.set(ownPath, ownValue, draft as unknown as ConfigGroup);
      });
    }
    return true;
  }

  // A setting's value from the built-in style in effect, or the one the style
  // in effect is based on, without the reader's changes to the style: its own
  // (in the authored config), or the reader's saved preference, for the few
  // that win over it (readerWinsOver())
  protected _basisValue(path: string, authored: ConfigGroup, savedValues: ReadonlyMap<string, ConfigSetting>,
  ): ConfigSetting {
    return readerWinsOver(this.styleBasis, path) && savedValues.has(path)
      ? savedValues.get(path)! : SettingsManager.get(path, authored);
  }

  /**
   * The values the author's style sets, by path, without the reader's
   * changes to it (`withEdits` false) or with them. For each setting the
   * author set: the reader's change to this style
   * (UserPreferenceManager.styleEdits()), else their saved preference
   * (`savedValues`), which beats the author's as everywhere, else the
   * author's value. For each of its basis's settings the author didn't set
   * (Minimal's, say): the reader's change to this style, else the basis's
   * (in the authored config), as under the basis itself, or their saved
   * preference where that wins there (readerWinsOver()).
   */
  protected _authorStyleValues(authored: ConfigGroup, savedValues: ReadonlyMap<string, ConfigSetting>,
    withEdits = true): Map<string, ConfigSetting> {
    const values = new Map<string, ConfigSetting>();
    if (!this._authorStyle) return values;
    const edits = withEdits ? this.preferences?.styleEdits(this._authorStyle.name) ?? {} : {};
    const own = new Set(this._authorLookPaths);
    const paths = new Set([...own, ...baseStylePaths(this._authorBasis)]);
    for (const path of paths) {
      values.set(path, path in edits ? edits[path]
        : savedValues.has(path) && (own.has(path) || readerWinsOver(this._authorBasis, path)) ? savedValues.get(path)!
        : SettingsManager.get(path, authored));
    }
    return values;
  }

  // The values the reader's own style in effect sets, by path: its own
  // settings, and its basis's values (in the authored config) where it
  // doesn't set them
  protected _customStyleValues(authored: ConfigGroup): Map<string, ConfigSetting> {
    const values = new Map<string, ConfigSetting>();
    const style = this._customStyle(this._choiceInEffect);
    if (!style) return values;
    const saved = this._savedValues();
    const paths = new Set([...Object.keys(style.settings),
      ...baseStylePaths(style.basis)]);
    for (const path of paths) {
      try {
        values.set(path, path in style.settings ? style.settings[path] : this._basisValue(path, authored, saved));
      } catch {
        // A setting for another chart type, say
      }
    }
    return values;
  }

  // The values a built-in style from the table sets while it's the chart
  // style, by path: the reader's changes to it, else its own (in the
  // authored config). Their saved preferences don't show in it, as they
  // don't in Minimal, except for their font (readerWinsOver()).
  protected _tableStyleValues(authored: ConfigGroup): Map<string, ConfigSetting> {
    const name = this._styleEditsName;
    const edits = name === undefined ? {} : this.preferences?.styleEdits(name) ?? {};
    const saved = this._savedValues();
    return new Map([...baseStylePaths(this.styleBasis)]
      .map(path => [path, path in edits ? edits[path] : this._basisValue(path, authored, saved)]));
  }

  // The reader's saved preferences, by setting path
  protected _savedValues(): Map<string, ConfigSetting> {
    return new Map(Object.entries(this.preferences?.savedSettings() ?? {})
      .map(([path, value]) => [SettingsManager.canonicalPath(path), value as ConfigSetting]));
  }

  /**
   * Put the reader's saved changes to the chart style in, or take out
   * ones forgotten (the author's style, or a built-in one): called by the preference
   * manager once it has applied the saved preferences (on load, Reset, or
   * an import), since the first build may come before it's there.
   */
  applyStyleEdits() {
    if (!this._authoredConfig) return;
    const chosen = this.config.chart.style;
    // One of the reader's own: the style may have arrived (or gone) with the
    // preferences, after the first build
    const custom = chosen.startsWith(USER_STYLE_PREFIX)
      && (chosen !== this._choiceInEffect || !this._customStyle(chosen));
    if (!custom && !this._customStyle(this._choiceInEffect) && this._styleEditsName === undefined) return;
    this._rebuildKeepingChanges(this._pageSettings, this._extension, true);
  }

  /**
   * Work out again every setting the chart style or Dyslexia mode sets (the
   * overlays): the overlay's value, else the reader's saved preference,
   * else the author's. Called by the preference manager after Reset all, a
   * selective Reset, or an import, which leave those settings alone
   * (overlayOwns()) while they put the others back to the author's values
   * and apply what's saved; so no mode has to be turned off and on around
   * them to have its values put back.
   */
  reapplyOverlays() {
    if (!this._authoredConfig) return;
    this._rebuildKeepingChanges(this._pageSettings, this._extension, true, false);
  }

  /**
   * Which of the reader's styles the Chart Style dialog's Reset puts back:
   * 'minimal' (their changes to Minimal, its ui.minimal.* settings),
   * 'edits' (their changes to the author's style, or to another built-in
   * style), 'custom' (one of their own styles), or undefined, where
   * there's nothing of the style's own to reset (Standard, As authored)
   */
  get resettableStyle(): 'minimal' | 'edits' | 'custom' | undefined {
    if (this._choiceInEffect === 'minimal') return 'minimal';
    if (this._styleEditsName !== undefined) return 'edits';
    if (this._customStyle(this._choiceInEffect)) return 'custom';
    return undefined;
  }

  /** The reader's own style in effect, with its key, if it's one of theirs */
  get customStyleInEffect(): { key: string; style: StoredStyle } | undefined {
    const style = this._customStyle(this._choiceInEffect);
    return style && { key: this._choiceInEffect, style };
  }

  /**
   * Take every setting out of the reader's own style in effect, back to
   * its basis (the Chart Style dialog's Reset)
   */
  resetCustomStyle() {
    const custom = this.customStyleInEffect;
    if (!custom || !this.preferences) return;
    this.preferences.clearCustomStyle(custom.key);
    this._rebuildKeepingChanges(this._pageSettings, this._extension, true);
  }

  /**
   * Make a new style of the reader's, named `name`, as a copy of the style
   * in effect with the reader's changes to it (not their saved
   * preferences), on the same basis, and choose it (saved, as a choice of
   * style is). Its settings are where it differs from its basis. Returns
   * its key, or undefined without a preference manager.
   */
  newCustomStyle(name: string): string | undefined {
    if (!this.preferences) return undefined;
    const { basis, settings } = this._styleValues();
    const key = this.preferences.addCustomStyle({ name, basis, settings });
    this.customStylesVersion++;
    this.updateConfig(draft => { draft.chart.style = key; });
    return key;
  }

  // The style in effect's basis, and its settings with the reader's changes
  // to it (not their saved preferences) where they differ from that basis
  protected _styleValues(): { basis: BaseStyle; settings: Record<string, ConfigSetting> } {
    const basis = this.styleBasis;
    const typeDefaults = this._type ? chartTypeDefaults[this._type] : undefined;
    const plain = buildConfig(defaultConfig, { typeDefaults }).config;
    const basisConfig = buildConfig(defaultConfig, {
      typeDefaults, basis: baseStyleValues(basis, plain as unknown as ConfigGroup),
    }).config as unknown as ConfigGroup;
    // All of them: one that's the same as ParaCharts' default may still
    // differ from the basis (Minimal's lines made as wide as Standard's)
    const settings = Object.fromEntries(this._allStyleSettings()
      // Not the chart's own (a pie's labels, which Sketchbook starts off its
      // own way): those stay with this chart, not the copy
      .filter(s => s.from !== 'preference' && !isPerChartSetting(s.path)
        && s.value !== SettingsManager.get(s.path, basisConfig))
      .map(s => [s.path, s.value]));
    return { basis, settings };
  }

  /**
   * The style in effect, for the Chart Style dialog's exports: its name
   * (the author's, a built-in style's, or the reader's style's; '' for an unnamed
   * author's style), its basis, and its settings with the reader's changes
   * to it, not their saved preferences, where they differ from its basis.
   * Undefined for Standard, which has no values of its own.
   */
  styleDefinition(): { name: string; basis: BaseStyle; settings: Record<string, ConfigSetting> }
    | undefined {
    const choice = this._choiceInEffect;
    const custom = this._customStyle(choice);
    const name = custom ? custom.name
      : isBaseStyle(choice) && choice !== 'standard' ? BASE_STYLE_NAMES[choice]
      : (choice === 'author' || choice === 'asAuthored') && this._authorStyle ? this._authorStyle.name
      : undefined;
    if (name === undefined) return undefined;
    return { name, ...this._styleValues() };
  }

  /**
   * Add a style the reader imported (a manifest snippet, read by
   * readStyleSnippet()) as one of their own, and choose it. Settings that
   * are never part of a style (the modes' switches and their own settings)
   * are left out. Returns its key, or undefined without a preference
   * manager.
   */
  importCustomStyle(style: { name: string; basis: BaseStyle;
    settings: Record<string, ConfigSetting> }): string | undefined {
    if (!this.preferences) return undefined;
    const settings = Object.fromEntries(Object.entries(style.settings)
      .filter(([path]) => !NOT_STYLE_SETTINGS.test(path)));
    const key = this.preferences.addCustomStyle({ name: style.name, basis: style.basis, settings });
    this.customStylesVersion++;
    this.updateConfig(draft => { draft.chart.style = key; });
    return key;
  }

  /** Rename one of the reader's own styles */
  renameCustomStyle(key: string, name: string) {
    this.preferences?.renameCustomStyle(key, name);
    this.customStylesVersion++;
  }

  /** Delete one of the reader's own styles; if it's the chart style, back to the author's */
  deleteCustomStyle(key: string) {
    this.preferences?.deleteCustomStyle(key);
    this.customStylesVersion++;
  }

  /**
   * Forget the reader's changes to the chart style, back to the author's
   * look, or the built-in style's (the Chart Style dialog's Reset)
   */
  resetStyleEdits() {
    const name = this._styleEditsName;
    if (name === undefined || !this.preferences) return;
    this.preferences.clearStyleEdits(name);
    this.applyStyleEdits();
  }

  /**
   * What the chart style sets, for the Chart Style dialog: each setting
   * where it differs from the ParaCharts defaults (with this chart type's),
   * its value, and whether that's the reader's change, in the settings'
   * order. Minimal: its values, with the reader's changes to it. The
   * author's style: its values (Minimal's too, if based on it), with the
   * reader's changes to it. As authored: the author's style as the author
   * made it. Standard: the reader's own saved preferences, which apply
   * under every style where the style doesn't set the setting. Where the
   * style is sketched, all of Sketching Options it sets, even at the defaults,
   * since the dialog opens Sketching Options from that list, and nothing else
   * does.
   */
  styleSettings(): StyleSetting[] {
    const defaults = buildConfig(defaultConfig, {
      typeDefaults: this._type ? chartTypeDefaults[this._type] : undefined,
    }).config as unknown as ConfigGroup;
    const all = this._allStyleSettings();
    const isSketched = all.some(s => s.path === 'sketching.isSketched' && s.value === true);
    // A pie's or donut's settings only on that type of chart, and no other
    // type's on those
    const isPastry = (type?: string) => type === 'pie' || type === 'donut';
    const isThisType = (path: string) => {
      const [group, type] = path.split('.');
      return group !== 'type' || !this._type || type === this._type || !(isPastry(type) || isPastry(this._type));
    };
    return all.filter(s => (isThisType(s.path) && s.value !== SettingsManager.get(s.path, defaults))
      || (isSketched && s.path.startsWith('sketching.')));
  }

  // styleSettings(), and those that are the same as the defaults
  protected _allStyleSettings(): StyleSetting[] {
    const get = SettingsManager.get;
    const live = this.config as unknown as ConfigGroup;
    const authored = this._authoredConfig as unknown as ConfigGroup;
    const found = new Map<string, { value: ConfigSetting; from: StyleSetting['from'] }>();
    const choice = this._choiceInEffect;
    if (choice === 'minimal') {
      for (const [path, value] of minimalTargets(live)) {
        const own = minimalWriteBack(path, value)?.[0];
        const isChange = !!own && get(own, live) !== get(own, defaultConfig as unknown as ConfigGroup);
        found.set(path, { value, from: isChange ? 'change' : 'style' });
      }
    } else if (isTableStyle(choice)) {
      const saved = this._savedValues();
      for (const [path, value] of this._tableStyleValues(authored)) {
        const basis = this._basisValue(path, authored, saved);
        found.set(path, { value, from: value !== basis ? 'change' : value !== get(path, authored) ? 'preference' : 'style' });
      }
    } else if ((choice === 'author' || choice === 'asAuthored') && this._authorStyle) {
      // As authored: the author's own values; else with the reader's
      const asAuthored = choice === 'asAuthored';
      const saved = asAuthored ? new Map<string, ConfigSetting>() : this._savedValues();
      const values = this._authorStyleValues(authored, saved, !asAuthored);
      const withoutEdits = this._authorStyleValues(authored, saved, false);
      const authors = this._authorStyleValues(authored, new Map(), false);
      for (const [path, value] of values) {
        found.set(path, { value, from: value !== withoutEdits.get(path) ? 'change'
          : value !== authors.get(path) ? 'preference' : 'style' });
      }
    } else if (this._customStyle(choice)) {
      // One of the reader's own: its settings, over its basis
      const settings = this._customStyle(choice)!.settings;
      for (const [path, value] of this._customStyleValues(authored)) {
        // Not the style's: the reader's saved preference, winning over its basis
        const isPreference = !(path in settings) && value !== get(path, authored);
        found.set(path, { value, from: isPreference ? 'preference' : 'style' });
      }
    } else if (choice !== 'asAuthored') {
      // Standard: the reader's own, but not what's never part of a style
      // (NOT_STYLE_SETTINGS: the mode and feature switches, the modes' and
      // Minimal's own settings, the style choice, the dialog's list view),
      // nor values worked out rather than chosen (where the theme came from)
      for (const [rawPath, value] of Object.entries(this.preferences?.savedSettings() ?? {})) {
        const path = SettingsManager.canonicalPath(rawPath);
        if (NOT_STYLE_SETTINGS.test(path)) continue;
        if (RESOLVED_PATHS.includes(path)) continue;
        found.set(path, { value: value as ConfigSetting, from: 'preference' });
      }
    }
    const order = Object.keys(SettingsManager.getAllSettings(defaultConfig as unknown as ConfigGroup));
    return order
      .filter(path => found.has(path))
      .map(path => ({ path, ...found.get(path)! }));
  }

  // The settings the page's CSS sets (css_settings.ts), read by ParaChart
  // from the chart's computed style; the page's own settings and the
  // manifest's extension as last built, for a rebuild when the CSS changes
  protected _cssSettings: SettingsInput = {};
  protected _pageSettings: SettingsInput = {};
  protected _extension?: ParachartsExtension;

  /** The settings the page's CSS sets, as last read */
  get cssSettings(): Readonly<SettingsInput> {
    return this._cssSettings;
  }

  /**
   * The settings from CSS that were ignored, and why (a value that isn't
   * valid, a series symbol ParaCharts can't draw), as last read. Reactive,
   * so the Preferences dialog's "Settings from CSS" section updates when
   * the CSS is read again.
   */
  @property() cssProblems: readonly CssSettingProblem[] = [];

  /**
   * Set the settings the page's CSS sets (readCssSettings()): the lowest of
   * the author's layers, under the manifest's settings. Before a chart has
   * loaded, the config is rebuilt with them silently, and they're kept for
   * the first load's build. After, if they
   * changed (a style sheet that loaded late, or CSS keyed to the chart's
   * type, known only once its data loads), the config is rebuilt keeping
   * every change made since the last build (_rebuildKeepingChanges()), and
   * the settings that changed are announced so the chart redraws, without
   * being saved as the reader's preferences. Returns whether they changed.
   * `problems` are the ones ignored (cssProblems), kept whether or not the
   * settings changed.
   */
  setCssSettings(settings: SettingsInput, problems: readonly CssSettingProblem[] = []): boolean {
    if (JSON.stringify(problems) !== JSON.stringify(this.cssProblems)) {
      this.cssProblems = [...problems];
    }
    const same = (a: SettingsInput, b: SettingsInput) =>
      Object.keys(a).length === Object.keys(b).length
      && Object.entries(a).every(([path, value]) => b[path] === value);
    if (same(settings, this._cssSettings)) return false;
    this._cssSettings = { ...settings };
    // No chart yet: rebuilt silently, so settings read before the first
    // load (whether the Control Panel starts open) include the CSS. After,
    // the changes are announced, so the chart redraws.
    this._rebuildKeepingChanges(this._pageSettings, this._extension, !!this._manifest);
    return true;
  }

  /**
   * Set the settings the page gives the chart (ParaChart's `config`, which
   * ParaHeadless's loadManifest() options also set): the highest of the
   * author's layers, over the CSS and the manifest's settings. Like
   * setCssSettings(): rebuilt silently before a chart has loaded, and after,
   * rebuilt keeping every change since the last build, with what changed
   * announced but not saved. So the page's settings are the author's, never
   * the reader's preferences: they don't follow the reader to other charts,
   * and the reader's own choices still win over them. (They used to be
   * applied as ordinary changes, which saved them as the reader's.)
   * Returns whether they changed.
   */
  setPageSettings(settings: SettingsInput): boolean {
    if (JSON.stringify(settings) === JSON.stringify(this._pageSettings)) return false;
    this._rebuildKeepingChanges({ ...settings }, this._extension, !!this._manifest);
    return true;
  }

  /**
   * Rebuild the config for new author settings (a new manifest or chart
   * type, CSS that changed), a new chart style, or Dyslexia mode turning on
   * or off, keeping everything that isn't the author's. The chart style in
   * effect is the reader's, if they've chosen one.
   *
   * The settings Minimal and Dyslexia mode set (the overlays: MINIMAL_PATHS,
   * DYSLEXIA_PATHS) are worked out from scratch, while either is or was on
   * (_overlays()): the overlay's value where one sets the setting, else the
   * reader's saved value, else the authored one. So a change made under a
   * style or mode stays with it (writeBackToOverlay()), and turning one off
   * puts back what's under it, with nothing to remember or restore.
   *
   * Any other setting is touched only if its authored value changes:
   * - held by low vision or fullscreen (modeHolder): left as the mode set
   *   it, and the value the mode will put back when it turns off becomes
   *   the new authored one, if it was the old authored one;
   * - the reader's (saved as a preference, or changed this page view, so it
   *   differs from the old authored value): left as it is;
   * - otherwise: the new authored value.
   *
   * Silent unless `announce`: the first build and the reload paths
   * (setManifest() with resetSettings false: a change of data columns or
   * histogram bins, the API's addRecord(), the explainer) redraw
   * everything anyway. Announced (CSS after load, a new style, a mode
   * turning on or off), the changes go out in one update, without being
   * saved as the reader's preferences. A change this page view that
   * matches the old authored value can't be told from the author's own,
   * until there's a session layer.
   *
   * `keepOverlayChanges` false (reapplyOverlays()): the settings an overlay
   * sets are all worked out again, this page view's changes to them
   * included.
   */
  protected _rebuildKeepingChanges(inputSettings: SettingsInput, extension?: ParachartsExtension,
    announce = false, keepOverlayChanges = true) {
    const get = SettingsManager.get;
    const oldAuthored = this._authoredConfig as unknown as ConfigGroup;
    const live = this.config as unknown as ConfigGroup;
    const savedValues = this._savedValues();
    const isReaders = (path: string) => savedValues.has(path) || get(path, live) !== get(path, oldAuthored);
    const authored = this._buildAuthoredConfig(inputSettings, extension,
      this._buildChoice()) as unknown as ConfigGroup;
    const { values, owners } = this._overlays(authored, live, savedValues, isReaders);
    // Every setting an overlay sets, or set as of the last build
    const overlayPaths = new Set([...this._overlayValues.keys(), ...values.keys()]);
    const held = new Set(this.modeHolder?.heldPaths() ?? []);
    const updates: [string, ConfigSetting][] = [];
    const paths = new Set(changedSettings(oldAuthored as unknown as Config, authored as unknown as Config));
    overlayPaths.forEach(path => paths.add(path));
    for (const path of paths) {
      if (overlayPaths.has(path)) {
        // Changed this page view since the last build, under the same
        // overlay, and not written back to it (not saved: through the API,
        // say): kept, as the session's
        const owner = owners.get(path);
        if (keepOverlayChanges && owner && owner === this._overlayOwners.get(path) && !held.has(path)
          && this._overlayValues.has(path) && get(path, live) !== this._overlayValues.get(path)) {
          values.set(path, get(path, live));
          continue;
        }
        const to = values.has(path) ? values.get(path)!
          : savedValues.has(path) ? savedValues.get(path)! : get(path, authored);
        if (held.has(path)) {
          this.modeHolder!.retarget(path, undefined, to);
        } else if (get(path, live) !== to) {
          updates.push([path, to]);
        }
        continue;
      }
      const value = get(path, authored);
      if (held.has(path)) {
        if (!savedValues.has(path)) this.modeHolder!.retarget(path, get(path, oldAuthored), value);
      } else if (!isReaders(path)) {
        updates.push([path, value]);
      }
    }
    this._overlayValues = values;
    this._overlayOwners = owners;
    this._authoredConfig = structuredClone(authored) as unknown as Config;
    SettingsManager.clearMergedCache();
    if (!updates.length) return;
    const set = (draft: Config) => {
      for (const [path, value] of updates) {
        SettingsManager.set(path, value, draft as unknown as ConfigGroup, true);
      }
    };
    if (!announce) {
      const config = structuredClone(this.config);
      set(config);
      this.config = config;
      return;
    }
    const apply = () => this.updateConfig(set);
    if (this.preferences) this.preferences.withoutSaving(apply);
    else apply();
    // The caption is made again only when its own control changes its
    // format, so a style that changes it remakes it here
    if (updates.some(([path]) => path === 'description.captionFormat')) this.setCaption();
  }

  /**
   * The values the chart style and Dyslexia mode set now, by path, and
   * which sets each. Minimal (when it's the reader's choice): the reader's
   * own Minimal value (a ui.minimal.* setting that's theirs), else
   * Minimal's. Another built-in style: _tableStyleValues(). The author's
   * style (when it's the chart style):
   * _authorStyleValues(); the reader's changes to Minimal itself don't
   * show in it. Dyslexia mode (when it's on): its own
   * values (ui.dyslexia.*), over the style's where both set a setting,
   * unless a Minimal-based style was chosen after the mode was turned on
   * (ui.dyslexia.isOverMinimal); and the crosshair's starting target and
   * width, where the reader hasn't saved their own. Low vision mode (when
   * it's on): its values (lowVisionValues()), over all of these.
   */
  protected _overlays(authored: ConfigGroup, live: ConfigGroup,
    savedValues: ReadonlyMap<string, ConfigSetting>, isReaders: (path: string) => boolean) {
    const get = SettingsManager.get;
    const values = new Map<string, ConfigSetting>();
    const owners = new Map<string, OverlayOwner>();
    // As authored: none of the reader's, so no overlays (Minimal's values,
    // if the author's style is based on it, are in the authored config)
    if (this._choiceInEffect === 'asAuthored') return { values, owners };
    if (this._choiceInEffect === 'author' && this._authorStyle) {
      for (const [path, value] of this._authorStyleValues(authored, savedValues)) {
        values.set(path, value);
        owners.set(path, 'author');
      }
    } else if (this._customStyle(this._choiceInEffect)) {
      for (const [path, value] of this._customStyleValues(authored)) {
        values.set(path, value);
        owners.set(path, 'custom');
      }
    } else if (isTableStyle(this._choiceInEffect)) {
      for (const [path, value] of this._tableStyleValues(authored)) {
        values.set(path, value);
        owners.set(path, 'builtIn');
      }
    } else if (this._choiceInEffect === 'minimal') {
      const readers = new Map(minimalTargets(live).filter(([path]) => {
        const back = minimalWriteBack(path, null as unknown as ConfigSetting);
        return back !== undefined && isReaders(back[0]);
      }));
      for (const path of MINIMAL_PATHS) {
        values.set(path, readers.has(path) ? readers.get(path)! : get(path, authored));
        owners.set(path, 'minimal');
      }
    }
    if (get('ui.isDyslexiaModeEnabled', live)) {
      // A Minimal-based style chosen after the mode was turned on wins
      const styleWins = !get('ui.dyslexia.isOverMinimal', live)
        && this.isMinimalChoice(this._choiceInEffect);
      for (const [path, value] of dyslexiaValues(live)) {
        if (owners.has(path) && styleWins) continue;
        values.set(path, value);
        owners.set(path, 'dyslexia');
      }
      if (get('ui.dyslexia.isCrosshairShown', live)) {
        for (const [key, value] of Object.entries(DYSLEXIA_CROSSHAIR)) {
          const path = `crosshair.${key}`;
          if (!savedValues.has(path)) values.set(path, value);
        }
      }
    }
    // Low vision mode, over everything else
    if (get('ui.isLowVisionModeEnabled', live)) {
      for (const [path, value] of lowVisionValues(live)) {
        values.set(path, value);
        owners.set(path, 'lowVision');
      }
    }
    return { values, owners };
  }

  /**
   * The modes that hold settings while they're on (low vision, fullscreen),
   * set by ParaView, so a rebuild leaves their values on top
   * (_rebuildKeepingChanges()): `heldPaths()` are the settings they hold
   * now; `retarget(path, from, to)` changes the value a mode will put back
   * for `path` from `from` to `to`, if it's `from` (whatever it is, if
   * `from` is undefined).
   */
  modeHolder?: {
    heldPaths(): string[];
    retarget(path: string, from: ConfigSetting | undefined, to: ConfigSetting): void;
  };

  // A new chart style, Dyslexia or low vision mode turning on or off, or a
  // change to Minimal's or a mode's own values while it's on (their options
  // dialogs) rebuilds the config (_rebuildKeepingChanges()), announcing what
  // changes. Called after the settings observers have seen the change, so
  // the preference manager has saved the reader's choice first. The reader
  // turning Dyslexia mode on, or choosing Minimal, also records which of
  // the two was last (ui.dyslexia.isOverMinimal), saved for the next page
  // view; a change that isn't the reader's (a saved preference applied)
  // doesn't.
  protected _restyleIfNeeded(paths: readonly string[]) {
    if (!this._authoredConfig) return;
    const dyslexia = this.config.ui.isDyslexiaModeEnabled;
    const lowVision = this.config.ui.isLowVisionModeEnabled;
    const restyle = paths.includes('chart.style')
      || paths.includes('ui.isDyslexiaModeEnabled')
      || paths.includes('ui.isLowVisionModeEnabled')
      || (dyslexia && paths.some(path => path.startsWith('ui.dyslexia.')))
      || (lowVision && paths.some(isLowVisionOption))
      // Tactile mode builds Sketchbook as Standard (_buildChoice())
      || (paths.includes('chart.isTactileEnabled') && this.basisOf(this.config.chart.style) === 'sketchbook')
      || (this._choiceInEffect === 'minimal' && paths.some(path => path.startsWith('ui.minimal.')));
    if (!restyle) return;
    const choice = this.config.chart.style;
    if (!this.preferences?.isProgrammaticUpdate) {
      const over = paths.includes('ui.isDyslexiaModeEnabled') && dyslexia ? true
        : paths.includes('chart.style') && this.isMinimalChoice(choice) ? false
        : undefined;
      if (over !== undefined && over !== this.config.ui.dyslexia.isOverMinimal) {
        // Its own update, saved as the reader's; the rebuild below sees it
        this.updateConfig(draft => { draft.ui.dyslexia.isOverMinimal = over; });
      }
    }
    const was = this._choiceInEffect;
    if (choice === 'asAuthored' && was !== 'asAuthored') {
      this._enterAsAuthored();
    } else if (was === 'asAuthored' && choice !== 'asAuthored') {
      this._leaveAsAuthored();
    } else {
      this._rebuildKeepingChanges(this._pageSettings, this._extension, true);
    }
  }

  // AS AUTHORED: the chart exactly as its author made it, for this page
  // view: none of the reader's saved preferences, no Dyslexia or low vision
  // mode, and none of this page view's changes. Nothing is deleted or
  // saved: leaving puts the saved preferences back
  // (UserPreferenceManager.reapplySavedPreferences()), then this page
  // view's changes as they were (the session).
  protected _sessionBeforeAsAuthored?: Map<string, ConfigSetting>;

  // Into As authored: keep this page view's changes, turn the modes off
  // without saving, rebuild with no overlays, then put every saved
  // preference and page-view change back to the author's value
  protected _enterAsAuthored() {
    this._sessionBeforeAsAuthored = this._sessionChanges();
    // In As authored from here, so the restyle the modes' change below
    // triggers rebuilds instead of entering again
    this._choiceInEffect = 'asAuthored';
    const quietly = (change: () => void) =>
      this.preferences ? this.preferences.withoutSaving(change) : change();
    // The modes step aside, without being saved: their switches stay saved
    quietly(() => this.updateConfig(draft => {
      draft.ui.isDyslexiaModeEnabled = false;
      draft.ui.isLowVisionModeEnabled = false;
    }));
    this._rebuildKeepingChanges(this._pageSettings, this._extension, true);
    // Then every saved preference and this page view's changes back to the
    // author's value
    const authored = this._authoredConfig as unknown as ConfigGroup;
    const live = this.config as unknown as ConfigGroup;
    const paths = new Set([
      ...Object.keys(this.preferences?.savedSettings() ?? {}).map(path => SettingsManager.canonicalPath(path)),
      ...this._sessionBeforeAsAuthored.keys(),
    ]);
    paths.delete('chart.style');
    const updates = [...paths].filter(path =>
      SettingsManager.get(path, live) !== SettingsManager.get(path, authored));
    if (!updates.length) return;
    quietly(() => this.updateConfig(draft => {
      for (const path of updates) {
        SettingsManager.set(path, SettingsManager.get(path, authored), draft as unknown as ConfigGroup, true);
      }
    }));
    if (updates.includes('description.captionFormat')) this.setCaption();
  }

  // Out of As authored: the saved preferences back, then this page view's
  // changes as they were before, then a rebuild for the style chosen
  protected _leaveAsAuthored() {
    const session = this._sessionBeforeAsAuthored ?? new Map();
    this._sessionBeforeAsAuthored = undefined;
    // Out of As authored first, so the rebuilds below include the reader's
    this._choiceInEffect = this.config.chart.style;
    this.preferences?.reapplySavedPreferences();
    const quietly = (change: () => void) =>
      this.preferences ? this.preferences.withoutSaving(change) : change();
    if (session.size) {
      quietly(() => this.updateConfig(draft => {
        for (const [path, value] of session) {
          SettingsManager.set(path, value, draft as unknown as ConfigGroup, true);
        }
      }));
    }
    this._rebuildKeepingChanges(this._pageSettings, this._extension, true);
  }

  // This page view's changes that aren't saved (the session): settings that
  // differ from the authored config and aren't saved preferences, a style's
  // or Dyslexia mode's values, a mode's held values, the mode switches or
  // the style itself, or resolved color state the preference manager works
  // out. Kept by "As authored" to put back when it's left.
  protected _sessionChanges(): Map<string, ConfigSetting> {
    const get = SettingsManager.get;
    const live = this.config as unknown as ConfigGroup;
    const authored = this._authoredConfig as unknown as ConfigGroup;
    const saved = new Set(Object.keys(this.preferences?.savedSettings() ?? {})
      .map(path => SettingsManager.canonicalPath(path)));
    const held = new Set(this.modeHolder?.heldPaths() ?? []);
    const skip = (path: string) => saved.has(path) || held.has(path) || this._overlayValues.has(path)
      || ['chart.style', 'ui.isDyslexiaModeEnabled', 'ui.isLowVisionModeEnabled'].includes(path)
      || /^color\.(isDarkModeEnabled|themeSource|contrastSource)$/.test(path);
    return new Map(changedSettings(authored as unknown as Config, live as unknown as Config)
      .filter(path => !skip(path))
      .map(path => [path, get(path, live)]));
  }

  protected _syncPatchesToManifest(patches: Patch[]) {
    if (!this._manifest) return;
    this._manifest.extensions ??= {};
    this._manifest.extensions.paracharts ??= {};
    this._manifest.extensions.paracharts.settings ??= {};
    const extSettings = this._manifest.extensions.paracharts.settings;
    for (const patch of patches) {
      if (patch.op === 'replace') {
        const path = patch.path.join('.');
        extSettings[path] = patch.value as string | number | boolean;
        // Drop a moved setting's old path, so the manifest doesn't keep a
        // stale copy beside the new one
        for (const [oldPath, newPath] of Object.entries(SETTING_ALIASES)) {
          if (newPath === path) delete extSettings[oldPath];
        }
      }
    }
  }

  // updateSettings(updater: (draft: Settings) => void, ignoreObservers = false) {
  //   const [newSettings, patches, inversePatches] = produceWithPatches(this.settings, updater);
  //   this.settings = newSettings;
  //   const filtered = patches.filter(p => synchronizedSettings.includes(p.path.join('.')));
  //   const counterpart = this._globalState.paraStates[1 - this.index];
  //   if (counterpart) {
  //     counterpart.settings = applyPatches(counterpart.settings, filtered);
  //   }
  //   if (ignoreObservers) {
  //     return patches;
  //   }
  //   this._syncPatchesToManifest(patches);
  //   const observed: { [path: string]: Partial<{ oldValue: Setting, newValue: Setting }> } = {};
  //   for (const patch of patches) {
  //     if (patch.op !== 'replace') {
  //       this.log.error(`unexpected patch op '${patch.op}' (${patch.path})`);
  //       continue;
  //     }
  //     observed[patch.path.join('.')] = { newValue: patch.value };
  //   }
  //   for (const patch of inversePatches) {
  //     if (patch.op !== 'replace') {
  //       this.log.error(`unexpected patch op '${patch.op}' (${patch.path})`);
  //       continue;
  //     }
  //     observed[patch.path.join('.')].oldValue = patch.value;
  //   }
  //   for (const [path, values] of Object.entries(observed)) {
  //     this._settingObservers[path]?.forEach(observer =>
  //       observer(values.oldValue, values.newValue)
  //     );
  //     this.settingDidChange(path, values.oldValue, values.newValue);
  //   }
  //   return patches;
  // }

  updateConfig(updater: (draft: Config) => void, ignoreObservers = false, instanceID?: string) {
    if (!instanceID) {
      const [newConfig, patches, inversePatches] = produceWithPatches(this.config, updater);
      this.config = newConfig;
      // Instance-merged groups (e.g. legend-0's legend settings) are cached in
      // SettingsManager, and that cache was cleared only when an instance's
      // own overrides changed. A chart-wide change (e.g. legend.isDrawLegend
      // from the Chart tab's Show legend) could then be read back stale and
      // ignored, so clear it on any chart-wide change that has patches.
      if (patches.length) {
        SettingsManager.clearMergedCache();
      }
      const filtered = patches.filter(p => synchronizedSettings.includes(p.path.join('.')));
      const counterpart = this._globalState.paraStates[1 - this.index];
      if (counterpart) {
        counterpart.config = applyPatches(counterpart.config, filtered);
      }
      if (ignoreObservers) {
        return patches;
      }
      this._syncPatchesToManifest(patches);
      const observed: { [path: string]: Partial<{ oldValue: ConfigSetting, newValue: ConfigSetting }> } = {};
      for (const patch of patches) {
        if (patch.op !== 'replace') {
          this.log.error(`unexpected patch op '${patch.op}' (${patch.path})`);
          continue;
        }
        observed[patch.path.join('.')] = { newValue: patch.value };
      }
      for (const patch of inversePatches) {
        if (patch.op !== 'replace') {
          this.log.error(`unexpected patch op '${patch.op}' (${patch.path})`);
          continue;
        }
        observed[patch.path.join('.')].oldValue = patch.value;
      }
      for (const [path, values] of Object.entries(observed)) {
        this._settingObservers[path]?.forEach(observer =>
          observer(values.oldValue, values.newValue)
        );
        this.settingDidChange(path, values.oldValue, values.newValue);
      }
      // A new chart style, or a mode turned on or off, rebuilds the config,
      // now that every observer has seen the change (_restyleIfNeeded())
      this._restyleIfNeeded(Object.keys(observed));
      return patches;
    }

    // -------- instance-specific update flow --------
    // Build a canonical list of all setting leaf paths
    const allSettings = SettingsManager.getAllSettings(this.config);
    const allPaths = Object.keys(allSettings);

    // Build current instance override object by comparing per-path instance value vs canonical
    const overrideBefore: any = {};
    const setNested = (obj: any, path: string, value: any) => {
      const segs = path.split('.');
      let cur = obj;
      for (let i = 0; i < segs.length - 1; i++) {
        const s = segs[i];
        if (cur[s] === undefined) cur[s] = {};
        cur = cur[s];
      }
      cur[segs[segs.length - 1]] = value;
    };
    for (const path of allPaths) {
      const instVal = SettingsManager.getForInstance(path, this.config, instanceID);
      const canonVal = SettingsManager.get(path, this.config);
      if (instVal !== canonVal) {
        setNested(overrideBefore, path, instVal);
      }
    }

    // Create mergedBefore (canonical + existing override) and produce patches by applying updater
    const canonicalClone = SettingsManager.cloneSettings(this.config as Config) as any;
    SettingsManager.applySettings(overrideBefore as Partial<any>, canonicalClone);
    const [mergedAfter, patches, inversePatches] = produceWithPatches(canonicalClone as Config, updater);

    // Derive new instance override object by comparing mergedAfter vs canonical
    const overrideAfter: any = {};
    // getAllSettings on mergedAfter to ensure we iterate same leaves
    const mergedLeaves = SettingsManager.getAllSettings(mergedAfter as any);
    for (const path of Object.keys(mergedLeaves)) {
      const mergedVal = SettingsManager.get(path, mergedAfter as any);
      const canonVal = SettingsManager.get(path, this.config);
      if (mergedVal !== canonVal) {
        setNested(overrideAfter, path, mergedVal);
      }
    }

    // Persist instance overrides
    SettingsManager.setInstanceOverrides(instanceID, overrideAfter);

    // Notify observers using patches from the merged produce
    if (ignoreObservers) {
      return patches;
    }

    // Sync to manifest (we still want the changed paths recorded)
    // TODO: Fix this to work with instanced settings
    //this._syncPatchesToManifest(patches);

    const observedInst: { [path: string]: Partial<{ oldValue: ConfigSetting, newValue: ConfigSetting }> } = {};
    for (const patch of patches) {
      if (patch.op !== 'replace') {
        this.log.error(`unexpected patch op '${patch.op}' (${patch.path})`);
        continue;
      }
      observedInst[patch.path.join('.')] = { newValue: patch.value };
    }
    for (const patch of inversePatches) {
      if (patch.op !== 'replace') {
        this.log.error(`unexpected patch op '${patch.op}' (${patch.path})`);
        continue;
      }
      observedInst[patch.path.join('.')].oldValue = patch.value;
    }
    for (const [path, values] of Object.entries(observedInst)) {
      this._settingObservers[path]?.forEach(observer =>
        observer(values.oldValue, values.newValue)
      );
      this.settingDidChange(path, values.oldValue, values.newValue);
    }
    return patches;
  }

  observeSetting(path: string, observer: (oldValue: ConfigSetting, newValue: ConfigSetting) => void) {
    if (!this._settingObservers[path]) {
      this._settingObservers[path] = [];
    }
    if (this._settingObservers[path].includes(observer)) {
      throw new Error(`observer already registered for setting '${path}'`);
    }
    this._settingObservers[path].push(observer);
  }

  observeSettings(paths: string[], observer: (oldValue: ConfigSetting, newValue: ConfigSetting) => void) {
    for (let path of paths) {
      this.observeSetting(path, observer);
    }
  }

  unobserveSetting(path: string, observer: (oldValue: ConfigSetting, newValue: ConfigSetting) => void) {
    if (!this._settingObservers[path]) {
      throw new Error(`no observers for setting '${path}'`);
    }
    const idx = this._settingObservers[path].indexOf(observer);
    if (idx === -1) {
      throw new Error(`observer not registered for setting '${path}'`);
    }
    this._settingObservers[path].splice(idx, 1);
    if (this._settingObservers[path].length === 0) {
      delete this._settingObservers[path];
    }
  }

  async setManifest(
    manifest: Manifest,
    data?: AllSeriesData,
    resetSettings = true,
    inputSettings?: SettingsInput,
  ) {

    // A new chart: its persistent popups' datapoints may not exist in it.
    // (The Tour Guide starting or ending doesn't clear them: it's the same
    // chart.)
    this._persistentPopups = new Map();
    this._originalManifest = structuredClone(manifest);
    this._manifest = manifest;
    this.checkManifestFacets(manifest);
    manifest = this.augmentManifest(manifest);
    const datasets = manifest.jim.datasets;
    const dataset = firstDataset(this._manifest);
    this._type = dataset.representation.subtype;

    const extension = manifest.extensions?.paracharts as ParachartsExtension | undefined;
    if (resetSettings) {
      // The whole config, built in the cascade's order: this chart type's
      // defaults, the manifest's settings, the page's (the constructor's
      // and this call's), then the reader's saved preferences over them
      // (see _createSettings()), so the reader's preferences beat the
      // author's settings.
      this._createSettings({ ...this._inputSettings, ...inputSettings }, extension);
    } else {
      // Settings kept: the config is rebuilt for this manifest, with every
      // change made since the last build kept over it (the reader's
      // preferences, the modes, this page view's changes), so neither the
      // author's settings nor the chart type's defaults replace them, nor
      // undo the change that caused the reload (a histogram's bins, or its
      // y-range).
      this._rebuildKeepingChanges({ ...this._inputSettings, ...inputSettings }, extension);
    }
    // A color map from the manifest or the page (color.colorMap)
    if (this.config.color.colorMap) {
      this._colors.setColorMap(...this.config.color.colorMap.split(',').map(c => c.trim()));
    }

    this._jimerator = new Jimerator(this._manifest, data);

    this._seriesAnalyses = {};

    this._title = dataset.title ?? '';
    this._facets = facetsFromDataset(dataset);

    if (hasInlineData(this._manifest)) {
      if (isPastryType(this._type) || isVennType(this._type)) {
        this._model = modelFromInlineData(manifest);
      } else {
        this._model = planeModelFromInlineData(manifest);
        if (datasets.length > 1) {
          this._comboModel = planeModelFromInlineData(manifest, true);
        }
      }
      this.createChartInfo();
      await this._chartInfo.setup();
      // `data` is the subscribed property that causes the paraview
      // to create the doc view; if the series prop manager is null
      // at that point, the chart won't init properly
      //this._seriesProperties = new SeriesPropertyManager(this);
      this._seriesProperties.reset();
      // Use the setter to post a notice
      this.data = dataFromManifest(manifest);
    } else if (data) {
      if (isPastryType(this._type) || isVennType(this._type)) {
        this._model = modelFromExternalData(data, manifest);
      } else {
        this._model = planeModelFromExternalData(data, manifest);
        if (datasets.length > 1) {
          this._comboModel = planeModelFromExternalData(
            // XXX should be datasets[1] data
            data,
            manifest,
            true
          );
        }
      }
      this.createChartInfo();
      await this._chartInfo.setup();
      //this._seriesProperties = new SeriesPropertyManager(this);
      this._seriesProperties.reset();
      this.data = data;
    } else {
      throw new Error('store lacks external or inline chart data');
    }
    const maxError = this.config.chart.maxError;
    const maxSegments = this.config.chart.maxSegments;
    const extremumWeight = this.config.chart.extremumWeight;
    if (this._model instanceof PlaneModel) {
      await Promise.all(
        this._model.seriesKeys.map(async (seriesKey) => {
          this._seriesAnalyses = {
            [seriesKey]: await (this._model as PlaneModel).getSeriesAnalysis(seriesKey, { maxError: maxError, maxSegments: maxSegments, extremumWeight: extremumWeight, yAxis: (this.chartInfo as PlaneChartInfo).yRangeInfo!.interval }),
            ...this._seriesAnalyses
          };
        }));
      this.postNotice('seriesAnalyses', null);
    }
    this.postNotice('manifestSet', null);
    this.postNotice('paranotice', { key: 'manifestSet' });
    this.dispatchEvent(
      new CustomEvent('manifestSet')
    );
  }

  augmentManifest(manifest: Manifest): Manifest {
    const dataset = firstDataset(manifest);
    if (dataset.representation.subtype == 'histogram') {
      return this.augmentHistogramManifest(manifest);
    }
    else if (dataset.representation.subtype == 'heatmap') {
      return this.augmentHeatmapManifest(manifest);
    }
    else if (dataset.representation.subtype == 'bubble') {
      return this.augmentBubbleManifest(manifest);
    }
    else if (dataset.representation.subtype == 'scatter') {
      return this.augmentScatterManifest(manifest);
    }
    else {
      return manifest;
    }
  }

  checkManifestFacets(manifest: Manifest): string[] {
    for (let dataset of manifest.jim.datasets) {
      const facets = plottedFacets(structuredClone(dataset.facets), dataset.series[0]?.records);
      const dataType = dataset.representation.subtype;
      const findFacet = (facets: { [k: string]: Facet }, acceptableType: Array<"string" | "number" | "date" | "boolean">) => {
        let keys = Object.keys(facets);
        for (let key of keys) {
          if (acceptableType.includes(facets[key].datatype)) {
            delete facets[key];
            return key;
          }
        }
      }
      if (['histogram'].includes(dataType)) {
        let xFacetKey: string | undefined = findFacet(facets, ['number']);
        if (xFacetKey == undefined) {
          throw new Error(`Histogram dataset must have at least one numeric facets.`);
        }
        return [xFacetKey];
      }
      else if (['scatter', 'heatmap'].includes(dataType)) {
        let xFacetKey: string | undefined = findFacet(facets, ['number']);
        let yFacetKey: string | undefined = findFacet(facets, ['number']);
        const chartKind = dataType == 'scatter' ? 'Scatter chart' : 'Heatmap'
        if (xFacetKey == undefined || yFacetKey == undefined) {
          throw new Error(`${chartKind} dataset must have at least two numeric facets.`);
        }
        return [xFacetKey, yFacetKey];
      }
      else if (['bubble'].includes(dataType)) {
        let xFacetKey: string | undefined = findFacet(facets, ['number']);
        let yFacetKey: string | undefined = findFacet(facets, ['number']);
        let bubbleFacetKey: string | undefined = findFacet(facets, ['number']);
        if (xFacetKey == undefined || yFacetKey == undefined || bubbleFacetKey == undefined) {
          throw new Error("Bubble chart dataset must have at least three numeric facets.");
        }
        return [xFacetKey, yFacetKey, bubbleFacetKey]
      }
      else if (['line', 'bar', 'column', 'stepline', 'waterfall', 'lollipop', 'combo'].includes(dataset.representation.subtype)) {
        let yFacetKey: string | undefined = findFacet(facets, ['number']);
        let xFacetKey: string | undefined = findFacet(facets, ['number', 'string', 'date']);
        const chartKind = dataType == 'line' ? 'Line chart' :
          (dataType == 'bar' || dataType == 'column') ? 'Bar chart' :
            dataType == 'stepline' ? 'Stepline chart' :
              dataType == 'waterfall' ? 'Waterfall chart' :
                dataType == 'lollipop' ? 'Lollipop chart' : 'Combo chart'
        if (xFacetKey == undefined || yFacetKey == undefined) {
          throw new Error(`${chartKind} dataset must have at least one independent facet and one numeric dependent facet.`);
        }
        return [xFacetKey, yFacetKey]
      }
      else if (['pie', 'donut', 'pastry'].includes(dataset.representation.subtype)) {
        let xFacetKey: string | undefined = findFacet(facets, ['number']);
        let yFacetKey: string | undefined = findFacet(facets, ['number', 'string']);
        const chartKind = dataType == 'pie' ? 'Pie chart' :
          (dataType == 'donut') ? 'Donut chart' : 'Pastry Chart'
        if (xFacetKey == undefined || yFacetKey == undefined) {
          throw new Error(`${chartKind} dataset must have at least one independent facet and one numeric dependent facet.`);
        }
        return [xFacetKey, yFacetKey]
      }
      else if (['venn'].includes(dataset.representation.subtype)) {
        let itemFacetKey: string | undefined = findFacet(facets, ['string']);
        let membershipFacetKey: string | undefined = findFacet(facets, ['string']);
        if (itemFacetKey == undefined || membershipFacetKey == undefined) {
          throw new Error(`Venn diagram dataset must have at least one independent facet and one numeric dependent facet.`);
        }
        return [itemFacetKey, membershipFacetKey]
      }
      throw new Error(`Unknown dataset type ${dataset.representation.subtype}`)
    }
    throw new Error(`Manifest does not contain any datasets`)
  }

  augmentHistogramManifest(manifest: Manifest): Manifest {
    const dataset = manifest.jim.datasets[0];
    const bins = this.config.type.histogram.bins ?? 20;
    let [targetFacetKey] = this.checkManifestFacets(manifest);
    if (this.config.type.histogram.groupingFacet) {
      targetFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == this.config.type.histogram.groupingFacet)![0][0];
    }
    const targetFacet = dataset.facets[targetFacetKey];
    const xValues: number[] = [];
    const seriesList = dataset.series;
    for (let series of seriesList) {
      for (let datapoint of series.records!) {
        xValues.push(Number(datapoint[targetFacetKey]));
      }
    }

    const workingLabels = computeLabels(Math.min(...xValues), Math.max(...xValues), false);
    const xMax: number = workingLabels.max!;
    const xMin: number = workingLabels.min!;
    const xRange = xMax - xMin;

    for (let series of seriesList) {
      const _data = [];
      for (let i = 0; i < series.records!.length; i++) {
        _data.push(Number(series.records![i][targetFacetKey]));
      }
      const grid: Array<number> = [];
      for (let i = 0; i < bins; i++) {
        grid.push(0);
      }
      for (let i = 0; i < _data.length; i++) {
        const point = _data[i];
        const xIndex: number = Math.floor((point - xMin) * (bins) / (xMax - xMin));
        grid[xIndex]++;
      }
      const xVals = grid.map((g, i) => String(numberToScaledNumberRounded(preciseAdd(xMin, i * (xRange / bins)), 5).number));
      let yVals = grid.map((g, i) => String(grid[i]));
      if (this.config.type.histogram.relativeAxes == 'Percentage') {
        const sum = grid.reduce((a, c) => a + c);
        yVals = yVals.map(y => (Number(y) / sum).toFixed(4));
      }
      if (this.config.type.histogram.displayAxis == 'x') {
        series.records = grid.map((g, i) => { return { x: xVals[i], y: yVals[i] } });
      }
      else {
        series.records = grid.map((g, i) => { return { y: xVals[i], x: yVals[i] } });
      }
    };
    targetFacet.measure = 'interval';
    targetFacet.variableType = 'independent';
    const storeFacet = structuredClone(targetFacet);
    dataset.facets = {};
    if (this.config.type.histogram.displayAxis == 'x') {
      dataset.facets["x"] = storeFacet;
      dataset.facets["x"].displayType.orientation = 'horizontal';
      dataset.facets["y"] = {
        datatype: "number",
        // In the language in use as the data loads. It's part of the manifest
        // from then on, so a later change of language doesn't change it.
        label: this._globalState.l10n.message('labels.count_of', { label: dataset.facets["x"].label }),
        variableType: "dependent",
        measure: "nominal",
        displayType: { type: 'axis', orientation: "vertical" }
      };
    }
    else {
      dataset.facets["y"] = storeFacet;
      dataset.facets["y"].displayType.orientation = 'vertical';
      dataset.facets["x"] = {
        datatype: "number",
        // Set as the data loads: see the other axis, above
        label: this._globalState.l10n.message('labels.count_of', { label: dataset.facets["y"].label }),
        variableType: "dependent",
        measure: "nominal",
        displayType: { type: 'axis', orientation: "horizontal" }
      };
    }
    return manifest;
  }

  augmentHeatmapManifest(manifest: Manifest): Manifest {
    const dataset = manifest.jim.datasets[0];
    const config = this.config.type.heatmap;
    const resolution = config.resolution ?? 20;
    const allData = [];
    const x: Array<number> = [];
    const y: Array<number> = [];
    let seriesList = dataset.series;
    let [xFacetKey, yFacetKey] = this.checkManifestFacets(manifest);
    if (config.xFacet) {
      xFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.xFacet)![0][0];
    }
    if (config.yFacet) {
      yFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.yFacet)![0][0];
    }
    const xFacet = dataset.facets[xFacetKey];
    const yFacet = dataset.facets[yFacetKey];
    for (let series of seriesList) {
      for (let datapoint of series.records!) {
        const xNum = Number(datapoint[xFacetKey]);
        const yNum = Number(datapoint[yFacetKey]);
        allData.push([xNum, yNum]);
        x.push(xNum);
        y.push(yNum);
      }
    }
    const xLabels = computeLabels(Math.min(...x),
      Math.max(...x), false);
    const yLabels = computeLabels(Math.min(...y),
      Math.max(...y), false);

    const yMax: number = yLabels.max!;
    const xMax: number = xLabels.max!;
    const yMin: number = yLabels.min!;
    const xMin: number = xLabels.min!;
    const xRange = xMax - xMin;
    const yRange = yMax - yMin;

    const grid: Array<Array<number>> = [];

    for (let i = 0; i < resolution; i++) {
      grid.push([]);
      for (let j = 0; j < resolution; j++) {
        grid[i].push(0);
      }
    }
    for (let i = 0; i < allData.length; i++) {
      const point = allData[i];
      let xIndex: number = Math.floor((point[0] - xMin) * resolution / (xRange));
      if (xIndex == resolution) {
        xIndex--;
      }
      let yIndex: number = resolution - Math.floor((point[1] - yMin) * resolution / (yRange)) - 1;
      if (yIndex == -1) {
        yIndex++;
      }
      grid[yIndex][xIndex]++;
    }
    const xVals = grid.map((g, i) => {
      const scaled = numberToScaledNumberRounded(xMin + i * (xRange / resolution), 5);
      return String(preciseMultiply(scaled.number, scaled.scale));
    });
    const yVals = grid.map((g, i) => {
      const scaled = numberToScaledNumberRounded(yMin + i * (yRange / resolution), 5);
      return String(preciseMultiply(scaled.number, scaled.scale));
    });
    seriesList[0].records = [];
    for (let i = 0; i < resolution; i++) {
      for (let j = 0; j < resolution; j++) {
        seriesList[0].records.push({ x: xVals[j], y: yVals[resolution - i - 1], z: String(grid[i][j]) });
      }
    }

    if (seriesList.length > 1) {
      let combinedKey = '';
      for (let i = 0; i < seriesList.length - 1; i++) {
        const series = seriesList[i];
        combinedKey = combinedKey.concat(`${series.key ?? ''}, `);
      }
      combinedKey = combinedKey.concat(`${seriesList[seriesList.length - 1].key ?? ''}`);
      dataset.series[0].key = combinedKey;
      dataset.series = [seriesList[0]];
    }

    const storeXFacet = structuredClone(xFacet);
    const storeYFacet = structuredClone(yFacet);
    dataset.facets = {};
    dataset.facets["x"] = storeXFacet;
    dataset.facets["x"].variableType = 'independent';
    dataset.facets["x"].displayType.orientation = 'horizontal';
    dataset.facets["y"] = storeYFacet;
    dataset.facets["y"].variableType = 'dependent';
    dataset.facets["y"].displayType.orientation = 'vertical';
    dataset.facets["z"] = {
      datatype: "number",
      // Set as the data loads, like a histogram's "Count of …"
      label: this._globalState.l10n.message('labels.datapoint_count'),
      variableType: "dependent",
      measure: "nominal",
      displayType: { type: "marking" }
    };
    manifest.extensions ??= {};
    manifest.extensions.paracharts ??= {};
    manifest.extensions.paracharts.settings ??= {};
    manifest.extensions!.paracharts!.settings!["type.heatmap.xFacet"] = xFacet.label;
    manifest.extensions!.paracharts!.settings!["type.heatmap.yFacet"] = yFacet.label;
    return manifest;
  }

  augmentBubbleManifest(manifest: Manifest): Manifest {
    const dataset = manifest.jim.datasets[0];
    const config = this.config.type.bubble;
    const facetKeys = Object.keys(dataset.facets);
    let seriesList = dataset.series;
    let [xFacetKey, yFacetKey, bubbleFacetKey] = this.checkManifestFacets(manifest);
    if (config.xFacet) {
      xFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.xFacet)![0][0];
    }
    if (config.yFacet) {
      yFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.yFacet)![0][0];
    }
    if (config.bubbleFacet) {
      bubbleFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.bubbleFacet)![0][0];
    }
    const xFacet = dataset.facets[xFacetKey];
    const yFacet = dataset.facets[yFacetKey];
    const bubbleFacet = dataset.facets[bubbleFacetKey];
    let labelFacetKey = '';
    if (config.labelFacet !== '') {
      labelFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.labelFacet)![0][0];
    }
    for (let series of seriesList) {
      const xData = series.records!.map(r => r[xFacetKey]);
      const yData = series.records!.map(r => r[yFacetKey]);
      const bubbleData = series.records!.map(r => r[bubbleFacetKey]);


      //dataset.series[0].records = dataset.series[0].records?.map((r, i) => {
      //  return { x: xData[i], y: yData[i], z: bubbleData[i] }
      //})
      for (let i = 0; i < series.records!.length; i++) {
        series.records![i].x = xData[i];
        series.records![i].y = yData[i];
        series.records![i].z = bubbleData[i];
        if (config.labelFacet !== '') {
          const labelData = series.records!.map(r => r[labelFacetKey]);
          series.records![i]['label'] = labelData[i]
          delete series.records![i][labelFacetKey];
        }
      }
    }

    const storeXFacet = structuredClone(xFacet);
    const storeYFacet = structuredClone(yFacet);
    const storeBubbleFacet = structuredClone(bubbleFacet);
    for (let i = 0; i < facetKeys.length; i++) {
      if (!['number', 'date', 'string'].includes(dataset.facets[facetKeys[i]].datatype)) {
        delete dataset.facets[facetKeys[i]];
        for (let series of seriesList) {
          for (let j = 0; j < series.records!.length; j++) {
            delete series.records![j][facetKeys[i]];
          }
        }

      }
    }
    dataset.facets["x"] = storeXFacet;
    dataset.facets["x"].variableType = 'independent';
    dataset.facets["x"].displayType.orientation = 'horizontal';
    dataset.facets["y"] = storeYFacet;
    dataset.facets["y"].variableType = 'dependent';
    dataset.facets["y"].displayType.orientation = 'vertical';
    dataset.facets["z"] = storeBubbleFacet;
    dataset.facets["z"].variableType = 'dependent';
    dataset.facets["z"].displayType.orientation = undefined;
    if (config.labelFacet !== '') {
      const labelFacet = dataset.facets[labelFacetKey];
      dataset.facets['label'] = structuredClone(labelFacet);
      dataset.facets['label'].displayType.orientation = undefined;
      delete dataset.facets[labelFacetKey];
    }
    manifest.extensions ??= {};
    manifest.extensions.paracharts ??= {};
    manifest.extensions.paracharts.settings ??= {};
    manifest.extensions!.paracharts!.settings!["type.bubble.xFacet"] = xFacet.label;
    manifest.extensions!.paracharts!.settings!["type.bubble.yFacet"] = yFacet.label;
    manifest.extensions!.paracharts!.settings!["type.bubble.bubbleFacet"] = bubbleFacet.label;
    return manifest;
  }

  augmentScatterManifest(manifest: Manifest): Manifest {
    const dataset = manifest.jim.datasets[0];
    const config = this.config.type.scatter;
    const facetKeys = Object.keys(dataset.facets);
    let seriesList = dataset.series;
    let [xFacetKey, yFacetKey] = this.checkManifestFacets(manifest)
    if (config.xFacet) {
      xFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.xFacet)![0][0];
    }
    if (config.yFacet) {
      yFacetKey = Object.entries(manifest.jim.datasets[0].facets).filter(f =>
        f[1].label == config.yFacet)![0][0];
    }
    const xFacet = dataset.facets[xFacetKey];
    const yFacet = dataset.facets[yFacetKey];
    for (let series of seriesList) {
      const xData = series.records!.map(r => r[xFacetKey]);
      const yData = series.records!.map(r => r[yFacetKey]);
      for (let i = 0; i < series.records!.length; i++) {
        series.records![i].x = xData[i];
        series.records![i].y = yData[i];
      }
    }

    const storeXFacet = structuredClone(xFacet);
    const storeYFacet = structuredClone(yFacet);
    for (let i = 0; i < facetKeys.length; i++) {
      if (!['number', 'date', 'string'].includes(dataset.facets[facetKeys[i]].datatype)) {
        delete dataset.facets[facetKeys[i]];
        for (let series of seriesList) {
          for (let j = 0; j < series.records!.length; j++) {
            delete series.records![j][facetKeys[i]];
          }
        }

      }
    }
    dataset.facets["x"] = storeXFacet;
    dataset.facets["x"].variableType = 'independent';
    dataset.facets["x"].displayType.orientation = 'horizontal';
    dataset.facets["y"] = storeYFacet;
    dataset.facets["y"].variableType = 'dependent';
    dataset.facets["y"].displayType.orientation = 'vertical';
    manifest.extensions ??= {};
    manifest.extensions.paracharts ??= {};
    manifest.extensions.paracharts.settings ??= {};
    manifest.extensions!.paracharts!.settings!["type.scatter.xFacet"] = xFacet.label;
    manifest.extensions!.paracharts!.settings!["type.scatter.yFacet"] = yFacet.label;
    return manifest;
  }

  getActionChains() {
    const chains: string[] = [];
    if (this.isTitleHighlighted) {
      chains.push('getTitle().highlight()');
    }
    if (this.isHorizontalAxisHighlighted) {
      chains.push('getHorizontalAxis().highlight()');
    }
    if (this.isVerticalAxisHighlighted) {
      chains.push('getVerticalAxis().highlight()');
    }
    if (this.isEastLegendHighlighted) {
      chains.push('getLegend(east).highlight()');
    }
    if (this.isWestLegendHighlighted) {
      chains.push('getLegend(west).highlight()');
    }
    if (this.isNorthLegendHighlighted) {
      chains.push('getLegend(north).highlight()');
    }
    if (this.isSouthLegendHighlighted) {
      chains.push('getLegend(south).highlight()');
    }
    this._rangeHighlights.forEach(highlight => {
      chains.push(`getRange(${highlight.startPortion}, ${highlight.endPortion}).highlight()`);
    });
    this._highlightedIntersections.forEach(index => {
      chains.push(`getIntersection(${index}).highlight()`);
    });
    this._dimmedSeries.forEach(series => {
      chains.push(`getSeries(${series}).dim()`);
    });
    this._hiddenSeries.forEach(series => {
      chains.push(`getSeries(${series}).hide()`);
    });
    this._visitedDatapoints.forEach(id => {
      const cursor = datapointIdToCursor(id);
      chains.push(`getSeries(${cursor.seriesKey}).getPoint(${cursor.index}).visit()`);
    });
    this._selectedDatapoints.forEach(id => {
      const cursor = datapointIdToCursor(id);
      chains.push(`getSeries(${cursor.seriesKey}).getPoint(${cursor.index}).select()`);
    });
    this._highlightedDatapoints.forEach(id => {
      const cursor = datapointIdToCursor(id);
      chains.push(`getSeries(${cursor.seriesKey}).getPoint(${cursor.index}).highlight()`);
    });
    return chains;
  }

  startTourGuide() {
    this.clearSelected();
    this.clearAllHighlights();
    this.clearPopups();
    this._chartInfo.navMap!.top.goTo('top', {}, true);
  }

  endTourGuide() {
    this.clearSelected();
    this.clearAllHighlights();
    this.clearPopups();
    this.chartInfo.navMap!.top.goTo('top', {}, true);
  }

  dimSeries(seriesKey: string) {
    if (!this._dimmedSeries.includes(seriesKey)) {
      this._dimmedSeries = [...this._dimmedSeries, seriesKey];
    }
  }

  clearSeriesDimming(seriesKey: string) {
    if (this._dimmedSeries.includes(seriesKey)) {
      this._dimmedSeries = this._dimmedSeries.filter(el => el !== seriesKey);
    }
  }

  // Dimmed by hovering or pinning a series (_dimmedSeries), or else by
  // visiting another one (isSeriesDimmed() in series_dimming.ts)
  isSeriesDimmed(seriesKey: string): boolean {
    return isSeriesDimmedBy(seriesKey, this._dimmedSeries, this.visitedSeriesKeys,
      this._allSeriesKeys(), this.config.chart.isDimOtherSeriesOnVisit);
  }

  /** The series with a visited point */
  get visitedSeriesKeys(): Set<string> {
    return new Set([...this._visitedDatapoints].map(id => datapointIdToCursor(id).seriesKey));
  }

  // Every series, the combo chart's too
  protected _allSeriesKeys(): string[] {
    const keys = this._model?.seriesKeys ?? [];
    return this._comboModel ? [...keys, ...this._comboModel.seriesKeys] : keys;
  }

  dimOtherSeries(...seriesKeys: string[]) {
    let toFilter = this._model!.seriesKeys;
    if (this._comboModel) {
      toFilter = [...toFilter, ...this._comboModel.seriesKeys];
    }
    this._dimmedSeries = toFilter.filter(key => !seriesKeys.includes(key));
    this.frontSeries = seriesKeys[0];
  }

  clearAllSeriesDimming() {
    this._dimmedSeries = [];
  }

  clearAllPointsDimming() {
    this._lowlightedDatapoints = new Set();
  }

  get pinnedSeriesKey(): string | null {
    return this._pinnedSeriesKey;
  }

  pinSeries(seriesKey: string) {
    this._pinnedSeriesKey = seriesKey;
    this.dimOtherSeries(seriesKey);
  }

  get pinnedBubbleSize(): string | null {
    return this._pinnedBubbleSize;
  }

  set pinnedBubbleSize(size: string | null) {
    this._pinnedBubbleSize = size;
  }

  get pinnedCluster(): number | null {
    return this._pinnedCluster;
  }

  set pinnedCluster(index: number | null) {
    this._pinnedCluster = index;
  }

  unpinSeries() {
    this._pinnedSeriesKey = null;
    this.clearAllSeriesDimming();
  }

  hideSeries(seriesKey: string) {
    if (this._hiddenSeries.includes(seriesKey)) return;
    this._hiddenSeries = [...this._hiddenSeries, seriesKey];
  }

  unhideSeries(seriesKey: string) {
    if (this._hiddenSeries.includes(seriesKey)) {
      this._hiddenSeries = this._hiddenSeries.filter(el => el !== seriesKey);
    }
  }

  isSeriesHidden(seriesKey: string): boolean {
    return this._hiddenSeries.includes(seriesKey);
  }

  hideOtherSeries(...seriesKeys: string[]) {
    this._hiddenSeries = this._model!.seriesKeys.filter(key => !seriesKeys.includes(key));
  }

  hideAllSeries() {
    this._hiddenSeries = [...this._model!.seriesKeys];
  }

  unhideAllSeries() {
    this._hiddenSeries = [];
  }

  hideSize(size: string) {
    if (this._hiddenBubbleSize.includes(size)) return;
    this._hiddenBubbleSize = [...this._hiddenBubbleSize, size];
  }

  unhideSize(size: string) {
    if (this._hiddenBubbleSize.includes(size)) {
      this._hiddenBubbleSize = this._hiddenBubbleSize.filter(el => el !== size);
    }
  }

  isSizeHidden(size: string): boolean {
    return this._hiddenBubbleSize.includes(size);
  }

  hideCluster(index: number) {
    if (this._hiddenCluster.includes(index)) return;
    this._hiddenCluster = [...this._hiddenCluster, index];
  }

  unhideCluster(index: number) {
    if (this._hiddenCluster.includes(index)) {
      this._hiddenCluster = this._hiddenCluster.filter(el => el !== index);
    }
  }

  isClusterHidden(index: number): boolean {
    return this._hiddenCluster.includes(index);
  }

  clearThresholds() {
    this._thresholds = [];
  }

  clearArrows() {
    this._arrows = [];
  }

  announce(
    msg: string | readonly Fact[] | HighlightedSummary,
    clearAriaLive = false,
    startFrom = 0,
    target: AnnounceTarget = 'all'
  ): void {
    /*
    This sends an announcement to the Status Bar.
    If the `msg` argument is an array, it joins the strings together with a
    line-break, for clarity of reading, and the exploration bar shows a list,
    or sentences (controlPanel.caption.explorationBarFormat).
    */

    let announcement = '';
    let html = '';
    const linebreak = '\r\n';  // TODO: add option-based flags to enable or disable?
    let highlights: Highlight[] = [];
    let facts: readonly Fact[] | undefined;

    if (typeof msg === 'string') {
      announcement = msg;
      html = msg;
    } else if (Array.isArray(msg)) {
      announcement = joinStrArray(msg.map(factText), linebreak);
      html = factsHTML(msg);
      facts = msg;
    } else if ('text' in msg) {
      announcement = msg.text;
      html = msg.html;
      highlights = msg.highlights ?? [];
    }

    if (this.config.ui.isAnnouncementEnabled) {
      this.announcement = { text: announcement, html, facts, highlights, clear: clearAriaLive, startFrom, target };
    }
  }

  getDatapoint(datapointId: string): Datapoint {
    const cursor = datapointIdToCursor(datapointId);
    const datapoint = this._model!.atKeyAndIndex(cursor.seriesKey, cursor.index);
    if (!datapoint) throw new Error(`no datapoint with ID '${datapointId}'`);
    return datapoint;
  }

  get visitedDatapoints() {
    return this._visitedDatapoints;
  }

  get prevVisitedDatapoints() {
    return this._prevVisitedDatapoints;
  }

  get prevHighlightedElements() {
    return this._prevHighlightedElements;
  }

  get everVisitedDatapoints() {
    return this._everVisitedDatapoints;
  }

  /**
   * What the visited points were visited as: a whole 'series', 'chord', or
   * 'sequence', say, or 'datapoint' for points on their own. Ask this, not
   * the navigation cursor's type, how to show the visited points: visiting
   * points through the API leaves the cursor where it is.
   */
  get visitType(): NavNodeType {
    return this._visitType;
  }

  /**
   * Make these the visited points, replacing the last ones.
   *
   * @param visitType - What they're visited as. Moving the navigation cursor
   *   passes its type (NavMap.visitDatapoints()); any other visit is of
   *   points on their own.
   */
  visit(datapoints: Datapoint[], visitType: NavNodeType = 'datapoint') {
    this._visitType = visitType;
    this._prevVisitedDatapoints = this._visitedDatapoints;
    this._visitedDatapoints = new Set();
    datapoints.forEach(datapoint => {
      this._visitedDatapoints.add(makeDatapointId(datapoint.seriesKey, datapoint.datapointIndex));
    });
    for (const datapoint of datapoints) {
      this._everVisitedDatapoints.add(makeDatapointId(datapoint.seriesKey, datapoint.datapointIndex));
    }
    if (this.config.controlPanel.isMDRAnnotationsVisible) {
      if (this._prevVisitedDatapoints.size > 0) {
        this.removeMDRAnnotations(this._prevVisitedDatapoints);
      }
      this.showMDRAnnotations();
    }
  }

  protected _datapointSetHas(
    seriesKey: string, index: number, collection: Set<string>
  ): boolean {
    return collection.has(`${seriesKey}${DATAPOINT_ID_SEP}${index}`);
  }

  protected _datapointSetHasSeries(seriesKey: string, collection: Set<string>): boolean {
    const prefix = seriesKey + DATAPOINT_ID_SEP;
    for (const id of collection) {
      if (id.startsWith(prefix)) return true;
    }
    return false;
  }

  isVisited(seriesKey: string, index: number) {
    return this._datapointSetHas(seriesKey, index, this._visitedDatapoints);
  }

  isVisitedSeries(seriesKey: string) {
    return this._datapointSetHasSeries(seriesKey, this._visitedDatapoints);
  }

  wasVisited(seriesKey: string, index: number) {
    return this._datapointSetHas(seriesKey, index, this._prevVisitedDatapoints);
  }

  wasVisitedSeries(seriesKey: string) {
    return this._datapointSetHasSeries(seriesKey, this._prevVisitedDatapoints);
  }

  everVisited(seriesKey: string, index: number): boolean {
    return this._datapointSetHas(seriesKey, index, this._everVisitedDatapoints);
  }

  everVisitedSeries(seriesKey: string): boolean {
    return this._datapointSetHasSeries(seriesKey, this._everVisitedDatapoints);
  }

  clearVisited() {
    this._visitType = 'datapoint';
    this._prevVisitedDatapoints = this._visitedDatapoints;
    this._visitedDatapoints = new Set();
  }

  get highlightedDatapoints() {
    return this._highlightedDatapoints;
  }

  get lowlightedDatapoints() {
    return this._lowlightedDatapoints;
  }

  get hiddenDatapoints() {
    return this._hiddenDatapoints;
  }

  set hiddenDatapoints(set: Set<string>) {
    this._hiddenDatapoints = set;
  }

  highlightDatapoint(seriesKey: string, index: number, creator: 'User' | 'ParaCharts' = 'ParaCharts') {
    const highlightText = this.chartInfo ? this.chartInfo.datapointText(this.model!.series.filter(s =>
      s.key == seriesKey)[0].datapoints[index]) : '';
    this.annotatePoint(highlightText, seriesKey, index, 0, true, creator);
  }

  clearDatapointHighlight(seriesKey: string, index: number) {
    const seriesIndex = this.model!.seriesKeys.indexOf(seriesKey);
    const targetAnnotation = this.model!.allDatapointAnnotations.filter(dp =>
      dp.seriesIndex == seriesIndex && dp.datapointIndex == index)[0];
    this.model?.removeAnnotation(targetAnnotation.id);
    this._removeAnnotationPopups(targetAnnotation.id);
  }

  /**
   * Remove an annotation's popup, whichever kind it is (persistent while
   * it's selected, an annotation popup otherwise), and redraw. For a
   * highlight, which is a temporary annotation, being cleared: its popup
   * goes now, not at the next render.
   */
  protected _removeAnnotationPopups(annotationId: string) {
    this.removePersistentPopup(annotationPopupId(annotationId));
    this.removePopup(annotationPopupId(annotationId), 'annotation');
  }

  get crosshairedDatapoints() {
    return this._crosshairedDatapoints;
  }

  get dataSpaceCrosshairs() {
    return this._dataSpaceCrosshairs;
  }

  addDatapointCrosshair(seriesKey: string, index: number) {
    this._crosshairedDatapoints = new Set([
      ...this._crosshairedDatapoints.values(),
      makeDatapointId(seriesKey, index)
    ]);
  }

  clearDatapointCrosshair(seriesKey: string, index: number) {
    this._crosshairedDatapoints = new Set(
      [...this._crosshairedDatapoints.values()].filter(id => id !== makeDatapointId(seriesKey, index))
    );
  }

  addDataSpaceCrosshair(x: string, y: string) {
    this._dataSpaceCrosshairs = new Set([
      ...this._dataSpaceCrosshairs.values(),
      { x: x, y: y }
    ]);
  }

  clearDataSpaceCrosshair(x: string, y: string) {
    this._dataSpaceCrosshairs = new Set(
      [...this._dataSpaceCrosshairs.values()].filter(ch => ch.x !== x || ch.y !== y)
    );
  }

  isDatapointHighlighted(seriesKey: string, index: number): boolean {
    return this._highlightedDatapoints.has(makeDatapointId(seriesKey, index));
  }

  isDatapointLowlighted(seriesKey: string, index: number): boolean {
    return this._lowlightedDatapoints.has(makeDatapointId(seriesKey, index));
  }

  isDatapointHidden(seriesKey: string, index: number): boolean {
    return this._hiddenDatapoints.has(makeDatapointId(seriesKey, index)) || this._hiddenSeries.includes(seriesKey);
  }

  lowlightDatapoint(seriesKey: string, index: number) {
    this._lowlightedDatapoints.add(
      makeDatapointId(seriesKey, index)
    );
  }

  hideDatapoint(seriesKey: string, index: number) {
    this._hiddenDatapoints.add(
      makeDatapointId(seriesKey, index)
    );
  }

  clearDatapointLowlight(seriesKey: string, index: number) {
    this._lowlightedDatapoints = new Set(
      [...this._lowlightedDatapoints.values()].filter(id => id !== makeDatapointId(seriesKey, index))
    );
  }

  clearDatapointHidden(seriesKey: string, index: number) {
    this._hiddenDatapoints = new Set(
      [...this._hiddenDatapoints.values()].filter(id => id !== makeDatapointId(seriesKey, index))
    );
  }

  clearAllDatapointHighlights() {
    this._highlightedDatapoints = new Set();
  }

  clearAllDatapointLowlights() {
    this._lowlightedDatapoints = new Set();
  }

  clearAllDatapointHidden() {
    this._hiddenDatapoints = new Set();
  }

  get highlightedSequences() {
    return this._highlightedSequences;
  }

  highlightSequence(
    seriesKey: string,
    startIndex: number,
    endIndex: number,
    creator: 'User' | 'ParaCharts' = 'ParaCharts'
  ) {
    const seriesAnalysis = this.seriesAnalyses[seriesKey]!;
    const index = seriesAnalysis.sequences.findIndex(s => s.start === startIndex && s.end === endIndex);
    const labels = this.model!.series[0].datapoints.map(
      (p) => formatBox(p.facetBox('x')!, this.getFormatType('horizTick'))
    );
    const points = this.model!.series.find(s => s.key === seriesKey)!.datapoints;
    const slopeInfo = seriesAnalysis.sequences[index]?.slopeInfo;
    const l10n = this._globalState.l10n;
    // The same text as the sequence's popup (popup_layer.ts). It may not be one
    // of these: descriptions find their own if some values are estimated or
    // projected (status_sentences.ts). Then it has the series' name instead.
    const text = describeRun(l10n, slopeInfo ? l10n.message(`messages.trend.${trendName(slopeInfo.classes[0])}_trend`)
      : this.model!.atKey(seriesKey)!.getLabel(),
      points.slice(startIndex, endIndex) as PlaneDatapoint[], labels.slice(startIndex, endIndex));
    this.annotateSequence(seriesKey, startIndex, endIndex, text, true, creator);
  }

  clearSequenceHighlight(seriesKey: string, startIndex: number, endIndex: number) {
    const seriesIndex = this.model!.seriesKeys.indexOf(seriesKey);
    const targetAnnot = this.model!.allSequenceAnnotations.filter(a => a.seriesIndex == seriesIndex
      && a.startIndex == startIndex
      && a.endIndex == endIndex)[0];
    this.model!.removeAnnotation(targetAnnot.id);
    // Its popup goes now, as for a datapoint highlight above
    this._removeAnnotationPopups(targetAnnot.id);
  }

  clearAllSequenceHighlights() {
    this._highlightedSequences = new Set();
  }

  get highlightedIntersections(): Set<number> {
    return this._highlightedIntersections;
  }

  highlightIntersection(
    series1Key: string,
    series2Key: string,
    intersectionIndex = 0,
    crosshair: boolean,
    betweenSeriesHighlight: boolean,
    creator: 'User' | 'ParaCharts' = 'ParaCharts'
  ) {
    const series = this.model!.series;
    const targetSeries1 = this.model!.atKey(series1Key)!;
    const targetSeries2 = this.model!.atKey(series2Key)!;
    const series1Index = series.findIndex(s => s.key == series1Key);
    const series2Index = series.findIndex(s => s.key == series2Key);
    const targetIntersection = (this.model! as PlaneModel).intersections.filter(i =>
      i.series.includes(targetSeries1.key)
      && i.series.includes(targetSeries2.key))[intersectionIndex];
    if (!targetIntersection) {
      return;
    }
    // Saved in the annotation, so it stays in the language it was made in
    const text = this._globalState.l10n.message('messages.annotation.intersection',
      { first: targetSeries1.label, second: targetSeries2.label });
    const annot = {
      type: 'intersection-annotation',
      series1Index: series1Index,
      series2Index: series2Index,
      intersectionIndex: intersectionIndex,
      intersection: targetIntersection,
      text: text,
      crosshair: crosshair,
      highlightAfter: betweenSeriesHighlight,
      id: `intersection-${this.model!.nextAnnotID()}`,
      temporary: true,
      relationship: 'marker',
      creator
    }
    this.model?.addAnnotation(annot);
    this.refreshParaView();
  }

  highlightCluster(index: number) {
    this._highlightedClusters = new Set([
      ...this._highlightedClusters.values(),
      index
    ]);
  }

  get highlightedClusters() {
    return this._highlightedClusters;
  }

  clearIntersectionHighlight(series1Key: string, series2Key: string, intersectionIndex = 0) {
    const series = this.model!.series;
    const targetSeries1 = this.model!.atKey(series1Key)!;
    const targetSeries2 = this.model!.atKey(series2Key)!;
    const series1Index = series.findIndex(s => s.key == series1Key);
    const series2Index = series.findIndex(s => s.key == series2Key);
    const annot = this.model?.allIntersectionAnnotations.filter(a => a.series1Index == series1Index
      && a.series2Index == series2Index && a.intersectionIndex == intersectionIndex)[0];
    if (annot) {
      this.model?.removeAnnotation(annot.id);
      this.refreshParaView();
    }
  }

  clearAllAxisLabelHighlights() {
    this._highlightedAxisLabels = new Set();
  }

  get highlightedAxisLabels(): Set<HighlightAxisOptions> {
    return this._highlightedAxisLabels;
  }

  highlightAxisLabel(options: HighlightAxisOptions) {
    this._highlightedAxisLabels = new Set([
      ...this._highlightedAxisLabels.values(),
      { tierIndex: options.tierIndex, labelIndex: options.labelIndex, orientation: options.orientation }
    ]);
  }

  clearAxisLabelHighlight(options: HighlightAxisOptions) {
    this._highlightedAxisLabels = new Set(
      [...this._highlightedAxisLabels.values()].filter(l => (l.labelIndex !== options.labelIndex
        || l.tierIndex !== options.tierIndex
        || l.orientation !== options.orientation))
    );
  }

  clearAllIntersectionHighlights() {
    this._highlightedIntersections = new Set();
  }

  clearClusterShellViews() {
    this._clusterShellViews.splice(0, this._clusterShellViews.length);
  }

  highlightTitle(creator: 'User' | 'ParaCharts' = 'ParaCharts') {
    const annot = {
      type: "title-annotation",
      text: this.title,
      temporary: true,
      relationship: 'marker',
      id: `title-${this.model!.nextAnnotID()}`,
      creator
    };
    this.model!.addAnnotation(annot);
    this.refreshParaView();
  }

  clearTitleHighlight() {
    this.model!.allTitleAnnotations.forEach(a => this.model?.removeAnnotation(a.id));
    this.refreshParaView();
  }

  highlightAxis(axis: "x" | "y", creator: 'User' | 'ParaCharts' = 'ParaCharts') {
    const annot: AxisAnnotation = {
      type: 'axis-annotation',
      axis: axis,
      text: 'test',
      temporary: true,
      kind: 'highlight',
      relationship: 'marker',
      id: `vert-axis-${this.model!.nextAnnotID()}`,
      creator
    };
    this.model!.addAnnotation(annot);
    this.refreshParaView();
  }

  clearAxisHighlight(axis: "x" | "y") {
    this.model!.allAxisAnnotations.filter(a =>
      a.axis == axis && a.kind == 'highlight').forEach(a =>
        this.model?.removeAnnotation(a.id))
    this.refreshParaView();
  }


  clearAllHighlights() {
    this.model?.clearTemporaryAnnotations();
    this.clearAllDatapointHighlights();
    this.clearAllSequenceHighlights();
    this.clearAllIntersectionHighlights();
    this.clearAllRangeHighlights();
    this.clearAllSeriesDimming();
    this.clearAllAxisLabelHighlights();
    this.clearCrosshairs();
    this._highlightedClusters = new Set();
    this._clusterShellViews = [];
    this.isTitleHighlighted = false;
    this.isHorizontalAxisHighlighted = false;
    this.isVerticalAxisHighlighted = false;
    this.isEastLegendHighlighted = false;
    this.isWestLegendHighlighted = false;
    this.isNorthLegendHighlighted = false;
    this.isSouthLegendHighlighted = false;
    this.updateConfig(draft => {
      draft.type.scatter.isShowTrendLine = false
    });
    this.clearPopups();
    this.refreshParaView();
  }

  get selectedDatapoints() {
    return this._selectedDatapoints;
  }

  get prevSelectedDatapoints() {
    return this._prevSelectedDatapoints;
  }

  select() {
    let newSelection = new Set<string>();
    if (this._visitedDatapoints.size === 1) {
      const datapointId = [...this._visitedDatapoints.values()][0];
      const { seriesKey, index } = datapointIdToCursor(datapointId);
      if (!this.isSelected(seriesKey, index)
        || this._selectedDatapoints.size > 1) {
        newSelection.add(datapointId);
      }
    } else {
      for (const datapointId of this._visitedDatapoints) {
        const { seriesKey, index } = datapointIdToCursor(datapointId);
        if (!this.isSelected(seriesKey, index)) {
          newSelection.add(datapointId);
        }
      }
    }
    this._prevSelectedDatapoints = this._selectedDatapoints;
    this._selectedDatapoints = newSelection;
  }

  extendSelection() {
    const newSelection = new Set(this._selectedDatapoints);
    for (const datapointId of this._visitedDatapoints) {
      const { seriesKey, index } = datapointIdToCursor(datapointId);
      if (this.isSelected(seriesKey, index)) {
        newSelection.delete(datapointId);
      } else {
        newSelection.add(datapointId);
      }
    }
    this._prevSelectedDatapoints = this._selectedDatapoints;
    this._selectedDatapoints = newSelection;
  }

  isSelected(seriesKey: string, index: number) {
    return this._datapointSetHas(seriesKey, index, this._selectedDatapoints);
  }

  isSelectedSeries(seriesKey: string) {
    return this._datapointSetHasSeries(seriesKey, this._selectedDatapoints);
  }

  wasSelected(seriesKey: string, index: number) {
    return this._datapointSetHas(seriesKey, index, this._prevSelectedDatapoints);
  }

  wasSelectedSeries(seriesKey: string) {
    return this._datapointSetHasSeries(seriesKey, this._prevSelectedDatapoints);
  }

  /** Select these, in place of any others */
  selectDatapoints(ids: Iterable<string>) {
    this._prevSelectedDatapoints = this._selectedDatapoints;
    this._selectedDatapoints = new Set(ids);
  }

  clearSelected() {
    this._prevSelectedDatapoints = this._selectedDatapoints;
    this._selectedDatapoints = new Set();
  }

  removeSelectedAnnotation(id: string) {
    this._selectedAnnotations = this._selectedAnnotations.filter(a => a !== id);
  }

  getFormatType(context: FormatContext): FormatType {
    return context === 'domId' ? 'domId'
      : SettingsManager.get(FORMAT_CONTEXT_SETTINGS[context], this.config) as FormatType;
  }

  annotatePoint(
    text: string,
    seriesKey: string,
    datapointIndex: number,
    datasetIndex = 0,
    isTemporary = false,
    creator: 'User' | 'ParaCharts' = 'User'
  ) {
    if (this.model?.annotations.find((annot: DatapointAnnotation) =>
      this.model!.seriesKeys[annot.seriesIndex] === seriesKey && annot.datapointIndex === datapointIndex && annot.text === text)) {
      return;
    }
    const seriesIndex = this.model!.seriesKeys.indexOf(seriesKey) ?? 0;
    const recordLabel = formatXYDatapointX(
      this._model!.atKeyAndIndex(seriesKey, datapointIndex) as PlaneDatapoint, 'raw');
    const id = `${seriesKey}-${recordLabel}-${this.model?.nextAnnotID()}`
    const annot = {
      text,
      type: 'datapoint-annotation',
      seriesIndex,
      datapointIndex,
      datasetIndex,
      id: id,
      temporary: isTemporary,
      relationship: 'marker',
      creator
    }
    this._selectedAnnotations.push(id);
    this.model!.addAnnotation(annot);
  }

  annotateSequence(
    seriesKey: string,
    startIndex: number,
    endIndex: number,
    text: string,
    isTemporary = false,
    creator: 'User' | 'ParaCharts' = 'User'
  ) {
    if (this.model?.allSequenceAnnotations.find((annot: SequenceAnnotation) =>
      this.model!.seriesKeys[annot.seriesIndex] === seriesKey && annot.startIndex === startIndex
      && annot.endIndex == endIndex && annot.text === text)) {
      return;
    }
    const seriesIndex = this.model!.seriesKeys.indexOf(seriesKey) ?? 0;
    const id = `${seriesKey}-${startIndex}-${endIndex}-${this.model?.nextAnnotID()}`
    const annot = {
      type: 'sequence-annotation',
      seriesIndex,
      startIndex,
      endIndex,
      text,
      id: id,
      temporary: isTemporary,
      relationship: 'marker',
      creator
    };
    this._selectedAnnotations.push(id);
    this.model!.addAnnotation(annot);
  }
  addDataspaceArrowAnnotation(startX: number, startY: number, endX: number, endY: number, text: string,
   isTemporary: boolean = false, creator: 'User' | 'ParaCharts' = 'User') {
    const id = `arrow-${startX},${startY}-${endX},${endY}-${this.model?.nextAnnotID()}`
    const annot = {
      type: 'arrow-annotation',
      from: {space: 'data', x: startX, y: startY},
      to: {space: 'data', x: startX, y: startY},
      text: text,
      id: id,
      temporary: isTemporary,
      relationship: 'marker',
      creator
    };
    this._selectedAnnotations.push(id);
    this.model!.addAnnotation(annot);

  }
  addPlotspaceArrowAnnotation(startX: number, startY: number, endX: number, endY: number, text: string,
   isTemporary: boolean = false, creator: 'User' | 'ParaCharts' = 'User') {
    const id = `arrow-${startX},${startY}-${endX},${endY}-${this.model?.nextAnnotID()}`
    const annot = {
      type: 'arrow-annotation',
      from: {space: 'plot', x: startX, y: startY},
      to: {space: 'plot', x: startX, y: startY},
      text: text,
      id: id,
      temporary: isTemporary,
      relationship: 'marker',
      creator
    };
    this._selectedAnnotations.push(id);
    this.model!.addAnnotation(annot);

  }
  addDatapointArrowAnnotation(startSerieskey: string, startIndex: number, endSeriesKey: string, endIndex: number, text: string,
   isTemporary: boolean = false, creator: 'User' | 'ParaCharts' = 'User') {
    const id = `arrow-${startSerieskey},${startIndex}-${endSeriesKey},${endIndex}-${this.model?.nextAnnotID()}`
    const annot = {
      type: 'arrow-annotation',
      from: {space: 'datapoint', seriesKey: startSerieskey, index: startIndex},
      to: {space: 'datapoint', seriesKey: endSeriesKey, index: endIndex},
      text: text,
      id: id,
      temporary: isTemporary,
      relationship: 'marker',
      creator
    };
    this._selectedAnnotations.push(id);
    this.model!.addAnnotation(annot);

  }
  async showMDRAnnotations() {
    if (this.type === 'line') {
      if (this.config.controlPanel.isMDRAnnotationsVisible) {
        let seriesAnalysis;
        let seriesKey: string;
        if (this.visitedDatapoints.size > 0) {
          seriesKey = datapointIdToCursor(this.visitedDatapoints.keys().next().value!).seriesKey;
          seriesAnalysis = this.model
            ? await (this.model as PlaneModel).getSeriesAnalysis(seriesKey)
            : undefined;
        } else {
          seriesKey = this.model!.series[0][0].seriesKey;
          seriesAnalysis = this.model
            ? await (this.model as PlaneModel).getSeriesAnalysis(seriesKey)
            : undefined;
        };
        if (!seriesAnalysis) {
          this.log.info("This chart does not support AI trend annotations")
          // Off, not flipped back: we only get here with the setting on
          this.updateConfig(draft => {
            draft.controlPanel.isMDRAnnotationsVisible = false;
          });
          return;
        };
        const length = this.model!.series[0].length - 1;
        let relevantSequences = seriesAnalysis?.sequences
        for (let sequence of relevantSequences!) {
          this.highlightRange(sequence.start / length, (sequence.end - 1) / length);
        };

        this.addModelLineBreaks(seriesAnalysis!.sequences, seriesKey);
        this.addModelTrendLines(seriesAnalysis!.sequences, seriesKey);

        const l10n = this._globalState.l10n;
        // "1950 to 1970 (Falling)" for each sequence, which then go together into
        // one sentence. It's saved in the annotation, so it stays in the language
        // it was made in.
        const sequences = relevantSequences!.map((seq) => {
          const start = formatBox(this.model!.allPoints[seq.start].facetBox("x")!, this.getFormatType('horizTick'));
          const end = formatBox(this.model!.allPoints[seq.end - 1].facetBox("x")!, this.getFormatType('horizTick'));
          const trend = trendName(seq.slopeInfo.classes[0]);
          return l10n.message('messages.trend.sequence', { start, end, trend: l10n.message(`messages.trend.${trend}`) });
        });
        const message = l10n.message('messages.trend.detected', {
          count: String(sequences.length), sequences: sequences.join(', '),
        });
        this._removeTrendAnnotation();
        const annot = {
          type: 'trend',
          id: `trend-analysis-annotation`,
          text: message,
          creator: "ParaCharts"
        };
        this.model?.addAnnotation(annot);
      } else {
        this.removeMDRAnnotations();
      }
    } else {
      this.log.info("Trend annotations not currently supported for this chart type");
      // Off, not flipped: a toggle that turned them on is undone, and a call
      // with them already off (the Line break dialog's Reset) leaves them off
      // instead of turning them on
      if (this.config.controlPanel.isMDRAnnotationsVisible) {
        this.updateConfig(draft => {
          draft.controlPanel.isMDRAnnotationsVisible = false;
        });
      }
    }
  }

  /**
   * Remove the note about trends, if there is one. It's only in the model's
   * list, never in the manifest, so it's taken out of the list here.
   *
   * NOT WITH THE MODEL'S removeAnnotation(): given an id that isn't in the
   * manifest, that removes the manifest's last annotation too (findIndex()
   * gives -1, and splice(-1, 1) is the last). So showing trends took the
   * author's last threshold out of the manifest, and it couldn't be moved.
   */
  protected _removeTrendAnnotation() {
    const annotations = this.model?.annotations;
    const index = annotations?.findIndex(({ id }) => id === 'trend-analysis-annotation') ?? -1;
    if (index >= 0) annotations!.splice(index, 1);
  }

  async removeMDRAnnotations(visitedDatapoints?: Set<string>) {
    let seriesAnalysis: SeriesAnalysis | null = null;
    let seriesKey: string | null = null;
    if (!visitedDatapoints) {
      visitedDatapoints = this.visitedDatapoints;
    }
    if (this.type !== 'line') {
      // No MDR annotations need to be removed
    } else if (visitedDatapoints.size > 0) {
      seriesKey = datapointIdToCursor(visitedDatapoints.keys().next().value!).seriesKey;
      seriesAnalysis = this.model
        ? await (this.model as PlaneModel).getSeriesAnalysis(seriesKey)
        : null;
    } else {
      seriesKey = this.model!.series[0][0].seriesKey;
      seriesAnalysis = this.model
        ? await (this.model as PlaneModel).getSeriesAnalysis(seriesKey)
        : null;
    }
    const length = this.model!.series[0].length - 1;
    let relevantSequences = seriesAnalysis?.sequences;
    for (let sequence of relevantSequences!) {
      this.clearRangeHighlight(sequence.start / length, (sequence.end - 1) / length);
    }

    if (seriesKey !== null) {
      this.removeModelLineBreaks(seriesAnalysis!.sequences, seriesKey);
      this.removeModelTrendLines(seriesAnalysis!.sequences, seriesKey);
    }
    this._removeTrendAnnotation();
  }

  protected _getUrlAnnotations() {
    const trimText = (textStr: string) =>
      textStr.replace(/(\r\n|\n|\r)/gm, '').replace(/\s+/g, ' ').trim();

    let location = window.location;
    let page_url = location.hostname + location.pathname;
    let page_title = document.title;

    let isAnnotation = false;
    let query = location.search;
    if (query) {
      var url_params = new URLSearchParams(query);
      let searchStr = url_params.get('text');
      let note_str = url_params.get('note');

      if (searchStr) {
        isAnnotation = false;
        searchStr = trimText(searchStr);
        // find_text_nodes();
      }
    }
  }

  highlightRange(startPortion: number, endPortion: number) {
    if (this._rangeHighlights.find(rhl =>
      rhl.startPortion === startPortion && rhl.endPortion === endPortion)) {
      this.log.warn(`attempting to highlight already highlighted range: ${[startPortion, endPortion]}`);
      return;
    }
    this._rangeHighlights = [...this._rangeHighlights, { startPortion, endPortion }];
  }

  /** Mark a gridline, by id, as hovered or not (hoveredGridlines) */
  setGridlineHovered(id: string, hovered: boolean) {
    const has = this.hoveredGridlines.includes(id);
    if (hovered && !has) {
      this.hoveredGridlines = [...this.hoveredGridlines, id];
    } else if (!hovered && has) {
      this.hoveredGridlines = this.hoveredGridlines.filter(other => other !== id);
    }
  }

  clearRangeHighlight(startPortion: number, endPortion: number) {
    const index = this._rangeHighlights.findIndex(rhl =>
      rhl.startPortion === startPortion && rhl.endPortion === endPortion);
    if (index === -1) {
      this.log.warn(`attempting to unhighlight unhighlighted already range: ${[startPortion, endPortion]}`);
      return;
    }
    this._rangeHighlights = this._rangeHighlights.toSpliced(index, 1);
  }

  clearAllRangeHighlights() {
    this._rangeHighlights = [];
  }

  getModelCsv() {
    const xLabel = this._model!.getFacet(this.model!.independentFacetKeys[0])!.label; // TODO: Assumes exactly 1 indep facet
    return papa.unparse(this.model!.series[0].datapoints.map((dp, i) => ({
      [xLabel]: formatXYDatapointX(dp as PlaneDatapoint, 'raw'),
      ...Object.fromEntries(this.model!.series.map(s =>
        [s.key, formatXYDatapointY(s[i] as PlaneDatapoint, 'value')]))
    })));
  }

  addModelLineBreaks(sequences: SequenceInfo[], seriesKey: string) {
    const series = this.model!.series.filter(s => s[0].seriesKey == seriesKey)[0]
    const length = series.length - 1
    for (let seq of sequences) {
      this.addLineBreak(seq.start / length, seq.start, seriesKey, true)
    }
    this.addLineBreak((sequences[sequences.length - 1].end - 1) / length, sequences[sequences.length - 1].end - 1, seriesKey, true)

  }

  removeModelLineBreaks(sequences: SequenceInfo[], seriesKey: string) {
    const series = this.model!.series.filter(s => s[0].seriesKey == seriesKey)[0]
    const length = series.length - 1
    for (let seq of sequences) {
      const index = this._modelLineBreaks.findIndex(lb =>
        lb.startPortion === seq.start / length);
      if (index === -1) {
        //throw new Error('range not highlighted');
      }
      else {
        this._modelLineBreaks = this._modelLineBreaks.toSpliced(index, 1);
      }
    }
    const index = this._modelLineBreaks.findIndex(lb =>
      lb.startPortion === (sequences[sequences.length - 1].end - 1) / length);
    if (index === -1) {
      //throw new Error('range not highlighted');
    }
    else {
      this._modelLineBreaks = this._modelLineBreaks.toSpliced(index, 1);
    }
  }

  addLineBreak(startPortion: number, index: number, seriesKey: string, forModel: boolean) {
    if (forModel) {
      if (this._modelLineBreaks.find(lb =>
        lb.startPortion === startPortion)) {
        //throw new Error('range already highlighted');
      }
      else {
        this._modelLineBreaks = [...this._modelLineBreaks, { startPortion: startPortion, seriesKey: seriesKey, index: index }];
      }
    }
    else {
      if (this._userLineBreaks.find(lb =>
        lb.startPortion === startPortion && lb.seriesKey === seriesKey)) {
        //throw new Error('range already highlighted');
      }
      else {
        this._userLineBreaks.push({ startPortion: startPortion, seriesKey: seriesKey, index: index })
      }
    }
  }

  addUserLineBreaks() {
    for (const datapointId of this.selectedDatapoints) {
      //const [seriesKey, index] = keyIdx.split('-');
      const { seriesKey, index } = datapointIdToCursor(datapointId);
      const seriesIndex = this.model!.seriesKeys.indexOf(seriesKey);
      const series = this.model!.series[seriesIndex];
      const length = series.length - 1;
      this.addLineBreak(index / length, index, seriesKey, false)
      const annot = {
        type: "linebreak-annotation",
        seriesIndex,
        index,
        id: `line-break-${index}`,
        // Saved in the annotation, so it stays in the language it was made in
        text: this._globalState.l10n.message('messages.annotation.line_break',
          { series: series.label, place: String(series.rawData[index].x) }),
        creator: "User"
      };
      this.model?.addAnnotation(annot);
      this.postNotice('addLineBreak', { seriesKey, index });
    }
    if (this.userLineBreaks.length) {
      this.clearUserTrendLines();
      for (let seriesKey of new Set(this.userLineBreaks.map(a => { return a.seriesKey }))) {
        let lbs = this.userLineBreaks.filter(a => a.seriesKey === seriesKey).sort((a, b) => a.index - b.index)
        this.addTrendLine(0, lbs[0].startPortion, 0, lbs[0].index + 1, seriesKey, false)
        for (let i = 0; i < lbs.length - 1; i++) {
          this.addTrendLine(lbs[i].startPortion, lbs[i + 1].startPortion, lbs[i].index, lbs[i + 1].index + 1, seriesKey, false)
        }
        const series = this.model!.series.filter(s => s[0].seriesKey == seriesKey)[0]
        const length = series.length - 1
        this.addTrendLine(lbs[lbs.length - 1].startPortion, 1, lbs[lbs.length - 1].index, length + 1, seriesKey, false)
      }
    }
  }


  addModelTrendLines(sequences: SequenceInfo[], seriesKey: string) {
    const series = this.model!.series.filter(s => s[0].seriesKey == seriesKey)[0]
    const length = series.length - 1
    for (let seq of sequences) {
      this.addTrendLine(seq.start / length, (seq.end - 1) / length, seq.start, seq.end, seriesKey, true)
    }
  }

  addTrendLine(startPortion: number, endPortion: number, startIndex: number, endIndex: number, seriesKey: string, forModel: boolean) {
    if (forModel) {
      if (this._modelTrendLines.find(tl =>
        tl.startPortion === startPortion && tl.endPortion === endPortion)) {
        //throw new Error('range already highlighted');
      }
      else {
        this._modelTrendLines = [...this._modelTrendLines, { startPortion: startPortion, endPortion: endPortion, startIndex: startIndex, endIndex: endIndex, seriesKey: seriesKey }];
      }
    }
    else {
      if (this._userTrendLines.find(tl =>
        tl.startPortion === startPortion && tl.endPortion === endPortion && tl.seriesKey === seriesKey)) {
        //throw new Error('range already highlighted');
      }
      else {
        this._userTrendLines = [...this._userTrendLines, { startPortion: startPortion, endPortion: endPortion, startIndex: startIndex, endIndex: endIndex, seriesKey: seriesKey }];
      }
    }
  }

  removeModelTrendLines(sequences: SequenceInfo[], seriesKey: string) {
    const series = this.model!.series.filter(s => s[0].seriesKey == seriesKey)[0]
    const length = series.length - 1
    for (let seq of sequences) {
      const index = this._modelTrendLines.findIndex(tl =>
        tl.startPortion === seq.start / length && tl.endPortion === (seq.end - 1) / length);
      if (index === -1) {
        //throw new Error('range not highlighted');
      }
      else {
        this._modelTrendLines = this._modelTrendLines.toSpliced(index, 1);
      }
    }
  }

  clearUserLineBreaks() {
    this._userLineBreaks = [];
    this.model!.annotations.filter(a => a.type == 'linebreak-annotation').forEach(a => this.model?.removeAnnotation(a.id))
    this.postNotice('clearLineBreaks', null);
  }

  clearUserTrendLines() {
    this._userTrendLines = [];
  }

  /**
   * Remove one popup, and redraw. Most callers remove their own hover popup
   * or tooltip on pointer leave, hence the default owner.
   */
  // `owner: PopupOwner = 'hover'`: a parameter with a default value, used
  // when the caller leaves it out
  removePopup(id: string, owner: PopupOwner = 'hover') {
    this.popupStore.remove(owner, id);
    this.requestUpdate();
  }

  /** Remove one crosshair, and redraw. */
  removeCrosshair(id: string, owner: PopupOwner = 'hover') {
    this.crosshairStore.remove(owner, id);
    this.requestUpdate();
  }

  /**
   * Remove what the pointer was showing (hover popups, tooltips, the hover
   * crosshair), and redraw: for the pointer leaving the chart. Keyboard,
   * selection and annotation popups stay, as Sam described: hover popups
   * clear when the pointer leaves, keyboard focus popups don't.
   */
  /** The input in use now: the pointer or the keyboard. */
  get activeInput(): ActiveInput {
    return this._activeInput;
  }

  /**
   * Record which input the user just used: the pointer moving over the
   * chart, or a key press (or the pointer leaving the chart, after which
   * the keyboard is what's left). Under 'all', switching to the keyboard
   * also removes what the pointer was showing, since the last input wins;
   * switching to the pointer needs nothing here, because PopupLayer then
   * leaves out the keyboard's popups (focusPopupsShown()).
   */
  setActiveInput(input: ActiveInput) {
    // Only on a change: this runs on every pointer move and key press,
    // and setting a @property() to its own value would still redraw
    if (input === this._activeInput) {
      return;
    }
    this._activeInput = input;
    if (input === 'keyboard' && this.config.popup.activation === 'all') {
      this.clearHoverPopups();
    }
  }

  clearHoverPopups() {
    this.popupStore.clear('hover');
    this.crosshairStore.clear('hover');
    this.requestUpdate();
  }

  /**
   * Remove every popup and crosshair, of every owner. For a fresh start
   * (loading a chart, the Tour Guide starting or ending, a popup setting
   * changing). The groups rebuilt on render come back on the next render
   * if what they show (the visit, selection, annotations) is still there.
   * So do persistent popups: this clears the ones built, not the
   * descriptions they're built from (clearPersistentPopups() does that).
   */
  clearPopups() {
    // Every group of both stores, as the four arrays were all emptied before
    this.popupStore.clear();
    this.crosshairStore.clear();
  }

  clearCrosshairs() {
    this._crosshairedDatapoints = new Set();
  }

  // Persistent popups. When and how users or authors make them (API, keys,
  // ParaActions) isn't decided yet; these are what those will call.

  /**
   * An object that's new whenever a persistent popup is added or removed,
   * and the same otherwise: for PopupLayer's rebuild() keys, which compare
   * by identity. (It's the Map itself, which is replaced on every change.)
   */
  get persistentPopupsVersion(): object {
    return this._persistentPopups;
  }

  /** Every persistent popup, shown or not, in the order they were added. */
  get persistentPopups(): PersistentPopup[] {
    return [...this._persistentPopups.values()];
  }

  /**
   * The persistent popups that show now: those whose conditions hold,
   * whether popups are on or not (persistent_popups.ts says why). One that
   * doesn't show isn't removed; it shows again when its conditions hold
   * again.
   */
  get shownPersistentPopups(): PersistentPopup[] {
    const context = popupContext(this.config);
    return this.persistentPopups.filter(popup => conditionsHold(popup.when, context));
  }

  /**
   * Whether a persistent popup with this content shows now. Building a
   * hover, focus, selection, or annotation popup with the same content on
   * the same point is skipped when it does (DatapointView.addDatapointPopup()).
   */
  isShownPersistent(source: PopupSource): boolean {
    return this.shownPersistentPopups.some(popup => sameContent(popup, source));
  }

  /**
   * Add a persistent popup, and redraw. One with the same id is replaced;
   * so is one with the same content (target and text), since two would be
   * the same popup drawn twice in one place.
   */
  addPersistentPopup(popup: PersistentPopup) {
    // A copy, so the caller changing its object later can't change ours.
    // (`...` copies the fields; `when` is copied too, a level down.)
    const added: PersistentPopup = { ...popup, when: popup.when && { ...popup.when } };
    const popups = new Map(this._persistentPopups);
    for (const [id, existing] of popups) {
      if (id === added.id || sameContent(existing, added)) {
        popups.delete(id);
      }
    }
    popups.set(added.id, added);
    this._persistentPopups = popups;
    this.requestUpdate();
  }

  /** Remove a persistent popup by id, and redraw. Nothing, if it isn't there. */
  removePersistentPopup(id: string) {
    if (this._persistentPopups.has(id)) {
      const popups = new Map(this._persistentPopups);
      popups.delete(id);
      this._persistentPopups = popups;
      this.requestUpdate();
    }
  }

  /**
   * Make the persistent popups whose ids start with `prefix` exactly
   * `popups`, for code that works out its persistent popups from other
   * state on every render (selected annotations: PopupLayer). Each id in
   * `popups` must start with `prefix`.
   *
   * Changes nothing when they're already the same, so the rebuild keys
   * stay the same and nothing is built again. Doesn't redraw: it's called
   * while drawing, and the same drawing then builds what changed.
   */
  syncPersistentPopups(prefix: string, popups: readonly PersistentPopup[]) {
    const current = this.persistentPopups.filter(popup => popup.id.startsWith(prefix));
    if (current.length === popups.length
      && current.every((popup, i) => samePersistentPopup(popup, popups[i]))) {
      return;
    }
    // Everyone else's, then these; each of these replaces one of the
    // others with the same content, as addPersistentPopup() does
    const others = this.persistentPopups.filter(popup =>
      !popup.id.startsWith(prefix) && !popups.some(added => sameContent(popup, added)));
    this._persistentPopups = new Map([...others, ...popups].map(popup =>
      [popup.id, { ...popup, when: popup.when && { ...popup.when } }]));
  }

  /** Remove every persistent popup, and redraw. */
  clearPersistentPopups() {
    this._persistentPopups = new Map();
    this.requestUpdate();
  }

  /**
   * Make a popup that's showing persistent: it stays up, while `when`
   * holds, after its owner would have removed it. Returns the persistent
   * popup's id, for removing it later, or null when there's no such popup
   * or it can't be made persistent (only datapoint and sequence popups
   * can: they're the ones that say what they show, in `source`).
   *
   * The popup leaves its owner's group, since the persistent one replaces
   * it; the owner won't build it again while the persistent one shows.
   */
  persist(owner: PopupOwner, id: string, when?: PopupConditions): string | null {
    const popup = this.popupStore.get(owner).find(p => p.id === id);
    if (!popup?.source) {
      return null;
    }
    const persistentId = `persistent-${this._nextPersistentId++}`;
    this.addPersistentPopup({ ...popup.source, id: persistentId, when });
    this.popupStore.remove(owner, id);
    return persistentId;
  }

  async shortDescription(): Promise<HighlightedSummary> {
    return this.chartInfo.summarizer.getRequestedSummaries(['$.datasets[0]._short']);
  }

}
