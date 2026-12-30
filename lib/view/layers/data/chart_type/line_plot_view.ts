/* ParaCharts: Line Charts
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

import { styleMap, type StyleInfo } from 'lit/directives/style-map.js';
import { PathShape } from '../../../shape/path';
import { Vec2 } from '../../../../common/vector';
import { bboxOfBboxes, fixed } from '../../../../common/utils';

import type { PointStatus } from '../../../../common/point_status';
import { ConfigSetting, MarkerConfig } from '../../../../config/config_types';
import { PointDatapointView, PointPlotView, PointSeriesView } from './point_plot_view';
import { SeriesProperties, SettingsManager } from '../../../../state';
import { svg, nothing } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { ref } from 'lit/directives/ref.js';
// The one check of popup.activation (see popup_activation.ts)
import { popupsOn } from '../../../popup_activation';
import type { LineHalf } from '../../../sketch/hand_line';
import { sketchStyle } from '../../../sketch/sketch_style';
import { lineStatus, uncertainLine } from '../../../sketch/uncertain_line';

/**
 * Class for drawing line charts.
 * @public
 */
export class LinePlotView extends PointPlotView {

  get datapointViews() {
    return super.datapointViews as LineSection[];
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting): void {
    if (['chart.hasDirectLabels'].includes(path)) {
      this.paraview.createDocumentView();
      this.paraview.requestUpdate();
    }
    super.settingDidChange(path, oldValue, newValue);
  }

  updateSeriesStyle(styleInfo: StyleInfo) {
    super.updateSeriesStyle(styleInfo);
    styleInfo.strokeWidth = this.effectiveLineWidth;
  }

  get effectiveLineWidth() {
    return this.paraview.paraState.config.ui.isLowVisionModeEnabled
      ? this.paraview.paraState.config.type.line.lowVisionLineWidth
      : this.paraview.paraState.config.type.line.lineWidth;
  }

  get effectiveVisitedScale() {
    return this.paraview.paraState.config.ui.isLowVisionModeEnabled
      ? 1
      : this.paraview.paraState.config.type.line.lineHighlightScale;
  }

  get visitedStrokeWidth(): number {
    return this.effectiveLineWidth * this.effectiveVisitedScale;
  }

  protected _newDatapointView(seriesView: PointSeriesView) {
    return new LineSection(seriesView);
  }

  get model() {
    return this.paraview.paraState.comboModel ?? this.paraview.paraState.model!;
  }

  protected _newSeriesView(seriesKey: string) {
    return new LineSeriesView(this, seriesKey);
  }

  pointerMove(): void {
    // No popups or crosshair while something is dragged (BaseView._startDrag())
    if (this.paraview.paraState.dragPointerId !== null) return;
    const coords = this.paraview.paraState.pointerCoords;
    if (this.paraview.paraState.config.chart.isShowPopups
      // Popups on hover? (one shared check: popup_activation.ts)
      && popupsOn(this.paraview.paraState.config, 'onHover')
      && !this.paraview.paraState.config.ui.isTourGuideEnabled
    ) {
      if (coords.x > 0 && coords.x < this.width && coords.y > 0 && coords.y < this.height) {
        let points = this.datapointViews
        let distances = points.map((dp, i) => [Number(Math.abs((dp.x - coords.x) ** 2)), i]).sort((a, b) => a[0] - b[0])
        let nearestPoint = points[distances[0][1]]
        if (nearestPoint.cousins.length > 0) {
          nearestPoint = nearestPoint.withCousins.sort((a, b) => Math.abs(a.y - coords.y) - Math.abs(b.y - coords.y))[0]
        }
        // Replace the hover popup with the nearest point's. This cleared
        // every popup before (keyboard, selection and annotation popups
        // too, until the next render rebuilt them); only hover's are its own.
        this.paraview.paraState.popupStore.clear('hover')
        nearestPoint.addDatapointPopup()
      }
    }
    super.pointerMove()
  }
}

