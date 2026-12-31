/* ParaCharts: Base Chart Info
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

import { Logger, getLogger } from '@fizz/logger';
import { ChartType, Facet, Datapoint, clusterObject, Highlight, formatBox, ExtendedSummarizer, HighlightedSummary, type Series, type ThresholdAnnotation, countNoun, type Manifest, strToId } from '@fizz/chartsignal-internal';
import { ConfigSetting, DeepReadonly, LegendConfig, PlaneDirection } from '../config/config_types';
import { ConfigGroup, Direction, HorizDirection } from '../config/config_types';
import { ParaView } from '../paraview/paraview';
import { LegendItemsWithPosition, type LegendItem } from '../view/legend';
import type { StatusLegendItem, StatusSwatchKind } from '../view/status_legend';
import { AxisOrientation } from '../view/axis';
import { NavMap, type NavNode, NavNodeType, DatapointNavNodeType, ChordNavNodeOptions } from '../view/layers/data/navigation';
import { type ParaState, type SparkBrailleInfo, type SeriesPropertyManager, datapointIdToCursor, makeDatapointId, SettingsManager } from '../state';
import { type Fact, factText, factWith } from '../common/fact';
import type { Place } from '../common/json_path';
import { facetText, inSeries, isSamePoint, isUnitInName, type Measure, measureOf, operationsFor, type QueryChart, type QueryOperation, type QueryTarget } from '../query';
import { type ChartColorUse } from '../common/contrast';
import { markStatus, pointStatus, withoutStatus, withValues, uncertainStatuses } from '../common/point_status';
import { Sonifier } from '../audio/sonifier';
import { ThresholdNames, type NamedThreshold } from '../audio/threshold_names';


import { executeParaActions, parseActions } from '../paraactions/paraactions';
import { populateNavMap } from '../navigation/nav_map_builder';
import { Localization } from '../l10n/l10n';
import { type ControlsLanguage, type DescriptionLanguage, LANGUAGE_SETTINGS } from '../l10n/languages';
import { summarizerFor, valueText } from './status_sentences';
import { thresholdsAt } from './threshold_sentences';

export const ORIENTATION_SENTENCES = [
  '$.datasets[0].axes.dependent',
  '$.datasets[0].axes.independent',
  '$.datasets[0].recordCount'
]

export const PASTRY_ORIENTATION_SENTENCES = [
  '$.datasets[0].recordCount',
]

// TODO: Add axes sentences back into scatter plot orientation sentences after scatter plot
//   axes summaries are added: https://github.com/fizzstudio/ParaSummary/issues/93
export const SCATTER_ORIENTATION_SENTENCES = [
  '$.datasets[0].recordCount',
]

/**
 * @public
 */

export type RiffOrder = 'normal' | 'sorted' | 'reversed';

/**
 * Abstract base class for business logic pertaining to any type of chart.
 * @public
 */
export abstract class BaseChartInfo {
  protected log: Logger = getLogger("BaseChartInfo");
  protected _navMap: NavMap | null = null;
  protected _summarizer!: ExtendedSummarizer;
  // The language _summarizer was built for, so noticePosted() can tell
  // whether a language setting change needs a new one
  protected _descriptionLanguage: DescriptionLanguage = 'en';
  protected _chordPrevSeriesKey = '';
  protected _sonifier!: Sonifier;
  protected _thresholdNames?: ThresholdNames;
  /** The last single point the reader moved to, to tell whether the next one is across a threshold */
  protected _lastPoint?: Datapoint;
  protected _soniInterval: ReturnType<typeof setTimeout> | null = null;
  protected _soniRiffInterval: ReturnType<typeof setTimeout> | null = null;
  protected _paraView!: ParaView;
  protected _conciseSummary!: HighlightedSummary;

  constructor(protected _type: ChartType, protected _paraState: ParaState) {
    this._init();
    this._addSettingControls();
  }

  get paraState(): ParaState {
    return this._paraState;
  }

  setParaView(paraView: ParaView) {
    this._paraView = paraView;
    this._sonifier = new Sonifier(this, this._paraState, this._paraView, this.model!);
    this._thresholdNames = new ThresholdNames(
      lengths => this._sonifier.playBeeps(lengths),
      () => this._paraView.ariaLiveRegion?.voicing.isSpeaking ?? false);
  }

  protected _addSettingControls() {
    this._paraState.settingControls.insert('chart.width');
    this._paraState.settingControls.insert('chart.height');
    this._paraState.settingControls.insert('chart.isShowPopups');
    this._paraState.settingControls.insert('controlPanel.isShowAllAnnotations');
  }

  protected _init() {
    this._createNavMap();
    // this._populateNavMap();
    // We initially get created after the data has loaded, so the
    // postNotice hook won't run
    this._createSummarizer();
  }

  // Our own words that are part of a description, or joined to one, so in the
  // descriptions' language, not the controls'
  protected get _descriptionWords(): Localization {
    return new Localization(() => this._descriptionLanguage as ControlsLanguage);
  }

  // LANGUAGE OPTIONS: descriptions in the language in effect (was always
  // 'en'); rebuilt when the language settings change (noticePosted)
  protected _createSummarizer(): void {
    this._descriptionLanguage = this._paraState.languages.descriptions;
    this._summarizer = summarizerFor(this.model!, this._descriptionWords, this._descriptionLanguage, () => this._describedThresholds);
  }

  // Called in ParaState.setManifest() immediately after chartInfo creation
  async setup() {
    // The summarizer can be replaced while this waits (a quick language
    // change); a result from a replaced one is stale, so it's dropped and
    // the newer call's result stands, whichever finishes first
    const summarizer = this._summarizer;
    const summary = await summarizer.getConciseSummaryHighlighted();
    if (summarizer === this._summarizer) this._conciseSummary = summary;
  }

