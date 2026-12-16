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
  hasInlineData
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
import { Colors } from '../common/colors';
import { type ContrastWarning } from '../common/contrast';
import { joinStrArray, preciseAdd, preciseMultiply, trendTranslation } from '../common/utils';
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
import { ArrowShape } from '../view/shape/arrow';

export type DataState = 'initial' | 'pending' | 'complete' | 'error';

export type AnnounceTarget = 'all' | 'sr' | 'sv' | 'voice' | 'explorationbar';

// This mostly exists so that each new announcement will be considered
// distinct, even if the text is the same
export interface Announcement {
  text: string;
  html: string;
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
  currentSeries: string;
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
  'chart.fontScale',
  'color.colorPalette',
  'grid.isDrawVertLines',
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

  get type() {
    return this._type;
  }

  get manifest() {
    return this._manifest;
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

  protected _createSettings(inputSettings: SettingsInput) {
    // const hydratedSettings = SettingsManager.hydrateInput(inputSettings);
    // SettingsManager.suppleteSettings(hydratedSettings, defaults);
    // this.settings = hydratedSettings as Settings;
    // Clear instance-scoped overrides for any instance IDs owned by this ParaState
    SettingsManager.clearInstanceOverrides();
    this.idList = {};
    SettingsManager.clearMergedCache();
    const hydratedConfig = SettingsManager.hydrateInput(inputSettings) as Partial<Config>;
    SettingsManager.suppleteSettings(hydratedConfig, defaultConfig);
    for (const [path, value] of Object.entries(inputSettings)) {
      SettingsManager.set(path, value, hydratedConfig as ConfigGroup, true);
    }
    this.config = hydratedConfig as Config;
    // SettingsManager.suppleteSettings(this.settings, this.config as unknown as Settings);
    this._configResetCallbacks.forEach(cb => cb());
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

    if (resetSettings) {
      this._createSettings(this._inputSettings);
    }

    if (chartTypeDefaults[this._type]) {
      Object.entries(chartTypeDefaults[this._type]!).forEach(([path, value]) => {
        this.updateConfig(draft => {
          SettingsManager.set(path, value, draft);
        }, true);
      });
    }

    const extSettings = manifest.extensions?.paracharts?.settings;
    if (extSettings) {
      this.updateConfig(draft => {
        SettingsManager.applySettings(extSettings as ConfigGroup, draft);
      }, true);
      if (this.config.color.colorMap) {
        this._colors.setColorMap(...this.config.color.colorMap.split(',').map(c => c.trim()));
      }
    }

    if (inputSettings) {
      this.updateConfig(draft => {
        SettingsManager.applySettings(inputSettings, draft);
      }, true);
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
      const facets = structuredClone(dataset.facets);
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
        label: `Count of ${manifest.jim.datasets[0].facets["x"].label}`,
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
        label: `Count of ${manifest.jim.datasets[0].facets["y"].label}`,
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
      label: `Datapoint count`,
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

  isSeriesDimmed(seriesKey: string): boolean {
    return this._dimmedSeries.includes(seriesKey);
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
    msg: string | string[] | HighlightedSummary,
    clearAriaLive = false,
    startFrom = 0,
    target: AnnounceTarget = 'all'
  ): void {
    /*
    This sends an announcement to the Status Bar.
    If the `msg` argument is an array, it joins the strings together with a
    line-break, for clarity of reading.
    */

    let announcement = '';
    let html = '';
    const linebreak = '\r\n';  // TODO: add option-based flags to enable or disable?
    let highlights: Highlight[] = [];

    if (typeof msg === 'string') {
      announcement = msg;
      html = msg;
    } else if (Array.isArray(msg)) {
      announcement = joinStrArray(msg, linebreak);
      html = announcement;
    } else {
      announcement = msg.text;
      html = msg.html;
      highlights = msg.highlights ?? [];
    }

    if (this.config.ui.isAnnouncementEnabled) {
      this.announcement = { text: announcement, html, highlights, clear: clearAriaLive, startFrom, target };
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

  visit(datapoints: Datapoint[]) {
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

  isVisited(seriesKey: string, index: number) {
    return this._datapointSetHas(seriesKey, index, this._visitedDatapoints);
  }

  isVisitedSeries(seriesKey: string) {
    return this._visitedDatapoints.values().some(value => value.startsWith(seriesKey + DATAPOINT_ID_SEP));
  }

  wasVisited(seriesKey: string, index: number) {
    return this._datapointSetHas(seriesKey, index, this._prevVisitedDatapoints);
  }

  wasVisitedSeries(seriesKey: string) {
    return this._prevVisitedDatapoints.values().some(value => value.startsWith(seriesKey + DATAPOINT_ID_SEP));
  }

  everVisited(seriesKey: string, index: number): boolean {
    return this._datapointSetHas(seriesKey, index, this._everVisitedDatapoints);
  }

  everVisitedSeries(seriesKey: string): boolean {
    return this._everVisitedDatapoints.values().some(value => value.startsWith(seriesKey + DATAPOINT_ID_SEP));
  }

  clearVisited() {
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
    const highlightText = this.chartInfo ? this.chartInfo.summarizer.getDatapointSummary(this.model!.series.filter(s =>
      s.key == seriesKey)[0].datapoints[index], 'statusBar') : '';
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
    let text = '';
    text = text.concat(`${trendTranslation[seriesAnalysis.sequences[index].slopeInfo.classes[0]]} trend`)
    const changeVal = parseFloat((points[seriesAnalysis.sequences[index].end - 1].facetValueAsNumber("y")!
      - points[seriesAnalysis.sequences[index].start].facetValueAsNumber("y")!).toFixed(4));
    text = text.concat(`\n${changeVal > 0 ? '+' : ''}${changeVal}`);
    text = text.concat(`\n${labels[seriesAnalysis.sequences[index].start]}-${labels[seriesAnalysis.sequences[index].end - 1]}`);
    text = text.concat(`\n${seriesAnalysis.sequences[index].end - seriesAnalysis.sequences[index].start} records`);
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
    const text = `Intersection between ${targetSeries1.label} and ${targetSeries2.label}`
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
    return this._selectedDatapoints.values().some(value => value.startsWith(seriesKey + DATAPOINT_ID_SEP));
  }

  wasSelected(seriesKey: string, index: number) {
    return this._datapointSetHas(seriesKey, index, this._prevSelectedDatapoints);
  }

  wasSelectedSeries(seriesKey: string) {
    return this._prevSelectedDatapoints.values().some(value => value.startsWith(seriesKey + DATAPOINT_ID_SEP));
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
          seriesKey = datapointIdToCursor(this.visitedDatapoints.keys()!.toArray()[0]).seriesKey;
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

        let message = `Detected trend: ${seriesAnalysis?.sequences.length} datapoint sequences from`;
        for (let seq of relevantSequences!) {
          const start = formatBox(this.model!.allPoints[seq.start].facetBox("x")!, this.getFormatType('horizTick'));
          const end = formatBox(this.model!.allPoints[seq.end - 1].facetBox("x")!, this.getFormatType('horizTick'));
          message += ` ${start} to ${end} (${trendTranslation[seq.slopeInfo.classes[0]]}),`;
        }
        message = message.slice(0, -1) + ".";
        this.model?.removeAnnotation("trend-analysis-annotation")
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

  async removeMDRAnnotations(visitedDatapoints?: Set<string>) {
    let seriesAnalysis: SeriesAnalysis | null = null;
    let seriesKey: string | null = null;
    if (!visitedDatapoints) {
      visitedDatapoints = this.visitedDatapoints;
    }
    if (this.type !== 'line') {
      // No MDR annotations need to be removed
    } else if (visitedDatapoints.size > 0) {
      seriesKey = datapointIdToCursor(visitedDatapoints.keys()!.toArray()[0]).seriesKey;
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
    this.model?.removeAnnotation("trend-analysis-annotation")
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
        text: `${series.label}, ${series.rawData[index].x}: Added line break`,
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
