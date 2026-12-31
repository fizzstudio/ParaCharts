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

import type { Fact } from '../common/fact';
import { ChartType, type PlaneDatapoint, Datapoint, formatBox } from '@fizz/chartsignal-internal';
import { BaseChartInfo, RiffOrder } from './base_chart';
import { type ParaState, SettingsManager } from '../state';
import { HorizDirection, LegendConfig } from '../config/config_types';
import { type NavNode } from '../view/layers/data/navigation'
import { LegendItemsWithPosition } from '../view/legend';
import { type ChartColorUse } from '../common/contrast';
import { valueOf } from '../query';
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

  get arePointsInOrder(): boolean {
    return false;
  }

  // The average slice is only how many there are
  get hasAverage(): boolean {
    return false;
  }

  protected _describePoint(point: Datapoint): Fact[] {
    const { l10n } = this._paraState.globalState;
    const { isPercent } = this.measure;
    const totalOf = (points: readonly Datapoint[]) => points.reduce((sum, each) => sum + (valueOf(each, this) ?? 0), 0);
    const shareOf = (points: readonly Datapoint[]) => new Intl.NumberFormat(l10n.language, { style: 'percent', maximumSignificantDigits: 2 })
      .format((valueOf(point, this) ?? 0) / (totalOf(points) || 1));
    const series = this.model!.atKey(point.seriesKey)!;
    const label = this.nameOf(point);
    return [
      // A value that's a percentage already is the share
      ...isPercent ? [] : super._describePoint(point),
      l10n.message('messages.explore.share_of_chart', { label,
        percent: isPercent ? this.valueText(point) : shareOf(this.model!.series.flatMap(({ datapoints }) => datapoints)) }),
      ...this.model!.multi ? [l10n.message('messages.explore.share_of_series', { label, series: series.getLabel(), percent: shareOf(series.datapoints) })] : [],
    ];
  }

}
