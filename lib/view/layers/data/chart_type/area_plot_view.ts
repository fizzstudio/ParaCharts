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
import { LinePlotView, LineSection } from './line_plot_view';
import { type PointSeriesView } from './point_plot_view';
import { PathShape } from '../../../shape/path';
import { areaCorners } from '../../../area';

/**
 * Class for drawing area charts: a line chart's lines, in front of a fill from
 * each line to zero.
 * @public
 */
export class AreaPlotView extends LinePlotView {

  get datapointViews() {
    return super.datapointViews as AreaSection[];
  }

  protected _newDatapointView(seriesView: PointSeriesView) {
    return new AreaSection(seriesView);
  }

  /** Where zero is, in pixels from the top */
  get baselineY(): number {
    const { start, end } = this.chartInfo.yRangeInfo!.interval;
    return this.height * end / (end - start);
  }

  // The fills are behind all of the lines, and not in their series' groups:
  // visiting a series brings its group to the front, and its fill would cover
  // the other lines
  content(): TemplateResult {
    return svg`${this._fills()}${super.content()}`;
  }

  // Drawn from where the datapoints are now, so the fills follow the lines
  // while they're animated
  protected _fills(): TemplateResult[] {
    // Areas that overlap hide each other, so several series aren't filled
    // until they can be stacked
    if (this.model.multi) return [];
    return this._chartLandingView.children.map(seriesView => {
      const points = areaCorners(seriesView.children, this.baselineY);
      if (!points.length) return svg``;
      const fill = new PathShape(this.paraview, {
        points,
        // Revealed along with the line, as it's animated or played
        isClip: seriesView.children.some(view => view.shouldClip),
      });
      fill.classInfo = { 'area-fill': true };
      // The series' color, and whether it's dimmed or hidden, but not
      // 'series', which is its group of datapoints
      const { series: _, ...classInfo } = seriesView.classInfo;
      return svg`<g class=${classMap(classInfo)}>${fill.render()}</g>`;
    });
  }
}

/** An area chart datapoint: a line chart's, which can grow up from zero */
export class AreaSection extends LineSection {
  declare readonly chart: AreaPlotView;

  protected get _baselineY(): number {
    return this.chart.baselineY;
  }
}