  /**
   * Make the chart's descriptions again, and update its caption: after the
   * description language changes, a language's phrases do (the
   * localization tool, demo-site/tools/localization/), or the reader moves a
   * threshold
   */
  async refreshDescriptions(): Promise<void> {
    this._createSummarizer();
    // setup() makes the concise summary the caption shows, so the caption is
    // set after it
    await this.setup();
    await this._paraState.setCaption();
    // The subtitle in the chart is the same summary, laid out with the rest
    if (this._paraState.config.chart.subtitle.isDrawSubtitle) this._paraView?.createDocumentView();
  }

  get type(): ChartType {
    return this._type;
  }

  get summarizer(): ExtendedSummarizer {
    return this._summarizer;
  }

  /**
   * A point in words, for popups and announcements: its label and value. If
   * it's estimated or projected, that's said first, since the rest can be long.
   */
  datapointText(datapoint: Datapoint): string {
    return this.datapointFacts(datapoint).map(factText).join(' ');
  }

  /** The same, as facts: the point, then ChartSignal's remarks on it, if any, such as "Highest value." */
  datapointFacts(datapoint: Datapoint): Fact[] {
    const status = pointStatus(datapoint);
    // ChartSignal's sentences start with the values, rounded and without
    // their units, so it's given a stand-in for them, which is taken off
    const remarks = this._summarizer.getDatapointSummary(withValues(datapoint, 'X'), 'raw').replace(/^X\.?\s*/, '');
    const point = factWith(isShort => {
      const values = `${this._valuesText(withoutStatus(datapoint), isShort)}.`;
      return status === 'observed' ? values : this._descriptionWords.message(`messages.status.${status}.point`, { point: values });
    });
    return remarks ? [point, remarks] : [point];
  }

  /** All of a point's values, in order: "2023, $224.8 million", or only as they are in the data, "2023, 224.8" (description.isValueRaw) */
  protected _valuesText(point: Datapoint, isShort: boolean): string {
    const isRaw = this._paraState.config.description?.isValueRaw;
    return [...point.entries()].map(([key, box]) => !box.isNumber() ? formatBox(box, 'value', this._descriptionLanguage)
      : isRaw ? box.raw : this._facetText(point, key, isShort, this._descriptionWords)).join(', ');
  }

  /** A point's value as the data table shows it, which also says if it's estimated or projected */
  cellText(datapoint: Datapoint, value: string): string {
    return markStatus(value, datapoint, this._paraState.globalState.l10n);
  }

  get conciseSummary(): HighlightedSummary {
    return this._conciseSummary;
  }

  // Overridden by LineChartInfo for combo charts
  get model() {
    return this._paraState.model;
  }

  get managedSettingKeys() {
    return [`type.${this.configType}`];
  }

  get configType(): ChartType {
    const aliases: Partial<Record<ChartType, ChartType>> = {
      candlestick: 'bar',
      graph: 'line',
      lollipop: 'bar',
      stepline: 'line',
    };
    return aliases[this._type] ?? this._type;
  }

  get config(): DeepReadonly<ConfigGroup> {
    return SettingsManager.getGroupLink(this.managedSettingKeys[0], this._paraState.config);
  }

  get navMap() {
    return this._navMap;
  }

  /** Overridden by ScatterChartInfo */
  get navDatapointType(): DatapointNavNodeType {
    return 'datapoint';
  }

  get horizFacet(): Facet | null {
    return null;
  }

  get vertFacet(): Facet | null {
    return null;
  }

  get secondaryHorizFacet(): Facet | null {
    return null;
  }

  get secondaryVertFacet(): Facet | null {
    return null;
  }

  getFacetForOrientation(orientation: AxisOrientation): Facet | null {
    return orientation === 'horiz' ? this.horizFacet : this.vertFacet;
  }

  getSecondaryFacetForOrientation(orientation: AxisOrientation): Facet | null {
    return orientation === 'horiz' ? this.secondaryHorizFacet : this.secondaryVertFacet;
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting) {
  }

  async storeDidChange(key: string, value: any) {
  }

  noticePosted(key: string, value: any, count: number) {
    if (this._paraState.config.ui.isTourGuideEnabled) {
      if (key === 'landmarkStart') {
        const highlight: Highlight = value;
        if (highlight.action) {
          const parsed = parseActions(highlight.action);
          if (!parsed) throw new Error(`error parsing action '${highlight.action}'`);
          executeParaActions(parsed, this._paraView.paraChart.api, 'ParaCharts');
        } else {
          this._paraState.clearAllHighlights();
        }
      } else if (key === 'landmarkEnd') {
        // So that on the initial transition from auto-narration to manual
        // span navigation, we don't remove any highlights added in manual mode
        if (!this._paraView.paraChart.captionBox.highlightManualOverride) {
          this._paraState.clearAllHighlights();
          this._paraState.clearPopups();
          this._paraState.clearSelected();
          this._navMap!.top.goTo('top', {}, true);
        }
      }
    }
    // LANGUAGE OPTIONS: a new description language means a new summarizer,
    // then a new caption
    // Setting changes arrive here as notices keyed by their path (see
    // ParaChart.settingDidChange). Most language settings (the controls or
    // voice language, a part's checkbox) leave the description language as
    // it was, so the summarizer is rebuilt only when that language changes.
    if (LANGUAGE_SETTINGS.includes(key)
        && this._paraState.languages.descriptions !== this._descriptionLanguage) {
      // Not awaited: noticePosted() is synchronous. Quick changes can
      // overlap; setup() keeps only the newest summary.
      void this.refreshDescriptions();
    }
    if (key === 'setData') {
      this._createSummarizer();
    } else if (key === 'navFail') {
      this._sonifier.playNotification('bumper');
      if (count > 1) {
        this._paraState.announce(this._paraState.globalState.l10n.localize('messages.no_further'));
      }
    } else if (key === 'manifestSet') {
      this._populateNavMap();
      this._paraState.sparkBrailleInfo = this._sparkBrailleInfo();
    }
  }

