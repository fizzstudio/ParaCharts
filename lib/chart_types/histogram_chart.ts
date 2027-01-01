import { type Datapoint, enumerate } from "@fizz/chartsignal-internal";
import { type ChartType } from './chart_type';
import { PlaneChartInfo } from './plane_chart';
import { SettingsManager, type ParaState } from '../state';
import { DeepReadonly, LegendConfig, type TypeHistogramConfig } from "../config/config_types";
import { LegendItemsWithPosition } from "../view/legend";
import { type NavNode } from '../view/layers';
import { populateNavMap } from '../navigation/nav_map_builder';

export class HistogramChartInfo extends PlaneChartInfo {
  protected _bins: number = 20;
  protected _grid: Array<Array<number>> = [[0]];
  protected _maxCount: number = 0;

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
    this._init();
  }

  get grid() {
    return this._grid;
  }

  get maxCount() {
    return this._maxCount;
  }

  get bins() {
    return this._bins;
  }

  get config() {
    return super.config as DeepReadonly<TypeHistogramConfig>;
  }

  _init() {
    this._bins = this._paraState.config.type.histogram.bins ?? 20;
    if (this.config.displayAxis == 'x') {
      this._grid = this._paraState.model!.series.map(s => s.datapoints.map(p => p.facetValueAsNumber('y') as number));
    }
    else {
      this._grid = this._paraState.model!.series.map(s => s.datapoints.map(p => p.facetValueAsNumber('x') as number));
    }
    this._xRangeInfo = this._numericXAxisRange("x");
    this._yRangeInfo = this._numericYAxisRange("y");
    const values = this._grid.flat();
    this._maxCount = Math.max(...values);
    this._paraState.clearVisited();
    this._paraState.clearSelected();
    super._init();
  }

  // The end of the whole bar, which has every series' count
  protected _axisValue(datapoint: Datapoint, _facetKey: string): number | null {
    return this._grid.reduce((total, counts) => total + counts[datapoint.datapointIndex], 0);
  }

  async setup() {
    //this._conciseSummary = 'test';
  }

  protected _addSettingControls(): void {
    this._paraState.settingControls.insert('chart.width');
    this._paraState.settingControls.insert('chart.height');
    this._paraState.settingControls.insert('chart.isShowPopups');
    // Only add these controls if the y-axis is numeric
    if (!this._paraState.model!.getFacet('y') || this._paraState.model!.getFacet('y')!.datatype !== 'number') return;
    // const range = this.chartLayers.getYAxisInterval();
    // XXX should be min/max label values as numbers, not min/max data values
    const min = this._yRangeInfo!.interval.start; // this._labelInfo.min!;
    const max = this._yRangeInfo!.interval.end; // this._labelInfo.max!;

    this._paraState.settingControls.insert(
      `type.${this.configType}.minYValue`,
      undefined,
      (value: any) => value === 'unset'
        ? this.yRangeInfo!.interval.start
        : value,
      value => {
        const min = this.config.maxYValue === 'unset'
          ? max
          : this.config.maxYValue
        // NB: If the new value is successfully validated, the inner chart
        // gets recreated, and `max` may change, due to re-quantization of
        // the tick values.
        return value as number >= min ?
          { err: this._yRangeError('min_too_high', value, min) } : {};
      });
    this._paraState.settingControls.insert(
      `type.${this.configType}.maxYValue`,
      undefined,
      (value: any) => value === 'unset'
        ? this.yRangeInfo!.interval.end
        : value,
      value => {
        const max = this.config.minYValue === 'unset'
          ? min
          : this.config.minYValue
        return value as number <= max ?
          { err: this._yRangeError('max_too_low', value, max) } : {};
      });
    this._paraState.settingControls.insert('type.histogram.bins');
    const variables = Object.entries(this._paraState.originalManifest!.jim.datasets[0].facets).map(f => f[1].label);
    this._paraState.settingControls.insert('type.histogram.groupingFacet', {
      options: variables
    });
    this._paraState.settingControls.insert('type.histogram.displayAxis');
    this._paraState.settingControls.insert('type.histogram.relativeAxes');
  }

  protected _populateNavMap() {
    populateNavMap(this._navMap!, this);
  }

  /*protected _populateNavMap() {
    const top = this._navMap!.root.get('top')!;
    const datapointLayer = this._navMap!.newLayer('datapoint');
    top.connectIn(datapointLayer);
    let prevDatapointNode: NavNode | null = null;
    const datapoints = this.model!.series[0].datapoints;
    datapoints.forEach((datapoint, i) => {
      const datapointNode = datapointLayer.newNode(
        'datapoint',
        {
          seriesKey: this.model!.series[0].key,
          index: i
        });
      if (prevDatapointNode) {
        datapointNode.connect('left', prevDatapointNode);
      }
      prevDatapointNode = datapointNode;
    });
  }*/
  legend(): LegendItemsWithPosition[] {
    const model = this._paraState.model!;
    const config = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, `legend-${0}`) ?? this._paraState.config.legend;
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

}
