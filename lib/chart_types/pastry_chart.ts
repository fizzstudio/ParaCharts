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
import { type ParaState, datapointIdToCursor, describeSelections, getDatapointMinMax, SettingsManager } from '../state';
import { HorizDirection, LegendConfig } from '../config/config_types';
import { type NavNode } from '../view/layers/data/navigation'
import { LegendItemsWithPosition } from '../view/legend';
import { type ChartColorUse } from '../common/contrast';
import { hasCenterTitle } from '../view/layers/data/chart_type/pastry_labels';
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
    this._paraState.settingControls.insert(`type.${this._type}.explode`);
    this._paraState.settingControls.insert(`type.${this._type}.explodeDistance`);
    // The ring's thickness, 1 (a full pie) down to a thin donut. Defined in
    // the config with its slider, but never inserted until a unit test
    // (setting_controls_inserted.test.ts) caught it.
    this._paraState.settingControls.insert(`type.${this._type}.annularThickness`);
    // The labels, a section of their own in the options dialog
    this._paraState.settingControls.insert(`type.${this._type}.insideLabels.contents`);
    this._paraState.settingControls.insert(`type.${this._type}.insideLabels.position`);
    this._paraState.settingControls.insert(`type.${this._type}.outsideLabels.contents`);
    this._paraState.settingControls.insert(`type.${this._type}.outsideLabels.leaderStyle`);
    this._paraState.settingControls.insert(`type.${this._type}.centerLabel`);
  }

  /** Each slice's name, in order */
  get sliceNames(): string[] {
    return (this._paraState.model?.series[0]?.datapoints ?? []).map(dp => formatBox(dp.facetBox('x')!, 'raw'));
  }

  /** The path of the setting that says which slices are exploded (exploded_slices.ts) */
  get explodePath(): string {
    return `type.${this._type}.explode`;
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
      datapointIndex: i,
      isHatched: true,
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

  /** Whether the title is set to go in the center, if it fits there */
  get wantsCenterTitle(): boolean {
    const { chart, type } = this._paraState.config;
    return hasCenterTitle(type[this._type as 'pie' | 'donut'], chart.isTactileEnabled);
  }

  /** Whether the title goes in the center */
  get hasCenterTitle(): boolean {
    return this.wantsCenterTitle && !this.isCenterTitleTooBig;
  }

  shouldDrawTitle(): boolean {
    // Not above the chart if it's in the center
    return !this.hasCenterTitle && super.shouldDrawTitle();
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
      const seriesKey = queriedNode.options.seriesKey;
      const series = this._paraState.model!.atKey(seriesKey)!;
      const datapointCount = series.length;
      const seriesLabel = series.getLabel();
      msgArray.push(l10n.countMessage('messages.explore.series', datapointCount, { series: seriesLabel }));
    } else if (queriedNode.isNodeType('datapoint')) {

      const selectedDatapoints = this._paraState.selectedDatapoints;
      //const visitedDatapoint = queriedNode.datapointViews[0];
      const seriesKey = queriedNode.options.seriesKey;
      const index = queriedNode.options.index;
      const datapoint = this._paraState.model!.atKey(seriesKey)!.datapoints[index];
      const datapointView = this._paraView.documentView!.chartLayers.dataLayer.datapointView(seriesKey, index)!;
      if (selectedDatapoints.size) {
        // if there are selected datapoints, compare the current datapoint against each of those
        // const selectedDatapointViews = selectedDatapoints.map((cursor) => cursor.datapointView);
        const selectedDatapointViews = Array.from(selectedDatapoints, (id) => {
          const cursor = datapointIdToCursor(id);
          // XXX also yuck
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
        const series = this._paraState.model!.atKey(seriesKey)!;
        // KNOWN ISSUE: `percent` gets the x value, which is the slice's or
        // item's name, not a percentage. It was that way before the text moved
        // to the language files.
        msgArray.push(l10n.message('messages.explore.percent_of_chart', {
          percent: formatXYDatapointX(datapoint, 'raw'),
          index: queriedNode.options.index + 1,
          count: series.length,
        }));
        if (this._paraState.model!.multi) {
          msgArray.push(l10n.message('messages.explore.percent_of_series', {
            series: series.getLabel(),
            percent: formatXYDatapointX(datapoint, 'raw'),
            index: queriedNode.options.index + 1,
            count: series.length,
          }));
        }
      }
      // also add the high or low indicators
      const minMaxMsgArray = getDatapointMinMax(
        l10n,
        this._paraState.model!,
        datapoint.facetValueAsNumber('y')!,
        seriesKey
      );
      msgArray.push(...minMaxMsgArray);
    }
    this._paraState.announce(msgArray);
  }

}