  protected _createNavMap() {
    this._navMap = new NavMap(this._paraState, this);
    this._createChartLandingNode();
  }

  protected _populateNavMap(): void {
    populateNavMap(this._navMap!, this);
  }

  get clustering(): clusterObject[] | null | undefined {
    return [];
  }

  protected _createChartLandingNode() {
    const topLayer = this._navMap!.layer('top', 0)!;
    // Chart landing (visits no points)
    topLayer.newNode('top', {});
  }

  protected _shouldDrawLegend(): boolean {
    const config = SettingsManager.getGroupLinkForInstance<LegendConfig>(
      'legend', this._paraState.config, `legend-${0}`) ?? this._paraState.config.legend;
    const should = config.isDrawLegend
      && (config.isAlwaysDrawLegend || this._paraState.model!.multi);
    return should;
  }

  /**
   * Whether this chart draws its legend, by its own chart type's rule (line
   * charts override _shouldDrawLegend). Used by the Chart tab's Show legend
   * checkbox.
   */
  isLegendDrawn(): boolean {
    return this._shouldDrawLegend() || this.statusLegend().length > 0;
  }

  /**
   * What the legend shows for a status: a bar, or a piece of a line. Undefined
   * for charts that draw estimated and projected values like any others.
   */
  protected get _statusSwatch(): StatusSwatchKind | undefined {
    return undefined;
  }

  /** The palette's color for the whole chart, or undefined if it has several */
  protected get _onlyColor(): number | undefined {
    const [series, ...others] = this.model!.series;
    return others.length ? undefined : this._paraState.seriesProperties!.properties(series.key).colorIndex;
  }

  /** Whether the chart has estimated or projected values, and draws them differently */
  get hasStatuses(): boolean {
    return !!this._statusSwatch && uncertainStatuses(this.model!.series).length > 0;
  }

  /** The legend's estimated and projected values (view/status_legend.ts), if they're to be shown */
  statusLegend(): StatusLegendItem[] {
    const kind = this._statusSwatch;
    const { isDrawLegend, isDrawStatusLegend } = this._paraState.config.legend;
    if (!kind || !isDrawLegend || !isDrawStatusLegend) return [];
    return uncertainStatuses(this.model!.series).map(status => ({
      status,
      kind,
      label: this._descriptionWords.message(`messages.status.${status}.label`),
      colorIndex: this._onlyColor,
    }));
  }

  /**
   * Whether this chart can draw direct labels (the series names at the ends
   * of the lines): only line charts with more than one series do.
   */
  canDrawDirectLabels(): boolean {
    return this._paraState.type === 'line' && !!this._paraState.model?.multi;
  }

  /**
   * Whether this chart draws direct labels: chart.hasDirectLabels, where the
   * chart can draw them. Used by the chart (DocumentView) and the Legend
   * dialog's checkbox, so they agree.
   */
  isDirectLabelsDrawn(): boolean {
    return this._paraState.config.chart.hasDirectLabels && this.canDrawDirectLabels();
  }

  legend(): LegendItemsWithPosition[] {
    return [];
  }

  /**
   * The data colors this chart actually draws, for contrast checking.
   * Defaults to one palette color per series, including any combo series.
   * Chart types that color by something else (slices, clusters, semantic
   * colors) override this.
   * @internal
   */
  colorsInUse(): ChartColorUse[] {
    const uses: ChartColorUse[] = [];
    const addSeries = (series: readonly Series[], props: SeriesPropertyManager) => {
      for (const s of series) {
        uses.push(this._paletteColorUse(props.properties(s.key).colorIndex, s.getLabel()));
      }
    };
    addSeries(this._paraState.model?.series ?? [], this._paraState.seriesProperties);
    if (this._paraState.comboModel) {
      addSeries(this._paraState.comboModel.series, this._paraState.comboSeriesProperties);
    }
    return uses;
  }

  // Why a minimum or maximum y-value can't be used, for the message the Control
  // Panel shows. As strings, since a message rounds a number ("1.2 thousand").
  protected _yRangeError(name: 'min_too_high' | 'max_too_low', value: unknown, limit: unknown): string {
    return this._paraState.globalState.l10n.message(`cpanel.tabs.chart.${name}`,
      { value: String(value), limit: String(limit) });
  }

  // What a color is used for, when it isn't a series, for the contrast warnings
  // in Color Preference Options. In the language when the colors are checked,
  // not when the warnings are shown.
  protected _colorUseText(name: 'heat_map_cells' | 'increases' | 'decreases' | 'start_and_total'): string {
    return this._paraState.globalState.l10n.localize(`cpanel.tabs.colors.color_dialog.${name}`);
  }

  protected _paletteColorUse(index: number, label: string): ChartColorUse {
    const colors = this._paraState.colors;
    const color = colors.colorValueAt(index);
    return {
      color,
      label,
      paletteIndex: index,
      colorName: colors.palette.colors.find(c => c.value === color)?.name,
    };
  }

  /**
   * Whether the title was to go in the chart's center, and doesn't fit there
   * (pies and donuts only). Set by DocumentView each time it lays out the chart.
   */
  isCenterTitleTooBig = false;

  shouldDrawTitle(): boolean {
    return this._paraState.config.chart.title.isDrawTitle && !!this._paraState.title;
  }

  popuplegend(): LegendItem[] {
    //const seriesKeys = [...this._paraState.model!.seriesKeys];
    const seriesInNavOrder = this.seriesInNavOrder().map(s => s.key)
    return seriesInNavOrder.map((key, i) => (
      {
        label: '',
        seriesKey: key,
        colorIndex: this._paraState.seriesProperties!.properties(key).colorIndex,
        symbol: this._paraState.seriesProperties!.properties(key).symbol,
      }));
  }

