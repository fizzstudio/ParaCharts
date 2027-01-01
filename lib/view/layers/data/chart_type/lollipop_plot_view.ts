/* ParaCharts: Lollipop Charts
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

import { svg, nothing } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap, type StyleInfo } from 'lit/directives/style-map.js';
import { BarPlotView, Bar } from './bar_plot_view';
import { type PlaneDatapointView, type PlaneSeriesView } from './plane_plot_view';
import { type BarStack } from '../../../../chart_types/bar_chart';
import { type ConfigSetting } from '../../../../config/config_types';
import { type LollipopChartInfo } from '../../../../chart_types/lollipop_chart';
import { fixed } from '../../../../common/utils';
import { Vec2 } from '../../../../common/vector';
import { PathShape } from '../../../shape/path';
import { RectShape } from '../../../shape/rect';
import {
  fitLollipop, lollipopGroupGap, lollipopHeadRadius, lollipopParts, sharedLineWidth, sharedSpan,
} from '../../../lollipop';
import { symbolTypeWithFill } from '../../../symbol_style';

/** Between a head and its value label, in pixels */
const LABEL_GAP = 4;

/**
 * Class for drawing lollipop charts. Lollipops are laid out as vertical bars,
 * and drawn as a line with the series' symbol at the value. With several
 * series, their heads share one line, unless type.lollipop.stacking says
 * otherwise.
 * @public
 */
export class LollipopPlotView extends BarPlotView {
  declare protected _chartInfo: LollipopChartInfo;

  get datapointViews() {
    return super.datapointViews as Lollipop[];
  }

  get isLineShared(): boolean {
    return this._chartInfo.isLineShared;
  }

  get lollipopConfig() {
    return this.paraview.paraState.config.type.lollipop;
  }

  protected _newDatapointView(seriesView: PlaneSeriesView, stack: BarStack) {
    return new Lollipop(seriesView, stack);
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting): void {
    // The heads' size can depend on the line's
    if (path === 'type.lollipop.lineWidth') {
      this.paraview.createDocumentView();
      this.paraview.requestUpdate();
    }
    super.settingDidChange(path, oldValue, newValue);
  }

  // The heads' radius and the lines' width, smaller where several series have
  // little room
  protected get _size() {
    const config = this.paraview.paraState.config;
    const lineWidth = config.ui.isLowVisionModeEnabled
      ? this.lollipopConfig.lowVisionLineWidth
      : this.lollipopConfig.lineWidth;
    const headRadius = lollipopHeadRadius(config.chart.symbolRadius, this.lollipopConfig.headScale, lineWidth);
    // (No room to go by before the layout)
    return this.paraview.paraState.model!.multi && this._numStacks
      ? fitLollipop(headRadius, lineWidth, this._stackWidth + this._availSpace / this._numStacks)
      : { headRadius, lineWidth };
  }

  get headRadius(): number {
    return this._size.headRadius;
  }

  get effectiveLineWidth(): number {
    const { lineWidth } = this._size;
    return this.isLineShared ? sharedLineWidth(lineWidth) : lineWidth;
  }

  get visitedStrokeWidth(): number {
    return this.effectiveLineWidth
      * (this.paraview.paraState.config.ui.isLowVisionModeEnabled ? 1 : this.lollipopConfig.lineHighlightScale);
  }

  updateSeriesStyle(styleInfo: StyleInfo) {
    super.updateSeriesStyle(styleInfo);
    styleInfo.strokeWidth = this.effectiveLineWidth;
  }

  get clusterGap(): number {
    return lollipopGroupGap(this._width, Object.keys(this._chartInfo.clusteredData).length,
      this._chartInfo.stacksPerCluster, super.clusterGap);
  }

  // Stacked, navigation starts at the top; otherwise with the first series
  protected get _isSeriesReversed(): boolean {
    return !['shared', 'none'].includes(this.lollipopConfig.stacking);
  }

  // On a shared line, the nearest head
  protected _stackedAtY(stacked: PlaneDatapointView[], y: number): PlaneDatapointView {
    return this.isLineShared
      ? stacked.toSorted((a, b) => Math.abs(a.symbolY - y) - Math.abs(b.symbolY - y))[0]
      : super._stackedAtY(stacked, y);
  }

  // All of the lines are behind all of the heads, so that no series' lines
  // cover another's heads. On a shared line, the visited heads are in front.
  content() {
    return svg`
      <g class=${classMap({ 'lollipop-stems': true, 'shared': this.isLineShared })} aria-hidden="true">
        ${this._chartLandingView.children.map(series => svg`
          <g
            class=${classMap(series.classInfo)}
            style=${styleMap(series.styleInfo)}
          >${(series.children as readonly Lollipop[]).map(lollipop => lollipop.renderStem())}</g>
        `)}
        ${this.isLineShared
          // Again on top, or the other series' lines would cover their color
          ? this.datapointViews.filter(lollipop => lollipop.isVisited).map(lollipop => lollipop.renderStem())
          : nothing}
      </g>
      ${super.content()}
      ${this.isLineShared
        ? svg`<g class="lollipop-front" aria-hidden="true">
            ${this.datapointViews.map(lollipop => lollipop.renderFrontHead())}
          </g>`
        : nothing}
    `;
  }
}

/**
 * A lollipop: a see-through area that takes the pointer, and the head (the
 * datapoint's symbol). LollipopPlotView draws its line, behind every head.
 */
export class Lollipop extends Bar {
  declare readonly chart: LollipopPlotView;

