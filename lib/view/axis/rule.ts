/* ParaCharts: Rules Lines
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
import { type TickStrip } from './tick_strip';
import { type AxisCoord } from './axis';
import { fixed } from '../../common/utils';
import { parseStrokeWidths } from './tick_indices';
import { sketchLine } from '../sketch/sketch';
import { Kept } from '../sketch/sketch_paths';
import { axisSketchStyle } from '../sketch/sketch_style';
import { type VertCardinalDirection, type HorizCardinalDirection } from '../../config/config_types';

import { svg, nothing } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import { type ViewContext } from '../view_context';

type RuleOrientation = 'h' | 'v';

// The most a sketched gridline or tick may stray, in pixels, since values are
// read against them
const SKETCH_STRAY = 2;

/**
 * An axis rule line.
 */
export abstract class AxisRule extends View {

  declare protected _parent: TickStrip;
  protected _move?: string;
  protected _line?: string;
  /** How far the line is drawn, right or down (negative for left or up) */
  protected _drawnLength = 0;

  constructor(
    paraview: ViewContext,
    protected _major = true,
    length: number,
    protected _orientation: RuleOrientation,
    protected _isZero: boolean = false,
    id = '',
    protected _coord?: AxisCoord
  ) {
    super(paraview);
    this._id = id;
    this.length = length;
  }

  get parent() {
    return this._parent;
  }

  set parent(parent: TickStrip) {
    super.parent = parent;
  }

  get length() {
    return 0;
  }

  set length(length: number) {
    this.initLine(length);
  }

  get move() {
    if (this._move) {
      return this._move;
    }
    else {
      this._move = fixed`M${this._x},${this._y}`;
      return this._move;
    }
  }

  get line() {
    if (this._line) {
      return this._line;
    }
    else {
      const length = this._shouldNegateLength ? -this.length : this.length;
      this._line = this._orientation + fixed`${length}`;
      return this._line;
    }
  }

  protected initLine(length: number) {
    const l = this._shouldNegateLength ? -length : length;
    this._drawnLength = l;
    this._line = this._orientation + fixed`${l}`;
  }


  protected abstract get _shouldNegateLength(): boolean;

  // The path's stroke width: 1, or 3 in low-vision mode. Gridlines take
  // theirs from their grid setting (_gridStrokeWidth()).
  protected get _strokeWidth(): number {
    return this.paraview.paraState.config.ui.isLowVisionModeEnabled ? 3 : 1;
  }

  // A gridline's width from `setting` (grid.horizStrokeWidth or
  // grid.vertStrokeWidth): its hover width while it's hovered, its rest
  // width otherwise. Low-vision mode keeps them at least 3px. (The zero
  // line's CSS width, .grid-zero, wins over this.)
  protected _gridStrokeWidth(setting: string): number {
    const { rest, hover } = parseStrokeWidths(setting);
    const width = this.paraview.paraState.hoveredGridlines.includes(this._id) ? hover : rest;
    return this.paraview.paraState.config.ui.isLowVisionModeEnabled ? Math.max(3, width) : width;
  }

  protected _addedToParent() {
    // we can't set the actual size until we have a parent
    this.updateSize();
  }

  protected _sketchD = new Kept<string>();

  // The line's path: sketched if the chart is, by the axes' settings. It
  // starts and ends where the plain one does. Its name is its place in its
  // strip, not its id: a tick's id is a new one on every redraw, and would
  // change its wobble.
  protected _lineD(): string {
    const style = axisSketchStyle(this.paraview.paraState.config);
    if (!style) return this.move + ' ' + this.line;
    const start = { x: this._x, y: this._y };
    const length = this._drawnLength;
    const end = this._orientation === 'h' ? { x: start.x + length, y: start.y } : { x: start.x, y: start.y + length };
    const key = `rule-${this._orientation}/${this.index}`;
    return this._sketchD.get([start.x, start.y, end.x, end.y, key, ...Object.values(style)],
      () => sketchLine([start, end], style, key, SKETCH_STRAY));
  }

