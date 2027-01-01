/* ParaCharts: Step Line Charts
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

import { getLogger } from '@fizz/logger';
import { type Intersection } from '@fizz/chartsignal-internal';
import { type ChartType } from './chart_type';
import { LineChartInfo } from './line_chart';
import { type ParaState } from '../state';

/**
 * Business logic for step line charts. They share the line chart's settings
 * (`type.line`, see `configType`) and its navigation.
 * @public
 */
export class StepLineChartInfo extends LineChartInfo {

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
    this.log = getLogger('StepLineChartInfo');
  }

  get drawsSeriesLines(): boolean {
    return true;
  }

  // ChartSignal finds where straight lines would cross. Values hold until the
  // next datapoint here, so they cross at its jump.
  crossingIndex({ record }: Intersection): number | null {
    return record.index ?? record.afterIndex;
  }
}