  constructor(seriesView: PlaneSeriesView, stack: BarStack) {
    super(seriesView, stack);
    this._isStyleEnabled = this.chart.lollipopConfig.colorByDatapoint;
  }

  get classInfo() {
    // Not a bar, whose class takes away its lines
    return { ...super.classInfo, 'bar': false, 'lollipop': true };
  }

  protected get _isNegative(): boolean {
    return this.datapoint.facetValueAsNumber('y')! < 0;
  }

  protected get _symbolRadius(): number {
    return this.chart.headRadius;
  }

  // A lollipop without its head is only a line, so the head always shows
  protected get _isSymbolShown(): boolean {
    return true;
  }

  protected get _stackIndex(): number {
    return this.chart.isLineShared ? 0 : super._stackIndex;
  }

  protected get _parts() {
    const isHeadEmpty = symbolTypeWithFill(this.seriesProps.symbol,
      this.paraview.paraState.config.chart.symbolFill).endsWith('.empty');
    return lollipopParts({
      x: this._x, y: this._y, width: this._width, height: this._height, isNegative: this._isNegative,
    }, this._symbolRadius, isHeadEmpty);
  }

  // Where the pointer is on this lollipop. On a shared line, that's only the
  // part nearest to its head.
  protected get _pointerArea() {
    const { area, head, stem } = this._parts;
    if (!this.chart.isLineShared) {
      return area;
    }
    const { top, bottom } = sharedSpan(head.y, this.cousins.map(cousin => cousin.symbolY),
      this._symbolRadius, stem.from);
    return { x: area.x, y: top, width: area.width, height: bottom - top };
  }

  // What the focus ring and the selection box go around: all of it, or only
  // the head on a shared line
  protected get _ownBox() {
    if (!this.chart.isLineShared) {
      return this._parts.area;
    }
    const { x, y } = this._parts.head;
    const radius = this._symbolRadius;
    return { x: x - radius, y: y - radius, width: radius * 2, height: radius * 2 };
  }

  get isVisited(): boolean {
    return this.paraview.paraState.isVisited(this.seriesKey, this.index);
  }

  /** The line, for LollipopPlotView, with this datapoint's own look */
  renderStem() {
    const { x, from, to } = this._parts.stem;
    return svg`
      <g class=${classMap(this.classInfo)}>
        <path class="lollipop-stem" d=${fixed`M${x},${from}V${to}`}></path>
      </g>`;
  }

  /** A copy of the head while it's visited, to go in front of the others */
  renderFrontHead() {
    if (!this.isVisited || !this._symbol) {
      return nothing;
    }
    const head = this._symbol.clone();
    head.scale = this.symbolScale;
    head.colorIndex = this._symbolColorIndex;
    return svg`<g class=${classMap(this.classInfo)}>${head.render()}</g>`;
  }

  get symbolX() {
    return this._parts.head.x;
  }

  get symbolY() {
    return this._parts.head.y;
  }

  get outerBbox() {
    const { x, y, width, height } = this._ownBox;
    return new DOMRect(x, y, width, height);
  }

  beginAnimStep(bezT: number, linearT: number): void {
    super.beginAnimStep(bezT, linearT);
    // Revealed from left to right, the heads start hidden (DataLayer), and
    // each shows once the reveal gets to it
    if (this.paraview.paraState.config.animation.animationType === 'xAxis') {
      this._baseSymbolScale = linearT * this.chart.width >= this.symbolX || linearT >= 1 ? 1 : 0;
    }
  }

  completeLayout() {
    super.completeLayout();
    // Beyond the head, since a line has no room for a label. Its color comes
    // from .lollipop-label (ParaView): a bar's is chosen to show on the bar.
    if (this._dataLabel) {
      const { head } = this._parts;
      const gap = this._symbolRadius + LABEL_GAP;
      this._dataLabel.styleInfo = {};
      if (this.chart.isLineShared) {
        // Beside it: there can be heads above and below
        this._dataLabel.left = head.x + gap;
        this._dataLabel.centerY = head.y;
      } else if (this._isNegative) {
        this._dataLabel.top = head.y + gap;
      } else {
        this._dataLabel.bottom = head.y - gap;
      }
    }
  }

  // Bars have no symbol, so back to the one every other datapoint has
  protected _createSymbol() {
    this._createSeriesSymbol();
  }

  protected _createShapes() {
    this._shapes.forEach(shape => {
      shape.remove();
    });
    const area = this._pointerArea;
    this._shapes = [
      // Not a RectShape, which the Pattern palette always fills
      new PathShape(this.paraview, {
        x: area.x,
        y: area.y,
        points: [
          new Vec2(), new Vec2(area.width, 0), new Vec2(area.width, area.height), new Vec2(0, area.height),
        ],
        pointerEnter: () => {
          if (this.shouldAddHoverPopup()) this.addDatapointPopup();
        },
        pointerMove: () => {
          if (this.shouldAddHoverPopup()) this.movePopupAction();
        },
        pointerLeave: () => {
          this.chart.removeDatapointPopup(this);
        },
      }),
    ];
    this._shapes[0].classInfo = { 'lollipop-area': true };
    this._appendShapes();
  }

  // The area has no style of its own: it's only for the pointer
  protected _shapeStyleInfo(_shapeIndex: number): StyleInfo {
    return {};
  }

  get selectedMarker() {
    const { x, y, width, height } = this._ownBox;
    return new RectShape(this.paraview, {
      width: width + 4,
      height: height + 4,
      x: x - 2,
      y: y - 2,
      fill: 'none',
      stroke: 'black',
      strokeWidth: 2,
      isClip: this.shouldClip
    });
  }
}
