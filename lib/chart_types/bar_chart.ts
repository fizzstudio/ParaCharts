/* ParaCharts: Bar Charts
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

import { strToId, enumerate, Box, Series, formatBox, formatXYDatapoint,
  formatXYDatapointX, type Datapoint, type Datatype, type Interval, type PlaneDatapoint } from '@fizz/chartsignal-internal';
import { type ChartType } from './chart_type';
import { PlaneChartInfo, computeAxisRange, AxisRangeInfo } from './plane_chart';
import { datapointIdToCursor, type ParaState, describeAdjacentDatapoints, describeSelections, getDatapointMinMax, SettingsManager } from '../state';
import { ConfigSetting, DeepReadonly, LegendConfig, TypeBarConfig } from '../config/config_types';
import { type Label } from '../view/label';
import { LegendItemsWithPosition } from '../view/legend';
import { preciseAdd } from '../common/utils';
import { type ChartColorUse } from '../common/contrast';
import { mergeInOrder } from '../common/merge_order';
import { formatPartOfTotal, formatShare, percentShares } from '../common/shares';
import { NavMap, type NavNode } from '../view/layers';
import { populateNavMap } from '../navigation/nav_map_builder';

type BarClusterMap = { [key: string]: BarCluster };

export interface BarStackItem {
  series: string;
  value: Box<'number'>;
  /** The datapoint's place in its series */
  index: number;
}

/**
 * Contains clustered bar stack data.
 */
export class BarCluster {
  stacks: { [key: string]: BarStack } = {};
  readonly id: string;
  readonly labelId: string;
  protected log: Logger = getLogger("BarCluster");
  /**
   * @param x - The x value its bars share
   * @param index - Its place on the axis. (Not its place in `clusteredData`:
   * an object puts keys such as "1960" in numeric order.)
   */
  constructor(
    public readonly chartInfo: BarChartInfo,
    public readonly key: string,
    public readonly x: Box<Datatype>,
    public readonly index: number
  ) {
    this.id = `barcluster-${strToId(this.key)}`;
    this.labelId = `tick-x-${this.id}`;
  }
}

/**
 * Contains data for bars contained in a stack.
 */
export class BarStack {
  bars: { [key: string]: BarStackItem } = {};

  readonly id: string;
  readonly labelId: string;

  protected _label: Label | null = null;

  constructor(public readonly cluster: BarCluster, public readonly key: string) {
    this.id = `barstack-${strToId(this.cluster.key)}-${strToId(this.key)}`;
    this.labelId = `tick-x-${this.id}`;
  }

  get index() {
    return Object.keys(this.cluster.stacks).indexOf(this.key);
  }

  /** All of its bars' values, added up */
  get total(): number {
    return Object.values(this.bars).reduce((total, bar) => preciseAdd(total, bar.value.value), 0);
  }

  /** How far its bars reach: the negative values added up, and the positive ones */
  get ends(): Interval {
    const sum = (values: number[]) => values.reduce((total, value) => preciseAdd(total, value), 0);
    const values = Object.values(this.bars).map(bar => bar.value.value);
    return { start: sum(values.filter(v => v < 0)), end: sum(values.filter(v => v >= 0)) };
  }

  /** A bar's share of the stack, from 0 to 100, or null if it has none */
  shareOf(seriesKey: string): number | null {
    const bars = Object.values(this.bars);
    return percentShares(bars.map(bar => bar.value.value))
      ?.[bars.findIndex(bar => bar.series === seriesKey)] ?? null;
  }

  get label() {
    return this._label;
  }

  set label(label: Label | null) {
    this._label = label;
  }
}

/**
 * Business logic for bar charts.
 * @public
 */