/**
 *
 */
export class LineSeriesView extends PointSeriesView {
  declare readonly chart: LinePlotView;

  get modelIndex() {
    // Used by datapoint views to extract the correct ID from the JIM
    // (series views may reorder their children)
    return this.chart.model.seriesKeys.indexOf(this.seriesKey);
  }

  get seriesProps(): SeriesProperties {
    const props = this.paraview.paraState.comboModel
      ? this.paraview.paraState.comboSeriesProperties
      : this.paraview.paraState.seriesProperties;
    return props.properties(this.seriesKey);
  }
}

/**
 * A visual indicator of a line chart datapoint, plus line segments
 * drawn halfway to its neighbors.
 */
export class LineSection extends PointDatapointView {
  declare readonly chart: LinePlotView;

  protected _prevMidX?: number;
  protected _prevMidY?: number;
  protected _nextMidX?: number;
  protected _nextMidY?: number;

  // get height() {
  //   // apparently this can get called before the shape is created
  //   return bboxOfBboxes(...this._shapes.map(shape => shape.bbox)).height ?? 0;
  // }

  // get left() {
  //   return this._shape!.left;
  // }

  // get right() {
  //   return this._shape!.right;
  // }

  // get top() {
  //   return this._shape!.top;
  // }

  // get bottom() {
  //   return this._shape!.bottom;
  // }

  get datasetIndex(): number {
    return this.paraview.paraState.comboModel
      ? 1
      : 0;
  }

  protected get _axisDivisions() {
    return this.paraview.paraState.comboModel
      ? this.chart.model.series[0].length
      : this.chart.model.series[0].length - 1;
  }

  get seriesProps(): SeriesProperties {
    const props = this.paraview.paraState.comboModel
      ? this.paraview.paraState.comboSeriesProperties
      : this.paraview.paraState.seriesProperties;
    return props.properties(this.seriesKey);
  }

  get outerBbox() {
    const shapeOuters = this._shapes.map(shape => shape.outerBbox);
    return this._symbol
      ? bboxOfBboxes(...shapeOuters, this._symbol!.outerBbox)
      : bboxOfBboxes(...shapeOuters);
  }

  computeX() {
    return this.paraview.paraState.comboModel
      ? (this.width * this.index + this.width / 2)
      : (this.width * this.index);
  }

  completeLayout() {
    // find midpoint between values for next and previous, draw line as 2 segments

    // find midpoint between values for this and previous
    if (this.index) {
      this._computePrev();
    }

    // find midpoint between values for this and next
    if (this.index < this.chart.paraview.paraState.model!.series[0].length - 1) {
      this._computeNext();
    }

    // calculate centroid for scale transforms
    this._computeCentroid();

    // create shape and symbol
    super.completeLayout();
  }

  protected _computePrev() {
    this._prevMidX = -this.width / 2; // - 0.1;
    this._prevMidY = (this._prev!.y - this.y) / 2;
  }

  protected _computeNext() {
    this._nextMidX = this.width / 2; // + 0.1;
    this._nextMidY = (this._next!.y - this.y) / 2;
  }