  navToDatapoint(seriesKey: string, index: number) {
    this._navMap!.goTo(this.navDatapointType, { seriesKey, index });
  }

  async move(dir: Direction) {
    const cursor = this.navMap!.cursor;
    const next = cursor!.peekNode(dir, 1);
    this._paraState.postNotice('move', {
      dir,
      from: cursor,
      to: next,
    });
    const from = cursor;
    if (await cursor!.move(dir)) {
      this._onNavOk(dir, from!, this._navMap!.cursor!);
    } else {
      this._onNavFail(dir, from!);
    }
  }

  protected _onNavOk(dir: Direction, from: NavNode, to: NavNode) {
    this._paraState.postNotice('navOk', { dir, from, to });
  }

  protected _onNavFail(dir: Direction, from: NavNode) {
    this._paraState.postNotice('navFail', { dir, from });
  }

  async jump(dir: HorizDirection) {
    this._paraState.postNotice('jump', { dir, options: this._navMap!.cursor!.options });
    const from = this._navMap!.cursor;
    if (await this._navMap!.cursor!.jump(dir)) {
      this._paraState.postNotice('navOkay', { from, to: this._navMap!.cursor });
    } else {
      this._paraState.postNotice('navFail', null);
    }
  }

  pointerClick(datasetIndex: number, seriesKey: string, datapointIndex: number, isShift: boolean) {
    // Set quiet = true so that the visit announcement doesn't overwrite
    // the selection announcement
    this._navMap!.goTo(this.navDatapointType, {
      seriesKey,
      index: datapointIndex
    }, true);
    this.selectCurrent(isShift);
  }

  /**
   * Navigate to the series minimum/maximum datapoint
   * @param isMin - If true, go the the minimum. Otherwise, go to the maximum
   */
  goSeriesMinMax(isMin: boolean) {
    const node = this._navMap!.cursor!;
    if (node.isNodeType('top') || node.isNodeType('chord')) {
      this.goChartMinMax(isMin);
    } else if (node.isNodeType(this.navDatapointType)
      || node.isNodeType('series')
      || node.isNodeType('sequence')
      || node.isNodeType('cluster')) {
      let datapoint: Datapoint | null = null;

      const seriesKey = node.options.seriesKey;

      if (node.isNodeType(this.navDatapointType)) {
        datapoint = this.model!.atKeyAndIndex(node.options.seriesKey, node.options.index);
      }
      const depKey = this.model!.dependentFacetKeys[0]!; // TODO: Assumes exactly 1 dep facet
      const stats = this.model!.atKey(seriesKey)!.getFacetStats(depKey)!;
      let seriesMatchArray = isMin
        ? stats.min.datapoints
        : stats.max.datapoints;
      if (datapoint && seriesMatchArray.length > 1) {
        // TODO: If there is more than one datapoint that has the same series minimum value,
        //       find the next one to nav to:
        //       Find the current x label, if it matches one in `seriesMins`,
        //       remove all entries up to and including that point,
        //       and use the next item on the list.
        //       But also cycle around if it's the last item in the list
        const currentRecordIndex = seriesMatchArray.findIndex(dp => dp === datapoint);
        if (currentRecordIndex !== -1 && currentRecordIndex !== seriesMatchArray.length + 1) {
          seriesMatchArray = seriesMatchArray.toSpliced(0, currentRecordIndex);
        }
      }
      this._navMap!.goTo(this.navDatapointType, {
        seriesKey: seriesMatchArray[0].seriesKey,
        index: seriesMatchArray[0].datapointIndex
      });
      this._paraState.postNotice('goSeriesMinMax', { isMin, options: this._navMap!.cursor!.options });
    }
  }

  /**
   * Navigate to (one of) the chart minimum/maximum datapoint(s)
   * @param isMin - If true, go the the minimum. Otherwise, go to the maximum
   */
  goChartMinMax(isMin: boolean) {
    const stats = this.model!.getFacetStats('y')!;
    const matchTarget = isMin ? stats.min.value : stats.max.value;
    const matchDatapoint = this.model!.allPoints.find(dp =>
      dp.facetValueAsNumber('y') === matchTarget)!;
    this._navMap!.goTo(this.navDatapointType, {
      seriesKey: matchDatapoint?.seriesKey,
      index: matchDatapoint?.datapointIndex
    });
    this._paraState.postNotice('goChartMinMax', { isMin, options: this._navMap!.cursor!.options });
  }

  switchToOtherData() {

  }

  protected _composeChordAnnouncement(): string {
    const index = (this._navMap!.cursor!.options as ChordNavNodeOptions).index;
    const x = this.model!.series[0].datapoints[index].facetBox('x')!.raw;
    return this._paraState.globalState.l10n.message('messages.visit.record', { label: x });
  }

  protected seriesAndVal = (datapointId: string) => {
    const { seriesKey, index } = datapointIdToCursor(datapointId);
    const series = this._paraState.model!.atKey(seriesKey)!;
    const dp = series[index];
    return `${series.label} (${formatBox(dp.facetBox('x')!, 'raw')}, ${formatBox(dp.facetBox('y')!, 'raw')})`;
  };

