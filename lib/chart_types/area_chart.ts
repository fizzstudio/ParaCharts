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
import { type ChartType } from './chart_type';
import { LineChartInfo } from './line_chart';
import { type AxisRangeInfo, computeAxisRange } from './plane_chart';
import { type ParaState } from '../state';

/**
 * Business logic for area charts: a line, with the area between it and zero
 * filled in. They're navigated as line charts are.
 * @public
 */
export class AreaChartInfo extends LineChartInfo {

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
    this.log = getLogger('AreaChartInfo');
    if (this.model!.multi) {
      this.log.warn("area charts with several series aren't stacked yet, so they're drawn as lines");
    }
  }

  get drawsSeriesLines(): boolean {
    return true;
  }

  // An area is read by its size, so it always starts at zero, even if the
  // chart's minimum or maximum would leave zero out
  protected _numericYAxisRange(facetKey: string): AxisRangeInfo {
    const { start, end } = this.model!.getFacetInterval(facetKey)!;
    this._yExtremes = { start, end };
    const { minYValue, maxYValue } = this.config;
    return computeAxisRange(
      Math.min(0, minYValue === 'unset' ? start : minYValue),
      Math.max(0, maxYValue === 'unset' ? end : maxYValue));
  }
}
