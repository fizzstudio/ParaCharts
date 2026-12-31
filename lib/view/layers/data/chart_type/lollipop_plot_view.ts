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

import { type StyleInfo } from 'lit/directives/style-map.js';
import { BarPlotView, Bar } from './bar_plot_view';
import { type PlaneSeriesView } from './plane_plot_view';
import { type BarStack } from '../../../../chart_types/bar_chart';
import { type ConfigSetting } from '../../../../config/config_types';
import { Vec2 } from '../../../../common/vector';
import { PathShape } from '../../../shape/path';
import { RectShape } from '../../../shape/rect';
import { lollipopGroupGap, lollipopHeadRadius, lollipopParts } from '../../../lollipop';
import { symbolTypeWithFill } from '../../../symbol_style';

/** Between a head and its value label, in pixels */
const LABEL_GAP = 4;

/**
 * Class for drawing lollipop charts. Lollipops are laid out as vertical bars,
 * and drawn as a line with the series' symbol at the value.
 * @public
 */
export class LollipopPlotView extends BarPlotView {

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

  get effectiveLineWidth(): number {
    return this.paraview.paraState.config.ui.isLowVisionModeEnabled
      ? this.lollipopConfig.lowVisionLineWidth
      : this.lollipopConfig.lineWidth;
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

  // Stacked, navigation starts at the top; side by side, at the left
  protected get _isSeriesReversed(): boolean {
    return this.lollipopConfig.stacking !== 'none';
  }
}

/**
 * A lollipop: a see-through area that takes the pointer, the line, and the
 * head (the datapoint's symbol).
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
    return lollipopHeadRadius(super._symbolRadius, this.chart.lollipopConfig.headScale,
      this.chart.effectiveLineWidth);
  }

  // A lollipop without its head is only a line, so the head always shows
  protected get _isSymbolShown(): boolean {
    return true;
  }

  protected get _parts() {
    const isHeadEmpty = symbolTypeWithFill(this.seriesProps.symbol,
      this.paraview.paraState.config.chart.symbolFill).endsWith('.empty');
    return lollipopParts({
      x: this._x, y: this._y, width: this._width, height: this._height, isNegative: this._isNegative,
    }, this._symbolRadius, isHeadEmpty);
  }

  get symbolX() {
    return this._parts.head.x;
  }

  get symbolY() {
    return this._parts.head.y;
  }

  // With the head, for the focus ring
  get outerBbox() {
    const { x, y, width, height } = this._parts.area;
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
      if (this._isNegative) {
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
    const { stem, area } = this._parts;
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
      new PathShape(this.paraview, {
        x: stem.x,
        y: stem.from,
        points: [new Vec2(), new Vec2(0, stem.to - stem.from)],
      }),
    ];
    this._shapes[0].classInfo = { 'lollipop-area': true };
    this._shapes[1].classInfo = { 'lollipop-stem': true };
    this._appendShapes();
  }

  // None of their own: the line takes its series' width, and the visited one
  // from ParaView's styles. With colorByDatapoint, a datapoint's own style
  // would be the width of a bar's outline.
  protected _shapeStyleInfo(_shapeIndex: number): StyleInfo {
    return {};
  }

  get selectedMarker() {
    const { x, y, width, height } = this._parts.area;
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