  public composePointSelectionAnnouncement(isExtend: boolean) {
    // This method assumes only a single point was visited when the select
    // command was issued (i.e., we know nothing about chord mode here)


    const newTotalSelected = this._paraState.selectedDatapoints.size;
    const oldTotalSelected = this._paraState.prevSelectedDatapoints.size;
    const selected = this._paraState.selectedDatapoints;
    const prevSelected = this._paraState.prevSelectedDatapoints;
    const justSelected = new Set(Array.from(selected).filter(id => !prevSelected.has(id)));
    const justDeselected = new Set(Array.from(prevSelected).filter(id => !selected.has(id)));

    // Each announcement is one or two whole sentences from the language files:
    // what changed, then how many are selected now. The code used to add an
    // "s" for the plural; countMessage() picks the form by the language's rules.
    // Counts are given as text, so that they stay plain digits: a number would
    // be shortened ("1.2 thousand").
    const l10n = this._paraState.globalState.l10n;
    const change = (name: 'point' | 'deselected_point', ids: Set<string>) =>
      l10n.message(`messages.select.${name}`, { point: this.seriesAndVal(ids.values().next().value!) });
    const total = (count: number) => count === 0
      ? l10n.message('messages.select.none')
      : l10n.countMessage('messages.select.total', count, { count: String(count) });

    if (oldTotalSelected === 0) {
      // None were selected; selected 1
      return change('point', justSelected);
    } else if (oldTotalSelected === 1 && !newTotalSelected) {
      // 1 was selected; it has been deselected
      return `${change('deselected_point', justDeselected)} ${total(0)}`;
    } else if (!isExtend && justSelected.size && oldTotalSelected) {
      // Selected 1 new, deselected others
      return `${change('point', justSelected)} ${total(1)}`;
    } else if (!isExtend && newTotalSelected && oldTotalSelected) {
      // Kept 1 selected, deselected others
      return `${change('deselected_point', justDeselected)} ${total(1)}`;
    } else if (isExtend && justDeselected.size) {
      // Deselected 1
      return `${change('deselected_point', justDeselected)} ${total(newTotalSelected)}`;
    } else if (isExtend && justSelected.size) {
      // Selected 1
      return `${change('point', justSelected)} ${total(newTotalSelected)}`;
    } else {
      return 'ERROR';
    }
  }

  protected _composeSeriesSelectionAnnouncement() {
    // This method assumes only a single series was visited when the select
    // command was issued (i.e., we know nothing about chord mode here)
    const newTotalSelected = this._paraState.selectedDatapoints.size;
    const oldTotalSelected = this._paraState.prevSelectedDatapoints.size;
    const justSelected: string[] = [];
    for (const id of this._paraState.selectedDatapoints) {
      const cursor = datapointIdToCursor(id);
      if (!this._paraState.wasSelected(cursor.seriesKey, cursor.index)) {
        justSelected.push(id);
      }
    }

    const l10n = this._paraState.globalState.l10n;
    // Counts as text: see composePointSelectionAnnouncement()
    const newTotSelText = l10n.countMessage(
      'messages.select.total', newTotalSelected, { count: String(newTotalSelected) });
    const justSelText = l10n.countMessage(
      'messages.select.points', justSelected.length, { count: String(justSelected.length) });

    if (oldTotalSelected === 0) {
      return justSelText;
    } else {
      return `${justSelText} ${newTotSelText}`;
    }
  }

  selectCurrent(isExtend = false) {
    if (isExtend) {
      this._paraState.extendSelection();
    } else {
      this._paraState.select();
    }
    const announcement =
      this._navMap!.cursor!.isNodeType('datapoint') ? this.composePointSelectionAnnouncement(isExtend) :
        this._navMap!.cursor!.isNodeType('series') ? this._composeSeriesSelectionAnnouncement() :
          '';
    if (announcement) {
      this._paraState.announce(announcement);
    }
    this._paraState.postNotice('select', { isExtend, options: this._navMap!.cursor!.options });
  }

  clearDatapointSelection(quiet = false) {
    this._paraState.clearSelected();
    if (!quiet) {
      this._paraState.announce(this._paraState.globalState.l10n.localize('messages.no_selection'));
    }
    this._paraState.postNotice('clearSelection', null);
  }

  // WHAT THE READER CAN ASK ABOUT WHERE THEY ARE (lib/query/operations.ts). A
  // chart type overrides only what differs in it.

  /** The chart that the reader is in, which in a combo chart can be its other one */
  get queriedChart(): BaseChartInfo {
    return this;
  }

  /** Answer a question about where the reader is. Unless told which, compare it if there's something to compare, or else describe it. */
  queryData(operation?: QueryOperation['id']): void {
    const chart = this.queriedChart;
    const target = chart.queryTarget;
    const operations = operationsFor(target, chart);
    const find = (wanted?: QueryOperation['id']) => operations.find(({ id }) => id === wanted);
    chart.answerQuery(find(operation) ?? find('compare') ?? operations[0], target);
  }

  answerQuery(operation: QueryOperation, target: QueryTarget): void {
    this._paraState.announce(operation.answer(target, this, this._paraState.globalState.l10n));
    this.noticeQuery(operation, target);
  }

  /** Tell the page, and the chart's plugins, what was asked */
  noticeQuery(operation: QueryOperation, target: QueryTarget): void {
    this._paraState.postNotice('query', { operation: operation.id, kind: target.kind,
      datapoints: [...target.points, ...target.selected].map(({ seriesKey, datapointIndex }) => makeDatapointId(seriesKey, datapointIndex)) });
  }

  get queryTarget(): QueryTarget {
    const cursor = this._navMap!.cursor!;
    const points = cursor.isNodeType('top') ? [] : cursor.datapoints;
    // What's asked about a series, or the whole chart, is about all of it, and
    // only that, as its heading says
    const isAtPoint = cursor.isNodeType('datapoint') || cursor.isNodeType('scatterpoint');
    const selected = !isAtPoint ? [] : [...this._paraState.selectedDatapoints].map(id => {
      const { seriesKey, index } = datapointIdToCursor(id);
      return this.model!.atKeyAndIndex(seriesKey, index);
    }).filter(point => point !== null);
    // If the reader is on the only one that's selected, there's nothing to
    // compare it with, so it's as if none were
    const isOnlyItself = selected.length === 1 && points.length === 1 && isSamePoint(selected[0], points[0]);
    return { kind: cursor.type, points, selected: isOnlyItself ? [] : selected };
  }

  get measureKey(): string | null {
    return this.model!.dependentFacetKeys[0];
  }