  content() {
    return svg`
      <path
        id=${this._id || nothing}
        class=${classMap(this.classInfo)}
        d=${this._lineD()}
        fill="none"
        stroke-width=${this._strokeWidth}
      ></path>
    `;
  }

}

/**
 * A tick mark for a horizontal axis (tick itself is vertical).
 */
export abstract class HorizRule extends AxisRule {

  /**
   * @param _pointsTo - The tick starts on the axis and points in this direction.
   * @param major
   */
  constructor(
    protected _pointsTo: VertCardinalDirection,
    paraview: ViewContext,
    major = true,
    length: number,
    darken: boolean = false,
    id = '',
    coord?: AxisCoord
  ) {
    super(paraview, major, length, 'v', darken, id, coord);
    this.initLine(length);
  }

  get length() {
    return this.height;
  }

  set length(length: number) {
    this.height = length;
    super.length = length;
  }

  computeSize() {
    return [
      0,
      // computeSize() initially gets called before the parent is set
      this.height
    ] as [number, number];
  }

}

/**
 * A tick mark for a vertical axis (tick itself is horizontal).
 */
export abstract class VertRule extends AxisRule {

  /**
   * @param _pointsTo - The tick starts on the axis and points in this direction.
   * @param major
   */
  constructor(
    protected _pointsTo: HorizCardinalDirection,
    paraview: ViewContext,
    major = true,
    length: number,
    darken: boolean = false,
    id = '',
    coord?: AxisCoord
  ) {
    super(paraview, major, length, 'h', darken, id, coord);
    this.initLine(length);
  }

  get length() {
    return this.width;
  }

  set length(length: number) {
    this.width = length;
    super.length = length;
  }

  computeSize() {
    return [
      // computeSize() initially gets called before the parent is set
      this.width,
      0
    ] as [number, number];
  }

}

/**
 * A tick mark for a horizontal axis (tick itself is vertical).
 */
export class HorizTick extends HorizRule {

  get classInfo() {
    return {
      'tick': true,
      'tick-horiz': true
    };
  }

  get length() {
    return this._major ? super.length : super.length / 2;
  }

  set length(length: number) {
    super.length = length;
  }

  protected get _shouldNegateLength(): boolean {
    return this._pointsTo === 'north';
  }

}

/**
 * A tick mark for a vertical axis (tick itself is horizontal).
 */
export class VertTick extends VertRule {

  get classInfo() {
    return {
      'tick': true,
      'tick-vert': true
    };
  }

  get length() {
    return this._major ? super.length : super.length / 2;
  }

  set length(length: number) {
    super.length = length;
  }

  protected get _shouldNegateLength(): boolean {
    return this._pointsTo === 'west';
  }

}

/**
 * A grid line for a horizontal axis (line itself is vertical)
 */
export class HorizGridLine extends HorizRule {

  get classInfo() {
    return {
      'grid': true,
      'grid-horiz': true,
      ...(this._coord ? { [`gridline-${this._coord}`]: true } : {}),
      'grid-zero': this._isZero
    };
  }

  protected get _shouldNegateLength(): boolean {
    return this._pointsTo === 'south';
  }

  // A vertical line, so grid.vertStrokeWidth
  protected get _strokeWidth(): number {
    return this._gridStrokeWidth(this.paraview.paraState.config.grid.vertStrokeWidth);
  }

}

/**
 * A grid line for a vertical axis (line itself is horizontal)
 */
export class VertGridLine extends VertRule {

  get classInfo() {
    return {
      'grid': true,
      'grid-vert': true,
      ...(this._coord ? { [`gridline-${this._coord}`]: true } : {}),
      'grid-zero': this._isZero
    };
  }

  protected get _shouldNegateLength(): boolean {
    return this._pointsTo === 'east';
  }

  // A horizontal line, so grid.horizStrokeWidth
  protected get _strokeWidth(): number {
    return this._gridStrokeWidth(this.paraview.paraState.config.grid.horizStrokeWidth);
  }

}