export class BarChartInfo extends PlaneChartInfo {
  protected _clusteredData!: BarClusterMap;
  protected _seriesInStackOrder!: string[];
  protected _isPercent!: boolean;
  protected _stacksPerCluster!: number;
  protected _prevHighlightNavcode = '';

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
  }

  get hasVerticalBars(): boolean {
    return ['column', 'lollipop'].includes(this._paraState.type);
  }

  // Each bar in its own color, not its series'
  protected get _isColorByDatapoint(): boolean {
    return this._paraState.config.type.bar.colorByDatapoint;
  }

  // How the series are stacked. As shares, they're stacked as usual, only
  // drawn to another scale. Overridden by LollipopChartInfo.
  protected get _stacking(): string {
    return this.config.stacking === 'percent' ? 'standard' : this.config.stacking;
  }

  /** Whether each stack is a whole (100%), and its bars are drawn as shares of it */
  get isPercent(): boolean {
    return this._isPercent;
  }

  // Negative values can't be parts of a whole, so a chart that has any gets
  // ordinary stacks, with an axis of amounts
  protected _canShowPercent(): boolean {
    if (this.config.stacking !== 'percent' || !['bar', 'column'].includes(this._paraState.type)) {
      return false;
    }
    const hasNegative = this._paraState.model!.series.some(series =>
      series.datapoints.some(dp => dp.facetValueAsNumber('y')! < 0));
    if (hasNegative) {
      this.log.warn("negative values can't be shares of 100%, so the bars are stacked by amount");
    }
    return !hasNegative;
  }

  /** How far a bar reaches on the value axis: its value, or its share */
  lengthOf(stack: BarStack, seriesKey: string): number {
    return this._isPercent ? stack.shareOf(seriesKey) ?? 0 : stack.bars[seriesKey].value.value;
  }

  protected _stackOf(datapoint: Datapoint): BarStack {
    return Object.values(this._clusteredData).flatMap(cluster => Object.values(cluster.stacks))
      .find(stack => stack.bars[datapoint.seriesKey]?.index === datapoint.datapointIndex)!;
  }

  datapointText(datapoint: Datapoint): string {
    const stack = this._isPercent ? this._stackOf(datapoint) : null;
    const share = stack?.shareOf(datapoint.seriesKey) ?? null;
    if (stack === null || share === null) {
      return super.datapointText(datapoint);
    }
    // Not ChartSignal's sentence with the share added: it can say "series
    // high", which goes by amount, of a small share
    const l10n = this._paraState.globalState.l10n;
    const [amount, total] = formatPartOfTotal(datapoint.facetValueAsNumber('y')!, stack.total, l10n.language);
    return l10n.message('messages.share.datapoint', {
      label: formatXYDatapointX(datapoint, 'statusBar'),
      percent: formatShare(share, l10n.language),
      amount,
      total,
    });
  }

  // The end of the whole stack, on the datapoint's side of the baseline, which
  // is what the axis measures
  protected _axisValue(datapoint: Datapoint, facetKey: string): number | null {
    if (facetKey !== 'y') return super._axisValue(datapoint, facetKey);
    const stack = this._stackOf(datapoint);
    if (this._isPercent && stack.total) return 100;
    return datapoint.facetValueAsNumber('y')! < 0 ? stack.ends.start : stack.ends.end;
  }

  valueLabel(datapoint: Datapoint): string {
    const share = this._isPercent ? this._stackOf(datapoint).shareOf(datapoint.seriesKey) : null;
    return share === null
      ? super.valueLabel(datapoint)
      : `${formatShare(share, this._paraState.globalState.l10n.language)}%`;
  }

  get isValueAxisPercent(): boolean {
    return this._isPercent;
  }

  get totalLabels(): string[] {
    return this._isPercent && this.config.isDrawTotalLabels
      ? Object.values(this._clusteredData).flatMap(cluster =>
        Object.values(cluster.stacks).map(stack => String(stack.total)))
      : [];
  }

  protected _init(): void {
    this._isPercent = this._canShowPercent();
    // XXX HACK _clusterData() needs to get called before _init()
    this._clusteredData = this._clusterData();
    super._init();
    const yValues = Object.values(this._clusteredData).flatMap(c =>
      Object.values(c.stacks).map(s =>
        Object.values(s.bars).map(item => item.value.value).reduce((a, b) => a + b, 0)
        //        + Object.values(s.bars).length*this.settings.stackInsideGap
      ));
    //const idxMax = yValues.indexOf(Math.max(...yValues));
    //const numBars = Object.values(Object.values(Object.values(this._clusteredData)[0].stacks)[0].bars).length;
    // XXX needs to be y units, not pixels
    // At this point, there is no view object to get that information from
    //yValues[idxMax] += numBars*this.settings.stackInsideGap;
    // this._axisInfo = new AxisInfo(this._paraState, {
    //   // xTiers: [this.paraview.paraState.model!.allFacetValues('x')!.map(x =>
    //   //   formatBox(x, 'barCluster', this.paraview.paraState))],
    //   xTiers: [Object.keys(this._clusteredData)],
    //   yValues: yValues,
    //   yMin: Math.min(0, Math.min(...yValues)),
    //   isXInterval: true,
    //   // manifest can override this
    //   isXVertical: this._paraState.type === 'bar'
    // });
    const numSeries = this._paraState.model!.numSeries;
    if (this._stacking === 'standard') {
      this._stacksPerCluster = 1;
    } else if (this._stacking === 'none') {
      const seriesPerStack = 1;
      this._stacksPerCluster = Math.ceil(numSeries / seriesPerStack);
    } else {
      this._stacksPerCluster = this._normalizeStackCountsInput().split(/\s/).length;
    }
  }

  noticePosted(key: string, value: any, count: number): void {
    super.noticePosted(key, value, count);
    if (key === 'navOkay') {
      if (this._navMap!.cursor!.isNodeType('stack')) {
        // One for each record, however many places its series have (the
        // navigation's stacks: buildStacks in nav_map_builder.ts)
        const numStacks = this._navMap!.cursor.layer.query('stack').length;
        // As text, so that they stay plain digits: message() shortens a number
        // ("1.2 thousand")
        this._paraState.announce(this._paraState.globalState.l10n.message('messages.visit.stack', {
          index: String(this._navMap!.cursor.index + 1), count: String(numStacks),
        }));
      }
    }
  }

  protected _normalizeStackCountsInput(): string {
    let counts = this._stacking.split(/\s/).map(tok => parseInt(tok));
    const sumCounts = counts.reduce((a, b) => a + b, 0);
    const numSeries = this._paraState.model!.series.length;
    if (sumCounts < numSeries) {
      // Add an extra count if necessary
      counts.push(numSeries - sumCounts);
    } else if (sumCounts > numSeries) {
      const newCounts: number[] = [];
      let total = 0;
      for (const c of counts) {
        if (c + total <= numSeries) {
          total += c;
          newCounts.push(c);
        } else if (total < numSeries) {
          newCounts.push(numSeries - total);
          total = numSeries;
        }
      }
      counts = newCounts;
    }
    return counts.map(c => c.toString()).join(' ');
  }

  protected get _isXVertical(): boolean {
    return this._paraState.type === 'bar';
  }

  protected _facetTickLabelValues(facetKey: string): string[] {
    if (facetKey === 'x') {
      return Object.values(this._clusteredData)
        .toSorted((a, b) => a.index - b.index)
        .map(cluster => formatBox(cluster.x, 'raw'));
    } else if (facetKey === 'y') {
      const yValues = Object.values(this._clusteredData).flatMap(c =>
        Object.values(c.stacks).map(s =>
          Object.values(s.bars).map(item => item.value.value).reduce((a, b) => a + b, 0)
        ));
      return [...yValues.map(ct => ct.toString())];
    } else {
      throw new Error("facet key must be 'x' or 'y'");
    }
  }

  protected _numericYAxisRange(facetKey: string): AxisRangeInfo {
    if (facetKey === 'x') {
      return super._numericYAxisRange(facetKey);
    } else if (facetKey === 'y') {
      if (this._isPercent) {
        this._yExtremes = { start: 0, end: 100 };
        return computeAxisRange(0, 100);
      }
      return this._amountRange();
    } else {
      throw new Error("facet key must be 'x' or 'y'");
    }
  }

  // The analysis is of the amounts, whatever the axis shows
  get analysisInterval(): Interval {
    return this._isPercent ? this._amountRange(false).interval : super.analysisInterval;
  }

  // Room for every bar: a stack can reach further than its total, if it has
  // both positive and negative values. Always with the baseline.
  protected _amountRange(isShown = true): AxisRangeInfo {
    const ends = Object.values(this._clusteredData).flatMap(cluster =>
      Object.values(cluster.stacks).map(stack => stack.ends));
    const minY = Math.min(...ends.map(({ start }) => start));
    const maxY = Math.max(...ends.map(({ end }) => end));
    if (isShown) {
      this._yExtremes = { start: minY, end: maxY };
    }
    return computeAxisRange(minY, maxY);
  }

  get isIntertick(): boolean {
    return true;
  }

  get config() {
    return super.config as DeepReadonly<TypeBarConfig>;
  }

  get clusteredData() {
    return this._clusteredData;
  }

  /** The series' keys, in the order that their bars are stacked */
  get seriesInStackOrder(): readonly string[] {
    return this._seriesInStackOrder;
  }

  get stacksPerCluster() {
    return this._stacksPerCluster;
  }

  // Groups the bars by their x values. A series can lack values that others
  // have, so the groups come from all of the series, and each value goes in the
  // one for its own x, never by its position in its series.
  protected _clusterData() {
    const clusterMap: BarClusterMap = {};
    const clusterKey = (x: Box<Datatype>) => formatBox(x, this._paraState.getFormatType('barCluster'));
    const xs = mergeInOrder(
      this._paraState.model!.series.map(series => series.datapoints.map(dp => dp.facetBox('x')!)),
      clusterKey, x => x.isString() ? null : x.asNumber());

    // if (this.paraview.paraState.settings.type.bar.clusterBy === 'facet') {
    //   for (const facet of this.paraview.paraState.model!.facets) {
    //     const cluster: Cluster = {};
    //     clusterMap[facet.key] = cluster;
    //     for (const series of this.paraview.paraState.model!.series) {
    //       const item: StackItem = {
    //         series: series.key,
    //         value: series.facet(facet.key)![0] as Box<'number'>
    //       };
    //       const stack: Stack = {[series.key]: item};
    //       cluster[series.key] = stack;
    //     }
    //   }
    //   return clusterMap;
    // }

    xs.forEach((x, i) => {
      clusterMap[clusterKey(x)] = new BarCluster(this, clusterKey(x), x, i);
    });
    const clusters = Object.values(clusterMap);

    const allSeries = [...this._paraState.model!.series];
    if (this.hasVerticalBars && this._stacking === 'none') {
      allSeries.reverse();
    }
    const groupSeries = (countsInput: string) => {
      const counts = countsInput.split(/\s/).map(tok => parseInt(tok));
      const groups: Series[][] = [];
      let total = 0;
      counts.forEach((count, i) => {
        if (!groups[i]) {
          groups.push([]);
        }
        for (let j = 0; j < count; j++) {
          groups[i].push(allSeries[total++]);
        }
      });
      return groups;
    };
    // const getSeriesGroup = (series: Series, groups: Series[][]) => {
    //   return groups.findIndex(group => group.includes(series));
    // };
    const grouped = ['standard', 'none'].includes(this._stacking)
      ? [[...allSeries]]
      : groupSeries(this._normalizeStackCountsInput());
    this._seriesInStackOrder = [];
    for (let group of grouped) {
      if (this.hasVerticalBars) {
        // Place the series into stacks in the reverse order to how they appear in the
        // model (i.e., first series will be topmost onscreen in 'standard' mode)
        group = group.toReversed();
      }
      for (const series of group) {
        this._seriesInStackOrder.push(series.key);
        let stackKey: string;
        if (this._stacking === 'standard') {
          stackKey = 'stack';
        } else if (this._stacking === 'none') {
          stackKey = series.key;
        } else {
          stackKey = group.map(series => series.key).join('+');
        }
        // In every group, even one that the series has no value for, so that
        // the stacks beside it keep their places
        for (const cluster of clusters) {
          cluster.stacks[stackKey] ??= new BarStack(cluster, stackKey);
        }
        for (const [dp, k] of enumerate(series.datapoints)) {
          const x = clusterKey(dp.facetBox('x')!);
          const { bars } = clusterMap[x].stacks[stackKey];
          if (bars[series.key]) {
            throw new Error(`series '${series.key}' has more than one value for '${x}'`);
          }
          bars[series.key] = {
            series: series.key,
            value: dp.facetBox('y') as Box<'number'>,
            index: k
          };
        }
      }
    }
    return clusterMap;
  }

  // chooseNavOutNode(nodes: readonly NavNode[]): NavNode {
  //   console.log('CHOOSE OUT FOR', this._navMap!.cursor!.type);
  //   if (this._navMap!.cursor!.isNodeType('sequence')) {
  //     return nodes[this._navMap!.cursor.options.start];
  //   } else {
  //     return nodes[0];
  //   }
  // }

  legend(): LegendItemsWithPosition[] {
    const model = this._paraState.model!;
    const config = SettingsManager.getGroupLinkForInstance<LegendConfig>(
      'legend', this._paraState.config, `legend-${0}`) ?? this._paraState.config.legend;
    const seriesKeys = enumerate([...model.seriesKeys]);
    if (config.itemOrder === 'alphabetical') {
      seriesKeys.sort((a, b) => a[0].localeCompare(b[0]));
    }
    else if (config.itemOrder === 'reverseAlphabetical') {
      seriesKeys.sort((a, b) => -1 * a[0].localeCompare(b[0]));
    }
    const items = seriesKeys.map(key => ({
      label: model.atKey(key[0])!.getLabel(),
      seriesKey: key[0],
      colorIndex: this._paraState.seriesProperties!.properties(key[0]).colorIndex,
    }));
    const legendItems = [];
    const position = config.position;
    if (this._shouldDrawLegend()) {
      legendItems.push({ position: position, items: items });
    }
    return legendItems;
  }

  // With colorByDatapoint, each bar takes the palette color of its datapoint index
  // (see PlaneDatapointView.colorIndex)
  colorsInUse(): ChartColorUse[] {
    if (!this._isColorByDatapoint) {
      return super.colorsInUse();
    }
    const model = this._paraState.model;
    const count = Math.max(0, ...(model?.series ?? []).map(s => s.datapoints.length));
    const uses: ChartColorUse[] = [];
    for (let i = 0; i < count; i++) {
      const dp = model!.series.find(s => s.datapoints[i])!.datapoints[i];
      uses.push(this._paletteColorUse(i, formatXYDatapointX(dp as PlaneDatapoint, 'raw')));
    }
    return uses;
  }

  // What the chart says when it's asked about where the reader is. The text is
  // in the language files (lib/assets/locales), under messages.explore and
  // messages.compare, so it can be translated. #1427 is about moving these
  // methods to ChartSignal's summarizer.
  // focused view: e.options!.focus
  // all visited datapoint views: e.options!.visited
  queryData(): void {
    const l10n = this._paraState.globalState.l10n;
    const msgArray: string[] = [];

    const queriedNode = this._navMap!.cursor!;

    if (queriedNode.isNodeType('top')) {
      msgArray.push(l10n.message('messages.explore.chart', { title: this._paraState.title }));
    } else if (queriedNode.isNodeType('series')) {
      /*
      if (e.options!.isChordMode) {
        // this.log.info('focusedDatapoint', focusedDatapoint)
        const visitedDatapoints = e.options!.visited as XYDatapointView[];
        // this.log.info('visitedDatapoints', visitedDatapoints)
        msgArray = this.describeChord(visitedDatapoints);
      } */
      const seriesKey = queriedNode.options.seriesKey;
      const series = this._paraState.model!.atKey(seriesKey)!;
      const datapointCount = series.length;
      const seriesLabel = series.getLabel();
      msgArray.push(l10n.countMessage('messages.explore.series', datapointCount, { series: seriesLabel }));
    } else if (queriedNode.isNodeType('datapoint')) {
      /*
      if (e.options!.isChordMode) {
        // focused view: e.options!.focus
        // all visited datapoint views: e.options!.visited
        // const focusedDatapoint = e.targetView;
        // this.log.info('focusedDatapoint', focusedDatapoint)
        const visitedDatapoints = e.options!.visited as XYDatapointView[];
        // this.log.info('visitedDatapoints', visitedDatapoints)
        msgArray = this.describeChord(visitedDatapoints);
      }
        */
      const selectedDatapoints = this._paraState.selectedDatapoints;
      const seriesKey = queriedNode.options.seriesKey;
      const index = queriedNode.options.index;
      const series = this.model!.atKey(seriesKey)!;
      const datapoint = series.datapoints[index];
      const seriesLabel = series.getLabel();
      const datapointView = this._paraView.documentView!.chartLayers.dataLayer.datapointView(seriesKey, index)!;

      msgArray.push(l10n.message('messages.explore.datapoint', {
        series: seriesLabel,
        point: this._isPercent ? this.datapointText(datapoint) : formatXYDatapoint(datapoint, 'raw'),
        index: queriedNode.options.index + 1,
        count: series.length,
      }));

      if (selectedDatapoints.size > 0) {
        // if there are selected datapoints, compare the current datapoint against each of those
        const selectedDatapointViews = Array.from(selectedDatapoints, (id) => {
          const cursor = datapointIdToCursor(id);
          return this._paraView.documentView!.chartLayers.dataLayer.datapointView(cursor.seriesKey, cursor.index)!;
        });
        const selectionMsgArray = describeSelections(
          l10n,
          datapointView,
          selectedDatapointViews
        );
        msgArray.push(...selectionMsgArray);
      } else {
        // If no selected datapoints, compare the current datapoint to previous and next datapoints in this series
        const datapointMsg = describeAdjacentDatapoints(l10n, this._paraState.model!, datapointView);
        msgArray.push(datapointMsg);
      }

      // also add the high or low indicators. They go by amount, so not on a
      // chart of shares, where the highest amount can be a small share.
      if (!this._isPercent) {
        msgArray.push(...getDatapointMinMax(
          l10n,
          this._paraState.model!,
          datapoint.facetValueAsNumber('y')!,
          seriesKey
        ));
      }
    }
    this._paraState.announce(msgArray);
  }

}
