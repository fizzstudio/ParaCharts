/* ParaCharts: Pastry Charts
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

import { ChartType, type PlaneDatapoint, Datapoint, formatBox, formatXYDatapointX } from '@fizz/chartsignal-internal';
import { BaseChartInfo, RiffOrder } from './base_chart';
import { type ParaState, datapointIdToCursor, queryMessages, describeSelections, getDatapointMinMax, SettingsManager } from '../state';
import { HorizDirection, LegendConfig } from '../config/config_types';
import { type NavNode } from '../view/layers/data/navigation'
import { LegendItemsWithPosition } from '../view/legend';
import { type ChartColorUse } from '../common/contrast';
import { populateNavMap } from '../navigation/nav_map_builder';


export type ArcType = 'circle' | 'semicircle';

export class PastryChartInfo extends BaseChartInfo {

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
  }

  protected _addSettingControls(): void {
    super._addSettingControls();
    // FIXME (@simonvarey): See https://github.com/fizzstudio/ParaCharts/issues/1216
    this._paraState.settingControls.insert(`type.${this._type}.orientationAngleOffset`);
    this._paraState.settingControls.insert(`type.${this._type}.insideLabels.contents`);
    this._paraState.settingControls.insert(`type.${this._type}.outsideLabels.contents`);
    this._paraState.settingControls.insert(`type.${this._type}.explode`);
    // The ring's thickness, 1 (a full pie) down to a thin donut. Defined in
    // the config with its slider, but never inserted until a unit test
    // (setting_controls_inserted.test.ts) caught it.
    this._paraState.settingControls.insert(`type.${this._type}.annularThickness`);
  }

  legend(): LegendItemsWithPosition[] {
    const series = this._paraState.model!.series[0];
    const config = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, `legend-${0}`) ?? this._paraState.config.legend;
    const xs = series.datapoints.map(dp =>
      formatBox(dp.facetBox('x')!, this._paraState.getFormatType('pieSliceLabel')));
    const ys = series.datapoints.map(dp =>
      formatBox(dp.facetBox('y')!, this._paraState.getFormatType('pieSliceValue')));
    const items = xs.map((x, i) => ({
      label: `${x}: ${ys[i]}`,
      seriesKey: series.key,
      colorIndex: i,
      datapointIndex: i
    }));
    const legendItems = [];
    const position = config.position;
    if (this._shouldDrawLegend()) {
      legendItems.push({ position: position, items: items });
    }
    return legendItems;
  }

  // One palette color per slice
  colorsInUse(): ChartColorUse[] {
    const series = this._paraState.model?.series[0];
    return (series?.datapoints ?? []).map((dp, i) => this._paletteColorUse(i,
      formatBox(dp.facetBox('x')!, this._paraState.getFormatType('pieSliceLabel'))));
  }

  shouldDrawTitle(): boolean {
    return this._type === 'donut'
      ? !(!this._paraState.config.chart.isTactileEnabled && this._paraState.config.type.donut.centerLabel === 'title')
      : super.shouldDrawTitle();
  }

  playDatapoints(datapoints: PlaneDatapoint[]): Promise<void> {
    return this._sonifier.playDatapoints(datapoints, { invert: true, durationVariable: true });
  }

  playDir(dir: HorizDirection): void {
  }

  playRiff(datapoints: Datapoint[], order?: RiffOrder): Promise<void> {
    return Promise.resolve();
  }

  protected _sparkBrailleInfo() {
    return {
      data: this._sparkBrailleData(),
      isProportional: true,
      // The data is always the first series' (_sparkBrailleData())
      currentSeries: this.model!.multi ? this.model!.series[0].key : '',
      seriesKey: this.model!.series[0].key
    };
  }

  protected _sparkBrailleData(): string {
    if (this._navMap!.cursor!.isNodeType('top')
      || this._navMap!.cursor!.isNodeType('datapoint')
      || this._navMap!.cursor!.isNodeType('series')) {
      return JSON.stringify(
        this.model!.series[0].datapoints
          .map(dp => ({
            // XXX shouldn't assume x is string (or that we have an 'x' facet, for that matter)
            label: dp.facetValue('x') as string,
            value: dp.facetValueAsNumber('y')
          })));
    } else {
      return '0';
    }
  }

  // TODO (@simonvarey): localize this text output by moving it to the summarizer. See #1427
  // focused view: e.options!.focus
  // all visited datapoint views: e.options!.visited
  queryData(): void {
    const msgArray: string[] = [];

    const queriedNode = this._navMap!.cursor!;

    if (queriedNode.isNodeType('top')) {
      msgArray.push(`Displaying Chart: ${this._paraState.title}`);
    } else if (queriedNode.isNodeType('series')) {
      const seriesKey = queriedNode.options.seriesKey;
      const series = this._paraState.model!.atKey(seriesKey)!;
      const datapointCount = series.length;
      const seriesLabel = series.getLabel();
      msgArray.push(this.summarizer.templum.replace(
        queryMessages.seriesLabelLength,
        { seriesLabel, datapointCount }
      ));
    } else if (queriedNode.isNodeType('datapoint')) {

      const selectedDatapoints = this._paraState.selectedDatapoints;
      //const visitedDatapoint = queriedNode.datapointViews[0];
      const seriesKey = queriedNode.options.seriesKey;
      const index = queriedNode.options.index;
      const datapoint = this._paraState.model!.atKey(seriesKey)!.datapoints[index];
      const datapointView = this._paraView.documentView!.chartLayers.dataLayer.datapointView(seriesKey, index)!;
      /*
      msgArray.push(replace(
        queryMessages.datapointKeyLength,
        {
          seriesKey: targetView.seriesKey,
          datapointXY: `${targetView.series[visitedDatapoint.index].x.raw}, ${targetView.series[visitedDatapoint.index].y.raw}`,
          datapointIndex: targetView.index + 1,
          datapointCount: targetView.series.length
        }
      ));
      */
      if (selectedDatapoints.size) {
        // if there are selected datapoints, compare the current datapoint against each of those
        // const selectedDatapointViews = selectedDatapoints.map((cursor) => cursor.datapointView);
        const selectedDatapointViews = Array.from(selectedDatapoints, (id) => {
          const cursor = datapointIdToCursor(id);
          // XXX also yuck
          return this._paraView.documentView!.chartLayers.dataLayer.datapointView(cursor.seriesKey, cursor.index)!;
        });
        const selectionMsgArray = describeSelections(
          datapointView,
          selectedDatapointViews
        );
        msgArray.push(...selectionMsgArray);
      } else {
        // If no selected datapoints, compare the current datapoint to previous and next datapoints in this series
        const series = this._paraState.model!.atKey(seriesKey)!;
        msgArray.push(this.summarizer.templum.replace(
          queryMessages.percentageOfChart,
          {
            datapointX: formatXYDatapointX(datapoint, 'raw'),
            datapointIndex: queriedNode.options.index + 1,
            datapointCount: series.length
          }
        ));
        if (this._paraState.model!.multi) {
          msgArray.push(this.summarizer.templum.replace(
            queryMessages.percentageOfSeries,
            {
              seriesLabel: series.getLabel(),
              datapointX: formatXYDatapointX(datapoint, 'raw'),
              datapointIndex: queriedNode.options.index + 1,
              datapointCount: series.length
            }
          ));
        }
      }
      // also add the high or low indicators
      const minMaxMsgArray = getDatapointMinMax(
        this._paraState.model!,
        datapoint.facetValueAsNumber('y')!,
        seriesKey
      );
      msgArray.push(...minMaxMsgArray);
    }
    this._paraState.announce(msgArray);
  }

}