  protected _computeCentroid() {
    const symWidth = this._symbol?.width ?? 0;
    const symHeight = this._symbol?.height ?? 0;
    let centroidX = '50%';
    if (!this._prevMidX) {
      centroidX = `${symWidth / 2}px`;
    } else if (!this._nextMidX) {
      centroidX = `calc(100% - ${symWidth / 2}px)`;
    }

    let centroidY = '50%';
    if (!this._prevMidY && this._nextMidY) {
      centroidY = (this._y > this._nextMidY)
        ? `calc(100% - ${symHeight / 2}px)`
        : `${symHeight / 2}px`;
    } else if (!this._nextMidY && this._prevMidY) {
      centroidY = (this._y > this._prevMidY)
        ? `calc(100% - ${symHeight / 2}px)`
        : `${symHeight / 2}px`;
    } else if (this._nextMidY && this._prevMidY) {
      // NB: layoutSymbol() hasn't been called yet, so we can't refer,
      // directly or indirectly, to the symbol's location
      const symTop = this._y - symHeight / 2;
      const symBot = this._y + symHeight / 2;
      // NB: Strokes aren't taken into account here when computing the
      // element size, I think because we're using box-sizing: content-box.
      if (symBot > this._nextMidY && symBot > this._prevMidY) {
        centroidY = `calc(100% - ${symHeight / 2}px)`;
      } else if (symTop < this._nextMidY && symTop < this._prevMidY) {
        centroidY = `${symHeight / 2}px`;
      } else {
        centroidY = `${this._y - Math.min(this._prevMidY, this._nextMidY)}px`;
      }
    }
    this.centroid = `${centroidX} ${centroidY}`;
  }

  protected get _points(): Vec2[] {
    if (this._prevMidY !== undefined && this._nextMidY !== undefined) {
      return [
        new Vec2(this._prevMidX!, this._prevMidY),
        new Vec2(),
        new Vec2(this._nextMidX!, this._nextMidY)
      ];
    } else if (this._prevMidY === undefined && this._nextMidY !== undefined) {
      return [
        new Vec2(),
        new Vec2(this._nextMidX!, this._nextMidY)
      ];
    } else if (this._prevMidY !== undefined && this._nextMidY === undefined) {
      return [
        new Vec2(this._prevMidX!, this._prevMidY),
        new Vec2()
      ];
    } else {
      // default case assumes there's only 1 datapoint (no lines on either side)
      return [
        new Vec2()
      ];
    }
  }

  get classInfo() {
    return {
      'data-line': true,
      ...super.classInfo
    };
  }

  protected _shapeStyleInfo(shapeIndex: number): StyleInfo {
    if (this.paraview.paraState.chartInfo.navMap!.cursor!.isNodeType('sequence')) {
      const node = this.paraview.paraState.chartInfo.navMap!.cursor;
      if ((this.index === node.options.start && this.index && !shapeIndex)
        || (this.index === node.options.end - 1 && shapeIndex)) {
        return {
          fill: this._parent.styleInfo.fill,
          stroke: this._parent.styleInfo.stroke,
          // An uncertain leg has a width of its own (uncertain_line.ts)
          ...(this._shapes[shapeIndex] as LinePath).options.lineStroke?.width ? {}
            : { strokeWidth: this._parent.styleInfo.strokeWidth }
        };
      }
    }
    return super._shapeStyleInfo(shapeIndex);
  }

  // The status of the line to the point before, or after
  protected _legStatus(side: 'left' | 'right'): PointStatus {
    return lineStatus(this._status, this._neighbor(side)?._status ?? 'observed');
  }

  protected _neighbor(side: 'left' | 'right') {
    return (side === 'left' ? this._prev : this._next) as LineSection | null;
  }

  // How to draw the line to the point before, or after
  protected _legOptions(side: 'left' | 'right', points: Vec2[], name: string) {
    const config = this.paraview.paraState.config;
    const status = this._legStatus(side);
    const half: LineHalf = side === 'left' ? 'second' : 'first';
    const { style, stroke } = status !== 'observed'
      ? uncertainLine(config, this.chart.effectiveLineWidth, points[1].subtract(points[0]).length(), status, half,
        // The later point's, so that both halves are the same
        Math.max(this._projectionStep, this._neighbor(side)?._projectionStep ?? 0))
      : { style: sketchStyle(config), stroke: undefined };
    return {
      points,
      // Each half wobbles on its own, but they all meet exactly. An uncertain
      // stretch wobbles more, so there the two halves are of the same line,
      // named for the point it starts from.
      sketch: !style ? undefined
        : status === 'observed' ? { style, key: `${this._id}/${name}` }
          : { style, key: `${this.seriesKey}/from/${side === 'left' ? this.index - 1 : this.index}`,
            half },
      lineStroke: stroke,
    };
  }

