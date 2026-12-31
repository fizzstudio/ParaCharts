import type { Fact } from '../common/fact';
import { PointChartInfo } from './point_chart';
import { type ChartType, type clusterObject, Datapoint, PlaneModel } from '@fizz/chartsignal-internal';
import { type ParaState } from '../state/parastate';
import { DatapointNavNodeType, NavMap, type NavNode, NavNodeOptionsType, ScatterPointNavNodeOptions } from '../view/layers/data/navigation';
import { DataSymbols } from '../view/symbol';
import { LegendItemsWithPosition } from '../view/legend';
import { SettingsManager } from '../state';
import { LegendConfig } from '../config/config_types';
import { type ChartColorUse } from '../common/contrast';
import { populateNavMap } from '../navigation/nav_map_builder';


export class ScatterChartInfo extends PointChartInfo {

  _clustering?: clusterObject[] | null;
  protected _currentCluster = -1;

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
  }

  protected _init(): void {
    // perform clustering before the nav tree is created
    if (this._paraState.type == 'scatter') {
      const cluster = async () => {
        this._paraState.clusterAnalyses = await this._generateClustering();
        (this._paraState.chartInfo as ScatterChartInfo)._clustering = this._paraState.clusterAnalyses;
      };
      cluster()
    }
    super._init();
  }

  protected _addSettingControls(): void {
    super._addSettingControls();
    this._paraState.settingControls.insert('type.scatter.isShowTrendLine');
    this._paraState.settingControls.insert('type.scatter.isShowOutliers');
    const variables = Object.entries(this._paraState.originalManifest!.jim.datasets[0].facets).map(f => f[1].label);
    this._paraState.settingControls.insert('type.scatter.xFacet', {
      options: variables
    });
    this._paraState.settingControls.insert('type.scatter.yFacet', {
      options: variables
    });
  }

  get clustering() {
    return this._clustering;
  }

  get currentCluster(): number {
    return this._currentCluster;
  }

  protected get _datapointNavNodeType(): DatapointNavNodeType {
    return 'scatterpoint';
  }

  protected _datapointNavNodeOptions(datapoint: Datapoint): NavNodeOptionsType<DatapointNavNodeType> {
    const opts = super._datapointNavNodeOptions(datapoint) as ScatterPointNavNodeOptions;
    return opts;
  }

  async storeDidChange(key: string, value: any) {
    await super.storeDidChange(key, value);
    if (key === 'clusterAnalyses') {
      // this._createNavNodes();
      // this._populateNavMap();
      //this._paraView.documentView?.chartLayers.dataLayer.init();
    }
  }
  async _generateClustering(): Promise<clusterObject[] | null> {
    return await this.model.getClusteringAnalysis();
  }

  get navDatapointType(): DatapointNavNodeType {
    return 'scatterpoint';
  }

  get model() {
    return super.model as PlaneModel;
  }

  seriesInNavOrder() {
    // point chart sorts by height onscreen
    return this._paraState.model!.series;
  }

  protected _populateNavMap(): void {
    if (!this._clustering) return;
    super._populateNavMap();
  }

  async navRunDidEnd(cursor: NavNode, quiet = false): Promise<void> {
    if (!this._clustering) return;
    if (cursor.isNodeType('cluster')) {
      this._currentCluster = cursor.options.clustering.id;
    } else if (cursor.isNodeType('scatterpoint')) {
      this._currentCluster = cursor.options.cluster;
    } else if (cursor.isNodeType('top')) {
      this._currentCluster = -1;
    }
    // the nav run timeout may end AFTER the latest render
    this._paraView.requestUpdate();
    super.navRunDidEnd(cursor, quiet)
  }

  legend(): LegendItemsWithPosition[] {
    const model = this._paraState.model!;
    const config = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, `legend-${0}`) ?? this._paraState.config.legend;
    const types = new DataSymbols().types;
    if (model.multi || !this.clustering) {
      const seriesKeys = [...model.seriesKeys];
      if (config.itemOrder === 'alphabetical') {
        seriesKeys.sort();
      }
      const items = seriesKeys.map((key, i) => ({
        label: model.atKey(key)!.getLabel(),
        seriesKey: key,
        colorIndex: this._paraState.seriesProperties!.properties(key).colorIndex,
        symbol: types[i],
        symbolOptions: { lighten: true }
      }));
      const legendItems = [];
      const position = config.position;
      if (this._shouldDrawLegend()) {
        legendItems.push({ position: position, items: items });
      }
      return legendItems;
    }
    else {
      const items = this.clustering.map((c, i) => ({
        label: `cluster ${i + 1} (${c.regionDesc})`,
        seriesKey: model.seriesKeys[0],
        colorIndex: i,
        symbol: types[i],
        symbolOptions: { lighten: true },
        clusterIndex: i
      }))
      const legendItems = [];
      const position = config.position;
      if (this._shouldDrawLegend()) {
        legendItems.push({ position: position, items: items });
      }
      return legendItems;
    }
  }

  // Once clustering is available, scatter points are colored by cluster, not series
  // (see ScatterPointView._createSymbol)
  colorsInUse(): ChartColorUse[] {
    // clusterAnalyses is set just before _clustering, and its store notice is
    // what triggers the re-check, so fall back to it
    const clustering = this._clustering ?? this._paraState.clusterAnalyses;
    if (!clustering) {
      return super.colorsInUse();
    }
    return clustering.map((c, i) => this._paletteColorUse(i, `cluster ${i + 1}`));
  }

  get arePointsInOrder(): boolean {
    return false;
  }

  get measureName(): string {
    return this.model!.getFacet('y')!.label;
  }

  // Where it is, on both axes
  nameOf(point: Datapoint): string {
    return ['x', 'y'].map(key => point.facetBox(key)!.raw).join(', ');
  }

  // "7.7 hours, 22.2 centimeters"
  shortText(point: Datapoint, isShort = false): string {
    return ['x', 'y'].map(key => this._facetText(point, key, isShort, this._paraState.globalState.l10n)).join(', ');
  }

  protected _describePoint(point: Datapoint): Fact[] {
    return this._describeNamedValues(point, ['x', 'y']);
  }
}
