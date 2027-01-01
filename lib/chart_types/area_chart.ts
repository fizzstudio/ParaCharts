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

/**
 * Business logic for area charts: a line, with the area between it and zero
 * filled in. Several series are stacked, the first one furthest from zero, as
 * in vertical bar charts. They're navigated as line charts are.
 * @public
 */
export class AreaChartInfo extends LineChartInfo {
  declare protected _areas?: ReadonlyMap<string, AreaRun[]>;

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
    this.log = getLogger('AreaChartInfo');
  }

  get drawsSeriesLines(): boolean {
    return true;
  }

  /** Each series' area, by its key, with its edges in the value axis's units */
  get areas(): ReadonlyMap<string, AreaRun[]> {
    // Worked out when it's first needed, which is while the axis is made, in
    // the superclass's constructor
    if (!this._areas) {
      const series = this.model!.series.toReversed();
      const runs = stackAreas(series.map(({ datapoints }) =>
        datapoints.map(datapoint => datapoint.facetValueAsNumber('y')!)));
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

  // The values' own range, not their totals', so that a series' trends are the
  // same as on a line chart
  get analysisInterval(): Interval {
    const { start, end } = this.model!.getFacetInterval('y')!;
    return computeAxisRange(Math.min(0, start), Math.max(0, end)).interval;
  }

  // An area is read by its size, so it always starts at zero, even if the
  // chart's minimum or maximum would leave zero out
  protected _numericYAxisRange(facetKey: string): AxisRangeInfo {
    const edges = [...this.areas.values()].flat(2).map(({ outer }) => outer);
    const { start, end } = edges.length
      ? { start: Math.min(...edges), end: Math.max(...edges) }
      : this.model!.getFacetInterval(facetKey)!;
    this._yExtremes = { start, end };
    const { minYValue, maxYValue } = this.config;
    return computeAxisRange(
      Math.min(0, minYValue === 'unset' ? start : minYValue),
      Math.max(0, maxYValue === 'unset' ? end : maxYValue));
  }
}
