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

import { LinePlotView, LineSection } from './line_plot_view';
import { type PointSeriesView } from './point_plot_view';
import { type PlaneDatapointView } from './plane_plot_view';
import { stepCorners, stepIndexAt } from '../../../step_line';
import { type Intersection } from '@fizz/chartsignal-internal';
import { Vec2 } from '../../../../common/vector';

/**
 * Class for drawing step line charts. Each value holds until the next
 * datapoint, then the line jumps to that one's value ("step after").
 * @public
 */
export class StepLinePlotView extends LinePlotView {

  get datapointViews() {
    return super.datapointViews as StepLineSection[];
  }

  protected _newDatapointView(seriesView: PointSeriesView) {
    return new StepLineSection(seriesView);
  }

  // The datapoint whose value holds at `x`, not the nearest one
  protected _datapointAtX(x: number): PlaneDatapointView {
    const points = this.datapointViews;
    const count = this.model.series[0].length;
    return points[stepIndexAt(x, points[0].width, count)];
  }

  // At the datapoint's jump. Both jumps go through the value that straight
  // lines would cross at.
  crossingPosition(intersection: Intersection): Vec2 {
    const index = this.chartInfo.crossingIndex(intersection)!;
    const x = this.datapointViews.find(view => view.index === index)!.x;
    return new Vec2(x, super.crossingPosition(intersection)!.y);
  }

  lineThrough(datapointViews: readonly { x: number, y: number }[]): Vec2[] {
    return super.lineThrough(stepCorners(datapointViews));
  }
}

/**
 * A step line datapoint: the jump from the previous value to its own, then
 * the horizontal line to the next datapoint. The first has no jump, and the
 * last no horizontal line.
 *
 * These are LineSection's two shapes: the jump is the left leg, and the
 * horizontal line the right one. So a visited sequence highlights the jumps
 * and values from its first datapoint to its last, and no more.
 */
export class StepLineSection extends LineSection {
  declare readonly chart: StepLinePlotView;

  // The left leg starts right above or below this datapoint, at the previous value
  protected _computePrev() {
    this._prevMidX = 0;
    this._prevMidY = this._prev!.y - this.y;
  }

  // The right leg ends where the next datapoint's jump starts
  protected _computeNext() {
    this._nextMidX = this.width;
    this._nextMidY = 0;
  }

  // Only for scaling a visited section, which step lines don't do
  protected _computeCentroid() {}
}
