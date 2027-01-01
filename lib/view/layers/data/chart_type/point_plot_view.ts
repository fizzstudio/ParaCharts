/* ParaCharts: Point Charts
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

import { svg } from 'lit';
import { Datapoint, enumerate, formatBox } from '@fizz/chartsignal-internal';
import { type SeriesView } from '../../../data/series';
import { linearRegression } from '@fizz/chartsignal-internal';
import { View } from '../../../base_view';
import { Bezier } from '../../../../common';
import { PointChartInfo } from '../../../../chart_types/point_chart';
import { PlanePlotView, PlaneSeriesView, PlaneDatapointView } from './plane_plot_view';

/**
 * Abstract base class for charts that represent data values as points
 * (connected or not).
 */
export abstract class PointPlotView extends PlanePlotView {
  declare protected _chartInfo: PointChartInfo;

  get chartInfo(): PointChartInfo {
    return this._chartInfo;
  }

  async storeDidChange(key: string, value: any) {
    await super.storeDidChange(key, value);
    if (key === 'frontSeries' && value !== '') {
      this._raiseSeries(value);
    }
    else if (key == 'frontDatapoints') {
      this._raisePoints(value);
    }
  }

  get datapointViews() {
    return super.datapointViews as PointDatapointView[];
  }

  protected _newSeriesView(seriesKey: string) {
    return new PointSeriesView(this, seriesKey);
  }

  protected _newDatapointView(seriesView: SeriesView, datapoints: Datapoint[]) {
    return new PointDatapointView(seriesView);
  }

  protected _createDatapoints() {
    // const xs: string[] = [];
    // for (const [p, i] of enumerate(this.paraview.paraState.model!.series[0].datapoints)) {
    //   xs.push(formatBox(p.facetBox('x')!, 'raw'));
    //   const xId = strToId(xs.at(-1)!);
    // }
    for (const [series, i] of enumerate(this.model.series)) {
      const seriesView = this._newSeriesView(series.key);
      this._chartLandingView.append(seriesView);
      for (const [datapoint, j] of enumerate(series)) {
        const datapointView = this._newDatapointView(
          seriesView, this.paraview.paraState.model!.series.map(s => s.datapoints[j]));
        seriesView.append(datapointView);
        // the `index` property of the datapoint view will equal j
      }
    }
    // NB: This only works properly because we haven't added series direct labels
    // yet, which are also direct children of the chart.
    this._chartLandingView.sortChildren((a: PlaneSeriesView, b: PlaneSeriesView) => {
      return (b.children[0].datapoint.facetValueNumericized(b.children[0].datapoint.depKey)!) - (a.children[0].datapoint.facetValueNumericized(a.children[0].datapoint.depKey)!);
    });
  }

  // protected _layoutDatapoints() {
  //   ChartPoint.computeSize(this);
  //   for (const datapointView of this.datapointViews) {
  //      datapointView.computeLayout();
  //   }
  // }

  seriesRef(series: string) {
    return this.paraview.ref<SVGGElement>(`series.${series}`);
  }

  datapointRef(datapoint: Datapoint) {
    const id = this.datapointView(datapoint.seriesKey, datapoint.datapointIndex)!.id;
    const ref = this.paraview.ref<SVGGElement>(`${id}`);
    return ref;
  }

  _raiseSeries(series: string) {
    this._resetFrontedDatapoints();
    this.log.info('RAISING', series);
    const seriesG = this.seriesRef(series).value!;
    this.dataset.append(seriesG);
  }

  _raisePoints(datapoints: Datapoint[]) {
    this._resetFrontedDatapoints();
    for (let datapoint of datapoints) {
      const datapointG = this.datapointRef(datapoint).value!;
      if (datapointG) {
        this.dataset.append(datapointG);
      }
    }
  }

  _resetFrontedDatapoints() {
    let datapointIndex = 0;
    for (let i = 0; i < this.dataset.children.length; i++) {
      const child = this.dataset.children[i];
      if (child.role == 'datapoint') {
        const seriesKey = this.paraview.paraState.frontDatapoints[datapointIndex].seriesKey;
        const series = this.seriesRef(seriesKey).value!;
        series.append(child)
        datapointIndex++;
        i--;
      }
    }
  }

  getDatapointGroupBbox(labelText: string) {
    const labels = this.paraview.paraState.model!.allFacetValues('x')!.map(
      (box) => formatBox(box, this.paraview.paraState.getFormatType('horizTick'))
    );
    const idx = labels.findIndex(label => label === labelText);
    if (idx === -1) {
      throw new Error(`no such datapoint with label '${labelText}'`);
    }
    const g = this.paraview.ref<SVGGElement>('dataset').value!.children[idx] as SVGGElement;
    return g.getBBox();
  }

  getTickX(idx: number) {
    return this.datapointViews[idx].x;
  }

}

export class PointSeriesView extends PlaneSeriesView {

}


/**
 * Basic point marker.
 */
export class PointDatapointView extends PlaneDatapointView {

  declare readonly chart: PointPlotView;
  protected _currentAnimationFrame: number | null = null;
  _isAnimating: boolean = false;
  _hasAnimated: boolean = false;

  static width: number;

