/* ParaCharts: Area Charts
Copyright (C) 2026 Fizz Studio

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

import { getLogger } from '@fizz/logger';
import { type Datapoint, type Interval } from '@fizz/chartsignal-internal';
import { type ChartType } from './chart_type';
import { LineChartInfo } from './line_chart';
import { type AxisRangeInfo, computeAxisRange } from './plane_chart';
import { type ParaState } from '../state';
import { type AreaRun, cornerAt, stackAreas } from '../view/area';
import { formatShare, percentShares } from '../common/shares';
import { preciseAdd } from '../common/utils';
import { type DeepReadonly, type TypeAreaConfig } from '../config/config_types';

/**
 * Business logic for area charts: a line, with the area between it and zero
 * filled in. Several series are stacked, the first one furthest from zero, as
 * in vertical bar charts. With `stacking` set to 'percent', they're drawn as
 * shares of their total. They're navigated as line charts are.
 * @public
 */
export class AreaChartInfo extends LineChartInfo {
  // These are worked out when they're first needed, which is while the axis is
  // made, in the superclass's constructor
  declare protected _areas?: ReadonlyMap<string, AreaRun[]>;
  declare protected _isPercent?: boolean;

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
    this.log = getLogger('AreaChartInfo');
  }

  get drawsSeriesLines(): boolean {
    return true;
  }

  get config() {
    return super.config as DeepReadonly<TypeAreaConfig>;
  }

  /** Whether the areas are drawn as shares of their total (100%) */
  get isValueAxisPercent(): boolean {
    this._isPercent ??= this._canShowPercent();
    return this._isPercent;
  }

  // Negative values can't be parts of a whole, so a chart that has any is
  // stacked by amount
  protected _canShowPercent(): boolean {
    if (this.config.stacking !== 'percent') return false;
    const hasNegative = this.model!.series.some(series =>
      series.datapoints.some(datapoint => datapoint.facetValueAsNumber('y')! < 0));
    if (hasNegative) {
      this.log.warn("negative values can't be shares of 100%, so the areas are stacked by amount");
    }
    return !hasNegative;
  }

  // Every series' value at a datapoint's place, in the series' order
  protected _amountsAt(index: number): number[] {
    return this.model!.series.map(({ datapoints }) => datapoints[index].facetValueAsNumber('y')!);
  }

  // A datapoint's share of the total, from 0 to 100, or null if it has none:
  // the chart shows amounts, or they add up to 0 there
  protected _shareOf(datapoint: Datapoint): number | null {
    return this.isValueAxisPercent
      ? percentShares(this._amountsAt(datapoint.datapointIndex))
        ?.[this.model!.seriesKeys.indexOf(datapoint.seriesKey)] ?? null
      : null;
  }

  datapointText(datapoint: Datapoint): string {
    const share = this._shareOf(datapoint);
    return share === null
      ? super.datapointText(datapoint)
      : this._shareText(datapoint, share, this._amountsAt(datapoint.datapointIndex).reduce(preciseAdd, 0));
  }

  valueLabel(datapoint: Datapoint): string {
    const share = this._shareOf(datapoint);
    return share === null
      ? super.valueLabel(datapoint)
      : `${formatShare(share, this._paraState.globalState.l10n.language)}%`;
  }

  /** Each series' area, by its key, with its edges in the value axis's units */
  get areas(): ReadonlyMap<string, AreaRun[]> {
    if (!this._areas) {
      const series = this.model!.series.toReversed();
      const runs = stackAreas(series.map(({ datapoints }) =>
        datapoints.map(datapoint => this.isValueAxisPercent
          ? this._shareOf(datapoint) ?? 0
          : datapoint.facetValueAsNumber('y')!)));
      this._areas = new Map(series.map(({ key }, i) => [key, runs[i]]));
    }
    return this._areas;
  }

  // Where a datapoint is drawn, which is on top of the areas under it
  protected _axisValue(datapoint: Datapoint, facetKey: string): number | null {
    if (facetKey !== 'y') return super._axisValue(datapoint, facetKey);
    for (const run of this.areas.get(datapoint.seriesKey) ?? []) {
      const corner = cornerAt(run, datapoint.datapointIndex);
      if (corner) return corner.outer;
    }
    return datapoint.facetValueAsNumber(facetKey);
  }

  // The values' own range, not that of their totals or shares, so that a
  // series' trends are the same as on a line chart
  get analysisInterval(): Interval {
    const { start, end } = this.model!.getFacetInterval('y')!;
    return computeAxisRange(Math.min(0, start), Math.max(0, end)).interval;
  }

  // An area is read by its size, so it always starts at zero, even if the
  // chart's minimum or maximum would leave zero out
  protected _numericYAxisRange(facetKey: string): AxisRangeInfo {
    if (this.isValueAxisPercent) {
      this._yExtremes = { start: 0, end: 100 };
      return computeAxisRange(0, 100);
    }
    // One at a time: there can be far more corners than values, and too many to
    // give to Math.min()
    let [start, end] = [Infinity, -Infinity];
    for (const runs of this.areas.values()) {
      for (const run of runs) {
        for (const { outer } of run) {
          start = Math.min(start, outer);
          end = Math.max(end, outer);
        }
      }
    }
    if (start > end) {
      ({ start, end } = this.model!.getFacetInterval(facetKey)!);
    }
    this._yExtremes = { start, end };
    const { minYValue, maxYValue } = this.config;
    return computeAxisRange(
      Math.min(0, minYValue === 'unset' ? start : minYValue),
      Math.max(0, maxYValue === 'unset' ? end : maxYValue));
  }
}