  get arePointsInOrder(): boolean {
    return true;
  }

  get hasExtremes(): boolean {
    return true;
  }

  get hasAverage(): boolean {
    return true;
  }

  // Only from dates. Numbers in minutes, or in years, can be how long something
  // is, not when, and months that are only words can't be put in order.
  timeOf(point: Datapoint): number | null {
    const key = this.model!.independentFacetKeys[0];
    if (!this.arePointsInOrder || this.model!.getFacet(key)?.datatype !== 'date') return null;
    const time = point.facetValueNumericized(key);
    return typeof time === 'number' && Number.isFinite(time) ? time : null;
  }

  get measure(): Measure {
    return this._measureOf(this.measureKey!);
  }

  get measureName(): string | null {
    return null;
  }

  protected _measureOf(facetKey: string): Measure {
    return measureOf(this.model!.getFacet(facetKey), (unit, count) => this._summarizer.templum.join([countNoun(count, 1, unit)]));
  }

  /** A facet's value, with its unit, unless the facet's name has that already */
  protected _namedValue(point: Datapoint, facetKey: string, isShort: boolean): string {
    const { l10n } = this._paraState.globalState;
    const name = this.model!.getFacet(facetKey)!.label;
    return l10n.message('messages.explore.named_value', { name,
      value: this._facetText(point, facetKey, isShort, l10n, isUnitInName(name, this._measureOf(facetKey))) });
  }

  /** A facet's value, with its unit, unless that's been said */
  protected _facetText(point: Datapoint, facetKey: string, isShort: boolean, words: Localization, isUnitSaid = false): string {
    const facet = this.model!.getFacet(facetKey);
    // A place on an axis, such as the year 1950, not an amount: not "1,950 years"
    if (facet?.variableType === 'independent' && (facet.measure === 'interval' || /^years?$/i.test(facet.units ?? ''))) {
      return point.facetBox(facetKey)?.raw ?? '';
    }
    const measure = this._measureOf(facetKey);
    return facetText(point, facetKey, isUnitSaid ? { ...measure, unit: undefined } : measure, words, isShort);
  }

  get sourceManifest(): unknown {
    return this._paraState.manifestWithRecords;
  }

  placeOf(point: Datapoint): Place | undefined {
    const dataset = this._paraState.currentDataset;
    const jim = (this.sourceManifest as Manifest | null)?.jim;
    const series = jim?.datasets[dataset]?.series ?? [];
    // The model's keys are made from the manifest's: "industry" from "Industry"
    const index = series.findIndex(({ key }) => strToId(key) === point.seriesKey);
    const record = series[index]?.records?.[point.datapointIndex];
    // Only if it's the same record, since some charts work out points of their
    // own, and new data can arrive: better no source than the wrong one
    const isSame = record && Object.entries(record).every(([key, value]) => {
      const box = point.facetBox(key);
      return !box || String(value) === box.raw;
    });
    return isSame ? ['jim', 'datasets', dataset, 'series', index, 'records', point.datapointIndex] : undefined;
  }

  nameOf(point: Datapoint): string {
    const box = point.facetBox(this.model!.independentFacetKeys[0]);
    return box ? formatBox(box, 'raw') : `${point.datapointIndex + 1}`;
  }

  valueText(point: Datapoint, isShort = false): string {
    return this.measureKey === null ? '' : facetText(point, this.measureKey, this.measure, this._paraState.globalState.l10n, isShort);
  }

  shortText(point: Datapoint, isShort = false): string {
    const [label, value] = [this.nameOf(point), this.valueText(point, isShort)];
    return value ? this._paraState.globalState.l10n.message('messages.explore.point', { label, value }) : label;
  }

  describeTarget({ kind, points }: QueryTarget): Fact[] {
    const { l10n } = this._paraState.globalState;
    switch (kind) {
      case 'top':
        return [l10n.message('messages.explore.chart', { title: this._paraState.title })];
      case 'series':
        return [...this._seriesName(points[0]), l10n.countMessage('messages.explore.points', points.length)];
      case 'datapoint':
      case 'scatterpoint':
        return [...this._withStatus(points[0], this._describePoint(points[0])), l10n.message('messages.explore.position', {
          index: `${points[0].datapointIndex + 1}`, count: `${this.model!.atKey(points[0].seriesKey)!.length}` })];
      // Every series at one place
      case 'chord':
      case 'stack':
      case 'candlestick':
        return points.map(point => factWith(isShort => markStatus(inSeries(point, this, this.shortText(point, isShort), l10n), point, l10n)));
      case 'sequence':
        return [...this._seriesName(points[0]),
          factWith(isShort => l10n.message('messages.explore.sequence', {
            first: markStatus(this.shortText(points[0], isShort), points[0], l10n),
            last: markStatus(this.shortText(points.at(-1)!, isShort), points.at(-1)!, l10n) })),
          l10n.countMessage('messages.explore.points', points.length)];
      default:
        return [l10n.countMessage('messages.explore.points', points.length)];
    }
  }

  /** What's said about a point, starting with whether its value is estimated or projected, as when a reader moves to it */
  protected _withStatus(point: Datapoint, [first, ...others]: Fact[]): Fact[] {
    const status = pointStatus(point);
    if (status === 'observed') return [first, ...others];
    const write = (text: string) => this._paraState.globalState.l10n.message(`messages.status.${status}.point`, { point: text });
    return [factWith(isShort => write(isShort && typeof first !== 'string' ? first.short : factText(first))), ...others];
  }

  /** The name of a datapoint's series, if there's more than one */
  protected _seriesName({ seriesKey }: Datapoint): string[] {
    return this.model!.series.length > 1 ? [this.model!.atKey(seriesKey)!.getLabel()] : [];
  }

  protected _describePoint(point: Datapoint): Fact[] {
    return [factWith(isShort => inSeries(point, this, this.shortText(point, isShort), this._paraState.globalState.l10n))];
  }