  // static computeSize(chart: PointChart) {
  //   const axisDivisions = chart.paraview.paraState.model!.allFacetValues('x')!.length - 1;
  //   this.width = chart.parent.contentWidth/axisDivisions;
  // }

  constructor(seriesView: SeriesView) {
    super(seriesView);
  }

  get width() {
    return this.chart.width / this._axisDivisions;
  }

  get height() {
    return 0;
  }

  protected get _axisDivisions(): number {
    return this.chart.model.series[0].length - 1;
  }

  get _selectedMarkerX() {
    return this._x - this.width / 2;
  }

  get _selectedMarkerY() {
    return this._y - this.height / 2;
  }

  get hasAnimated() {
    return this._hasAnimated
  }

  computeX() {
    return this.width * this.index;
  }

  computeY() {
    return this._computeDatapointY(this.datapoint);
  }

  protected _computeDatapointY(datapoint: Datapoint) {
    const yRange = this.chart.chartInfo.yRangeInfo!;
    const pxPerYUnit = this.chart.height / (yRange.interval.end - yRange.interval.start);
    return this.chart.height - (datapoint.facetValueNumericized('y')! - yRange.interval.start) * pxPerYUnit;
  }

  /** Where the 'baseline' animation starts. Overridden by AreaSection. */
  protected get _baselineY(): number {
    return this.chart.height;
  }

  computeLocation() {
    this._x = this.computeX();
    if (this.paraview.paraState.config.animation.isAnimationEnabled && this.paraview.paraState.config.animation.animationType === 'yAxis') {
      if (this.paraview.paraState.config.animation.animationOrigin === 'initialValue') {
        this._animStartState.y = (this._parent.children[0] as PointDatapointView).computeY();
      } else if (this.paraview.paraState.config.animation.animationOrigin === 'baseline') {
        this._animStartState.y = this._baselineY;
      } else if (this.paraview.paraState.config.animation.animationOrigin === 'top') {
        this._animStartState.y = 0;
      } else {
        this._animStartState.y = this.paraview.paraState.config.animation.animationOriginValue;
      }
      this._animEndState.y = this.computeY();
      this._y = this._animStartState.y;
    } else {
      this._y = this.computeY();
      this._animStartState.y = this._y;
      this._animEndState.y = this._y;
    }
  }

  beginAnimStep(bezT: number, linearT: number): void {
    if (this.paraview.paraState.config.animation.animationType === 'xAxis') {
      if (linearT + .01 >= this.x / this.chart.width && !this._isAnimating && !this._hasAnimated) {
        this.popInAnimation()
      }
    }
    this._y = this._animStartState.y * (1 - bezT) + this._animEndState.y * bezT;
    super.beginAnimStep(bezT, linearT);
  }

  protected _animEnd() {
    //this._parent.docView.postNotice('animRevealEnd', null);
    this._currentAnimationFrame = null;
    this._isAnimating = false;
    this._hasAnimated = true;
    //this._animateRevealComplete = true;
  }

  popInAnimation() {
    this._isAnimating = true
    let start = -1;
    const bez = new Bezier(.2, 6, 1, 1, 10)
    const step = (timestamp: number) => {
      if (start === -1) {
        start = timestamp;
      }
      const elapsed = timestamp - start;
      const revealTime = Math.max(1, this.paraview.paraState.config.animation.popInAnimateRevealTimeMs);
      const t = Math.min(elapsed / revealTime, 1);
      const bezT = bez.eval(t)!;
      this._baseSymbolScale = bezT * .25 + .75
      this._contentUpdateSymbol()
      if (elapsed < revealTime && this._isAnimating) {
        this._currentAnimationFrame = requestAnimationFrame(step);
      } else {
        this._animEnd();
      }
    };
    this._currentAnimationFrame = requestAnimationFrame(step);
  }

  stopAnimation() {
    if (this._currentAnimationFrame !== null) {
      cancelAnimationFrame(this._currentAnimationFrame);
      this.paraview.requestUpdate();
      this._animEnd();
    }
  }
}

export class TrendLineView extends View {
  protected x1: number = 0;
  protected x2: number = 0;
  protected y1: number = 0;
  protected y2: number = 0;

  constructor(private chart: PlanePlotView) {
    super(chart.paraview);
    this._generateEndpoints()
  }

  protected _generateEndpoints() {
    const pointsArray: number[][] = [];
    for (const child of this.chart.datapointViews) {
      pointsArray.push([child.x, child.y])
    }
    const linReg: { m: number; b: number; } = linearRegression(pointsArray);
    this.y1 = linReg.b
    this.x2 = this.chart.parent.width
    this.y2 = this.x2 * linReg.m + linReg.b
    if (this.y2 < 0) {
      this.x2 = -1 * linReg.b / linReg.m
      this.y2 = 0;
    }
    if (this.y2 > this.chart.parent.height) {
      this.x2 = (this.chart.parent.height - linReg.b) / linReg.m
      this.y2 = this.chart.parent.height;
    }
  }

  render() {
    return svg`
    <line x1=${this.x1} x2=${this.x2} y1=${this.y1} y2=${this.y2} style="stroke:red;stroke-width:3"/>
    `}
}