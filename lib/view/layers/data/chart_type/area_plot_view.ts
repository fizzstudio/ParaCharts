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

import { svg, type TemplateResult } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { type Intersection } from '@fizz/chartsignal-internal';
import { LinePath, LinePlotView, LineSection } from './line_plot_view';
import { type PointSeriesView } from './point_plot_view';
import { type PlaneDatapointView } from './plane_plot_view';
import { PathShape } from '../../../shape/path';
import { Vec2 } from '../../../../common/vector';
import { fixed } from '../../../../common/utils';
import { type AreaChartInfo } from '../../../../chart_types/area_chart';
import { cornerAt, cornersBetween } from '../../../area';

/**
 * Class for drawing area charts: a line chart's lines, in front of a fill from
 * each line to zero, or to the area under it if they're stacked.
 * @public
 */
export class AreaPlotView extends LinePlotView {
  declare protected _chartInfo: AreaChartInfo;

  get chartInfo(): AreaChartInfo {
    return this._chartInfo;
  }

  get datapointViews() {
    return super.datapointViews as AreaSection[];
  }

  protected _newDatapointView(seriesView: PointSeriesView) {
    return new AreaSection(seriesView);
  }

  /** Where a value is, in pixels from the top */
  yOf(value: number): number {
    const { start, end } = this.chartInfo.yRangeInfo!.interval;
    return this.height * (end - value) / (end - start);
  }

  // The fills are behind all of the lines, and not in their series' groups:
  // visiting a series brings its group to the front, and its fill would cover
  // the other lines
  content(): TemplateResult {
    return svg`${this._fills()}${super.content()}`;
  }

  // Drawn for where the datapoints are now, so the fills follow the lines
  // while they're animated
  protected _fills(): TemplateResult[] {
    return this._chartLandingView.children.map(seriesView => {
      const sections = seriesView.children as unknown as readonly AreaSection[];
      // Revealed along with the line, as it's animated or played
      const isClip = sections.some(view => view.shouldClip);
      const fills = this.chartInfo.areas.get(seriesView.seriesKey)!.map(run => {
        const fill = new PathShape(this.paraview, {
          points: [
            ...run.map(({ index, outer }) => sections[0].place(index, outer)),
            ...run.map(({ index, inner }) => sections[0].place(index, inner, true)).reverse(),
          ],
          isClip,
        });
        fill.classInfo = { 'area-fill': true };
        return fill.render();
      });
      // The series' color, and whether it's dimmed or hidden, but not
      // 'series', which is its group of datapoints
      const { series: _, ...classInfo } = seriesView.classInfo;
      return svg`<g class=${classMap(classInfo)}>${fills}</g>`;
    });
  }

  // The area that the pointer is in, if it's in one, and not the nearest line,
  // which can be the next area's
  protected _closestInY(points: PlaneDatapointView[], x: number, y: number): PlaneDatapointView {
    const index = x / points[0].width;
    return points.find(point => this.chartInfo.areas.get(point.seriesKey)!.some(run => {
      const corner = cornerAt(run, index);
      if (!corner) return false;
      const [inner, outer] = [this.yOf(corner.inner), this.yOf(corner.outer)];
      return y >= Math.min(inner, outer) && y <= Math.max(inner, outer);
    })) ?? super._closestInY(points, x, y);
  }

  // Two series' values can cross, but their areas don't if they're stacked, so
  // there's no place to mark
  crossingPosition(_intersection: Intersection): Vec2 | null {
    return null;
  }

  lineY(seriesKey: string, index: number): number {
    return this.yOf(this.chartInfo.valueOnAxis(seriesKey, index, 'y')!);
  }
}

/** An area chart datapoint: a line chart's, drawn on top of the areas under it */
export class AreaSection extends LineSection {
  declare readonly chart: AreaPlotView;

  /** How much of the animation from _animStartState.y is done, from 0 to 1 */
  protected _progress = 1;

  protected get _baselineY(): number {
    return this.chart.yOf(0);
  }

  computeY(): number {
    return this.chart.lineY(this.seriesKey, this.index);
  }

  protected get _isAnimatedUp(): boolean {
    const { isAnimationEnabled, animationType } = this.paraview.paraState.config.animation;
    return isAnimationEnabled && animationType === 'yAxis';
  }

  computeLocation() {
    super.computeLocation();
    this._progress = this._isAnimatedUp ? 0 : 1;
  }

  beginAnimStep(bezT: number, linearT: number): void {
    this._progress = this._isAnimatedUp ? bezT : 1;
    super.beginAnimStep(bezT, linearT);
  }

  /**
   * Where a corner of this series' area is now, in the plot. `isInner` is for
   * the edge toward zero, which the animation moves with the area under it.
   */
  place(index: number, value: number, isInner = false): Vec2 {
    const startY = isInner ? this._innerStartY : this._animStartState.y!;
    return new Vec2(index * this.width, startY * (1 - this._progress) + this.chart.yOf(value) * this._progress);
  }

  protected get _innerStartY(): number {
    return this.paraview.paraState.config.animation.animationOrigin === 'initialValue'
      ? this.chart.yOf(this.chart.chartInfo.areas.get(this.seriesKey)![0][0].inner)
      : this._animStartState.y!;
  }

  // Halfway to the datapoints on either side, along the area's edge. That isn't
  // always straight: it bends where an area under it goes through zero, and
  // breaks where its own does.
  protected get _legs(): { left?: Vec2[], right?: Vec2[] } {
    const runs = this.chart.chartInfo.areas.get(this.seriesKey)!;
    const here = new Vec2(this._x, this._y);
    const leg = (start: number, end: number) => {
      const corners = cornersBetween(runs, start, end);
      return corners.length
        ? corners.map(({ index, outer }) => this.place(index, outer).subtract(here))
        : undefined;
    };
    return { left: leg(this.index - 0.5, this.index), right: leg(this.index, this.index + 0.5) };
  }

  protected _newLeg(points: Vec2[]): LinePath {
    return new AreaLinePath(this.paraview, { x: this._x, y: this._y, points, isClip: true });
  }
}

/** A line with a gap wherever it would go straight up or down */
export class AreaLinePath extends LinePath {
  protected get _pathD(): string {
    const points = this._points.map(point => point.add(this._loc));
    return points.map(({ x, y }, i) => {
      const last = points[i - 1];
      const isGap = !last || (Math.abs(x - last.x) < 0.01 && Math.abs(y - last.y) > 0.01);
      return isGap ? fixed`M${x},${y}` : fixed`L${x},${y}`;
    }).join('');
  }
}