  /**
   * For charts whose points have several numbers, which mean little without
   * their names: "Life ladder: 2.4", "Generosity: 0.42"
   */
  protected _describeNamedValues(point: Datapoint, facetKeys: readonly string[]): Fact[] {
    return [...this._seriesName(point),
      ...facetKeys.map(key => factWith(isShort => this._namedValue(point, key, isShort)))];
  }

  navFirst() {
    const type = this._navMap!.cursor!.type;
    if ([this.navDatapointType, 'chord', 'series'].includes(type)) {
      const dir: Partial<Record<NavNodeType, PlaneDirection>> = {
        datapoint: 'left',
        chord: 'left',
        series: 'up'
      };
      this._navMap!.cursor!.allNodes(dir[type]!, type).at(-1)?.go();
      this._paraState.postNotice('goFirst', { options: this._navMap!.cursor!.options });
    }
  }

  navLast() {
    const type = this._navMap!.cursor!.type;
    if ([this.navDatapointType, 'chord', 'series'].includes(type)) {
      const dir: Partial<Record<NavNodeType, PlaneDirection>> = {
        datapoint: 'right',
        chord: 'right',
        series: 'down'
      };
      this._navMap!.cursor!.allNodes(dir[type]!, type).at(-1)?.go();
      this._paraState.postNotice('goLast', { options: this._navMap!.cursor!.options });
    }
  }

  navToChordLanding() {
    //   // Add to this list when adding chord support for additional chart types
    //   if (['line', 'bar', 'column', 'candlestick'].includes(this._paraState.type) && this.model!.series.length > 1) {
    //     if (this._navMap!.cursor!.isNodeType('top')) {
    //       this._navMap!.cursor.layer.goTo('chord', 0);
    //       this._chordPrevSeriesKey = this._paraState.model!.seriesKeys[0];
    //       this._paraState.postNotice('enterChordMode', { options: this._navMap!.cursor.options });
    //     } else if (this._navMap!.cursor!.isNodeType(this.navDatapointType)) {
    //       const seriesKey = this._navMap!.cursor.options.seriesKey;
    //       this._navMap!.cursor.layer.goTo('chord', this._navMap!.cursor.options.index);
    //       this._chordPrevSeriesKey = seriesKey;
    //       this._paraState.postNotice('enterChordMode', { options: this._navMap!.cursor.options });
    //     } else if (this._navMap!.cursor!.isNodeType('chord')) {
    //       this._navMap!.cursor.layer.goTo(
    //         this.navDatapointType, {
    //         // Candlestick charts default to chord mode, so _chordPrevSeriesKey
    //         // isn't initially set
    //         seriesKey: this._chordPrevSeriesKey || this._paraState.model!.seriesKeys[0],
    //         index: this._navMap!.cursor.options.index
    //       });
    //       this._paraState.postNotice('exitChordMode', { options: this._navMap!.cursor.options });
    //     }
    //   }
    //   else {
    //     this.log.info('Chord mode not supported for this chart type');
    //   }
  }

  async navRunDidStart(cursor: NavNode) {
    if (cursor.isNodeType('series') || cursor.isNodeType(this.navDatapointType)) {
      this._paraState.frontSeries = cursor.options.seriesKey;
    }
  }

  didNavToNode(cursor: NavNode) {
  }

  /**
   * Whether each value is drawn at its own place on the axis, so that it's
   * above or below a horizontal threshold where the reader sees it. Overridden
   * by PlaneChartInfo.
   */
  get areValuesOnAxis(): boolean {
    return false;
  }

  /** The thresholds that descriptions and announcements compare the values with. Overridden by PlaneChartInfo. */
  protected get _describedThresholds(): readonly ThresholdAnnotation[] {
    return [];
  }

  /** The thresholds that play their names at a point, coming from another. Overridden by PlaneChartInfo. */
  protected _namesAt(_to: Datapoint, _from?: Datapoint, _isEntering = false): NamedThreshold[] {
    return [];
  }

  /** Stop playing a threshold's name: on any key press */
  stopNames() {
    this._thresholdNames?.stop();
  }