  protected _createShapes() {
    // If datapoints are laid out again after the initial layout,
    // we need to replace the original shape and symbol
    this._shapes.forEach(shape => {
      shape.remove();
    });
    this._shapes = [];
    const points = this._points;
    if (points.length === 3) {
      const slices = [points.slice(0, -1), points.slice(1)];
      // XXX We can't do this until the series analysis completes!
      // const seq = this.paraview.paraState.seriesAnalyses[this.seriesKey]?.sequences?.find(seqInfo =>
      //   seqInfo.start <= this.index && this.index < seqInfo.end);
      // if (seq) {
      //   if (this.index === seq.start) {
      //     slices.reverse();
      //   }
      // }
      this._shapes.push(
        new LinePath(this.paraview, {
          x: this._x,
          y: this._y,
          ...this._legOptions('left', slices[0], 'left'),
          isClip: true
        }),
        new LinePath(this.paraview, {
          x: this._x,
          y: this._y,
          ...this._legOptions('right', slices[1], 'right'),
          isClip: true
        })
      );
      this._shapes[0].classInfo = { 'leg-left': true };
      this._shapes[1].classInfo = { 'leg-right': true };
    } else if (points.length === 2) {
      this._shapes.push(
        new LinePath(this.paraview, {
          x: this._x,
          y: this._y,
          ...this._legOptions(this._prevMidY !== undefined ? 'left' : 'right', points, 'only'),
          isClip: true
        })
      );
      this._shapes[0].classInfo = this._prevMidY !== undefined
        ? { 'leg-left': true }
        : { 'leg-right': true };
    }
    this._shapes.forEach(shape => {
      (shape as LinePath).isClip = this.shouldClip;
    })
    super._createShapes();
  }
}


export class LinePath extends PathShape {
  render() {
    if (this.paraview.paraState.thresholds.length == 0) {
      return super.render();
    }
    const group = [] as ReturnType<typeof svg>[];
    const stroke = this.options.lineStroke;
    const sortedHorizThresholds = this.paraview.paraState.thresholds.filter(t => t.orientation == 'horiz').sort((a, b) => b.clipHeight - a.clipHeight);
    const sortedVertThresholds = this.paraview.paraState.thresholds.filter(t => t.orientation == 'vert').sort((a, b) => a.clipWidth - b.clipWidth);
    for (let i = 0; i < (sortedHorizThresholds.length + 1) * (sortedVertThresholds.length + 1); i++) {
      const altStyleInfo: Record<string, string> = {};
      const config = SettingsManager.getGroupLinkForInstance<MarkerConfig>('marker', this.paraview.paraState.config, `threshold-${i}`);
      if (config.isChangeThresholdHighlightColor) {
        altStyleInfo["stroke"] = "red";
        if (config.highlightColor !== '') {
          altStyleInfo["stroke"] = config.highlightColor;
        }
      }
      if (config.isMakeThresholdHighlightDashed) {
        altStyleInfo["stroke-dasharray"] = "9, 9";
      }
      group.push(svg`<path
        ${this._ref ? ref(this._ref) : undefined}
        id=${this._id || nothing}
        style=${styleMap(altStyleInfo)}
        class=${Object.keys(this._classInfo).length ? classMap(this._classInfo) : nothing}
        role=${this._role || nothing}
        d=${this._pathD}
        stroke-width=${stroke?.width ?? nothing}
        stroke-dasharray=${stroke?.dashes?.map(size => fixed`${size}`).join(' ') ?? nothing}
        stroke-dashoffset=${stroke?.dashOffset === undefined ? nothing : fixed`${stroke.dashOffset}`}
        stroke-linecap=${stroke?.cap ?? nothing}
        clip-path=${`url(#marker-clip-${i})`}
      ></path>`);
    }
    return svg`<g
    clip-path=${`clip-path`}>
      ${group}
    </g>`;
  }
}
