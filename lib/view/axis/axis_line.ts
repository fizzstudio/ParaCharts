/* ParaCharts: Axis Lines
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

import { View } from '../base_view';
import { type Axis, type AxisOrientation } from './axis';
import { fixed } from '../../common/utils';
import { sketchLine, type SketchPoint } from '../sketch/sketch';
import { Kept } from '../sketch/sketch_paths';
import { axisSketchStyle } from '../sketch/sketch_style';

import { svg, nothing } from 'lit';
import { classMap } from 'lit/directives/class-map.js';

/**
 * An axis line.
 */
export abstract class AxisLine<T extends AxisOrientation> extends View {

  constructor(public readonly axis: Axis<T>, length: number) {
    super(axis.paraview);
    this.length = length;
    this._classInfo = {'axis-line': true};
  }

  get length() {
    return 0;
  }

  set length(length: number) {

  }

  protected _createId(..._args: any[]): string {
    return `${this.axis.orientation}-axis-line`;
  }

  /** Where the line starts and ends */
  protected abstract _ends(): [SketchPoint, SketchPoint];

  protected _sketchD = new Kept<string>();

  protected _lineD(): string {
    const [start, end] = this._ends();
    const style = axisSketchStyle(this.paraview.paraState.config);
    return style
      ? this._sketchD.get([start.x, start.y, end.x, end.y, this._id, ...Object.values(style)],
        () => sketchLine([start, end], style, this._id))
      : fixed`M${start.x},${start.y} L${end.x},${end.y}`;
  }

  render() {
    const transform = fixed`translate(${this._x},${this._y})`;
    return svg`
      <path
        transform=${this._x !== 0 || this._y !== 0 ? transform : nothing}
        id=${this._id}
        class=${classMap(this._classInfo)}
        d=${this._lineD()}
      ></path>
    `;
  }

}

/**
 * A horizontal axis line.
 */
export class HorizAxisLine extends AxisLine<'horiz'> {

  constructor(axis: Axis<'horiz'>, length: number) {
    super(axis, length);
    this._height = 0;
    this._canWidthFlex = true;
  }

  get length() {
    return this.width;
  }

  set length(length: number) {
    this.width = length;
    super.length = length;
  }

  protected _ends(): [SketchPoint, SketchPoint] {
    if (this.axis.config.line.isDrawOverhang) {
      // As far as the vertical axis's ticks reach, gap included
      const ticks = this.paraview.paraState.config.axis.vert.ticks;
      const tickLength = ticks.length + ticks.offsetGap;
      const x = this.paraview.paraState.config.axis.vert.position === 'west' ?
        -tickLength : 0;
      return [{ x, y: 0 }, { x: x + this.width + tickLength, y: 0 }];
    } else {
      return [{ x: 0, y: 0 }, { x: this.width, y: 0 }];
    }
  }

}

/**
 * A vertical axis line.
 */
export class VertAxisLine extends AxisLine<'vert'> {

  constructor(axis: Axis<'vert'>, length: number) {
    super(axis, length);
    this._width = 0;
    this._canHeightFlex = true;
  }

  get length() {
    return this.height;
  }

  set length(length: number) {
    this.height = length;
    super.length = length;
  }

  protected _ends(): [SketchPoint, SketchPoint] {
    if (this.axis.config.line.isDrawOverhang) {
      // As far as the horizontal axis's ticks reach, gap included
      const ticks = this.paraview.paraState.config.axis.horiz.ticks;
      const tickLength = ticks.length + ticks.offsetGap;
      const y = this.paraview.paraState.config.axis.horiz.position === 'north' ?
        -tickLength : 0;
      return [{ x: 0, y }, { x: 0, y: y + this.height + tickLength }];
    } else {
      return [{ x: 0, y: 0 }, { x: 0, y: this.height }];
    }
  }

}