  async navRunDidEnd(cursor: NavNode, quiet = false) {
    this.stopNames();
    //const seriesKey = cursor.options.seriesKey ?? '';
    if (cursor.isNodeType('top')) {
      if (!quiet) {
        let orientationSentences
        if (['pie', 'donut', 'gauge'].includes(this._paraState.type)) {
          orientationSentences = await this._summarizer.getRequestedSummaries(PASTRY_ORIENTATION_SENTENCES);
        } else if (this._paraState.type === 'scatter') {
          orientationSentences = await this._summarizer.getRequestedSummaries(SCATTER_ORIENTATION_SENTENCES);
        } else {
          orientationSentences = await this._summarizer.getRequestedSummaries(ORIENTATION_SENTENCES);
        }
        const chartSummary = await this._summarizer.getChartSummaryHighlighted();
        this._paraState.announce({
          text: chartSummary.text + ' ' + orientationSentences.text,
          html: chartSummary.html + ' ' + orientationSentences.html,
          highlights: [...(chartSummary.highlights ?? []), ...(orientationSentences.highlights ?? [])]
        });
      }
      this._paraState.sparkBrailleInfo = this._sparkBrailleInfo();
    } else if (cursor.isNodeType('series')) {
      await this._playCurrentRiff();
      if (!quiet) {
        this._paraState.announce(
          await this._summarizer.getSeriesSummary(cursor.options.seriesKey));
      }
      this._paraState.sparkBrailleInfo = this._sparkBrailleInfo();
    } else if (cursor.isNodeType(this.navDatapointType)) {
      // NOTE: this needs to be done before the datapoint is visited, to check whether the series has
      //   ever been visited before this point
      const seriesPreviouslyVisited = this._paraState.everVisitedSeries(cursor.options.seriesKey);
      const datapoint = this.model!.atKeyAndIndex(cursor.options.seriesKey, cursor.options.index)!;
      // At every point, not only where the side changes: the reader may have
      // jumped here, to the highest value, say
      const announcements: Fact[] = [...this.datapointFacts(datapoint), ...thresholdsAt(datapoint, this._describedThresholds, this.model!,
        this._descriptionWords, value => valueText(value, this.model!, this._summarizer))];
      const annotations = datapoint.annotations;
      if (annotations.length > 0) {
        const annotationsText = annotations.filter((a) => 'text' in a).map((a) => a.text).join(', ');
        // "Annotation" or "Annotations", by how many there are
        announcements.push(this._paraState.globalState.l10n.countMessage(
          'messages.visit.annotations', annotations.length, { text: annotationsText }));
      }
      const isSeriesChange = !this._paraState.wasVisitedSeries(cursor.options.seriesKey);
      if (isSeriesChange) {
        // Which series, if there's more than one
        if (this.model!.multi) {
          const label = this.model!.atKey(cursor.options.seriesKey)!.getLabel();
          const [first] = announcements;
          announcements[0] = typeof first === 'string' ? `${label}: ${first}` : { text: `${label}: ${first.text}`, short: `${label}: ${first.short}` };
        }
        if (!seriesPreviouslyVisited) {
          const seriesSummary = await this._summarizer.getSeriesSummary(cursor.options.seriesKey);
          announcements.push(seriesSummary.text);
        }
      }
      if (!quiet) {
        this._paraState.announce(announcements);
      }
      const from = this._lastPoint;
      this._lastPoint = datapoint;
      if (this._paraState.config.sonification.isSonificationEnabled) { // && !isNewComponentFocus) {
        const note = this.playDatapoints([datapoint]);
        if (!quiet) {
          // Not waited for: it can take seconds
          void this._thresholdNames?.reached(this._namesAt(datapoint, from), note);
        }
        await note;
      }
      this._paraState.sparkBrailleInfo = this._sparkBrailleInfo();

      // this._paraState.highlight(`datapoint-${cursor.options.seriesKey}-${cursor.options.index}`);

    } else if (cursor.isNodeType('chord')) {
      if (this._paraState.config.sonification.isSonificationEnabled) { // && !isNewComponentFocus) {
        if (this._paraState.config.sonification.isArpeggiateChords) {
          await this._playCurrentRiff(this._chordRiffOrder(), true);
        } else {
          const datapoints = cursor.datapoints.map(dp =>
            this.model!.atKeyAndIndex(dp.seriesKey, dp.datapointIndex)!);
          await this.playDatapoints(datapoints);
        }
      }
      if (!quiet) {
        this._paraState.announce(this._composeChordAnnouncement());
      }
      this._paraState.sparkBrailleInfo = this._sparkBrailleInfo();
    } else if (cursor.isNodeType('sequence')) {
      await this._playCurrentRiff();
      if (!quiet) {
        this._paraState.announce(
          await this._summarizer.getSequenceSummary({
            seriesKey: cursor.options.seriesKey,
            start: cursor.options.start,
            end: cursor.options.end
          })
        );
      }

      // this._paraState.highlight(
      //   `sequence-${cursor.options.seriesKey}-${cursor.options.start}-${cursor.options.end}`);

    } else if (cursor.isNodeType('cluster')) {
      this._paraState.announce(
        await this._summarizer.getClusterSummary(
          cursor.options.index
        ))
    } else if (cursor.isNodeType('collective')) {
      const numRecords = this.model!.series[0].datapoints.length;
      const numSeries = this.model!.series.length;
      const seriesNames = this.model!.series.map(series => series.label).join(', ');
      // Counts as text, so that they stay plain digits
      this._paraState.announce(this._paraState.globalState.l10n.message('messages.visit.all_series', {
        records: String(numRecords), count: String(numSeries), names: seriesNames,
      }));
    }
  }

  /** Can be overridden by subclasses. */
  seriesInNavOrder() {
    return this.model!.series;
  }

  didClickBackground() {
    this._paraState.clearSelected();
    this.navMap!.top.goTo('top', {});
  }

  /** Nav map layer from which to interpret selectors */
  get selectorLayer(): string {
    return 'root';
  }

  // datapointsForSelector(selector: string): readonly Datapoint[] {
  //   return this._navMap!.datapointsForSelector(this.selectorLayer, selector);
  // }

  get shouldDrawFocusRing() {
    return this._navMap!.cursor!.type !== 'top';
  }

  /** Play a riff for the current nav node */
  protected _playCurrentRiff(order?: RiffOrder, isChord = false): Promise<void> {
    if (this._paraState.config.sonification.isSonificationEnabled
      && this._paraState.config.sonification.isRiffEnabled) {
      return this.playRiff(this._navMap!.cursor!.datapoints, order, isChord);
    }
    return Promise.resolve();
  }

  abstract playRiff(datapoints: Datapoint[], order?: RiffOrder, isChord?: boolean): Promise<void>;

  protected _chordRiffOrder(): RiffOrder {
    return 'normal';
  }

  abstract playDatapoints(datapoints: Datapoint[]): Promise<void>;

  /**
   * Play all datapoints in the given direction.
   */
  abstract playDir(dir: HorizDirection): void;

  /**
   * Clear outstanding play intervals/timeouts
   */
  clearPlay() {
    clearInterval(this._soniInterval!);
    clearInterval(this._soniRiffInterval!);
    this.stopNames();
    // stop self-voicing of current passage
    //todo().controller.voice.shutUp();
  }

  /**
   * What SparkBraille shows at the cursor. Its `currentSeries` is the series
   * the data comes from, which isn't always the cursor's: the top level shows
   * the first series.
   */
  protected abstract _sparkBrailleInfo(): SparkBrailleInfo | null;
}
