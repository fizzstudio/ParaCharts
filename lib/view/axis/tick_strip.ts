/* ParaCharts: Ticks Strips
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

import { View, Container } from '../base_view';
import { type Layout } from '../layout';
import {
  type AxisCoord, type AxisOrientation,
} from './axis';

import { mapn } from '@fizz/chartsignal-internal';
import {
  horizTickIndices, horizTickXs, isEmphasizedZero, tickMarkStart, nearestIndex, isGridlineDrawn,
} from './tick_indices';
import { labelIndexAtTick, nearestTick } from './value_labels';

import { svg, type TemplateResult } from 'lit';
import { HorizGridLine, HorizTick, VertGridLine, VertTick } from './rule';
import { type ViewContext } from '../view_context';
import { HorizCardinalDirection, VertCardinalDirection } from '../../config/config_types';
import { AxisHorizConfig, AxisVertConfig } from '../../config/config_types';

export interface TickStripOptions {
  orientation: AxisOrientation;
  coord: AxisCoord;
  length: number;
  tickCount: number;
  // isInterval: boolean;
  isDrawOverhang: boolean; // the axis line draws the overhang, not us
  tickStep: number;
  orthoAxisPosition: VertCardinalDirection | HorizCardinalDirection;
  // The tick position of the '0' label, or -1. Horizontal strips match it
  // by tick position; vertical strips count from the far end.
  zeroIndex: number;
  isChartIntertick: boolean;
  isFacetIndep: boolean;
  /**
   * The labels shown at rest now (Axis.restingIndices), by index; null for all
   * of them. Asked at each render, since it follows the axis's size.
   */
  restingIndices: () => readonly number[] | null;
  /** The hidden labels shown near datapoints, by index, and their opacities (Axis.nearLabels) */
  nearLabels: () => ReadonlyMap<number, number>;
  /** Not a combo chart's second vertical axis */
  isPrimary: boolean;
}

/**
 * A strip of tick marks.
 */
export abstract class TickStrip extends Container(View) {
  declare protected _parent: Layout;

  protected _interval!: number;
  protected _indices: number[] = [];

  constructor(paraview: ViewContext,
    protected _axisSettings: AxisHorizConfig | AxisVertConfig,
    protected _majorModulus: number,
    protected _options: TickStripOptions
  ) {
    super(paraview);
    // XXX this results in creating the rules twice, which is harmless, but stupid
    this._updateSizeFromLength(this._options.length);
    this._computeInterval();
  }

  resize(width: number, height: number) {
    super.resize(width, height);
    this._computeInterval();
    this.clearChildren();
    this._createTicks();
  }

  protected _computeInterval() {
    const n = this._options.tickCount - 1;
    this._interval = this._length / (n / this._options.tickStep);
  }

  protected _addedToParent(): void {
    this._createTicks();
  }

  /**
   * Overridden by subclasses to set the appropriate size dimension from `length`.
   */
  protected _updateSizeFromLength(length: number) {
    this.updateSize();
  }

  protected abstract get _length(): number;

  protected _createId(..._args: any[]): string {
    return `${this._options.orientation}-axis-tick-strip`;
  }

  get parent() {
    return this._parent;
  }

  get class() {
    return 'tick-strip';
  }

  set parent(parent: Layout) {
    super.parent = parent;
  }

  protected abstract _createTicks(): void;
  abstract addRules(length: number): void;

  protected _gridLineId(index: number) {
    // A second axis has no gridlines, but its labels are hovered by these ids
    const axis = this._options.isPrimary ? this._options.coord : `secondary-${this._options.coord}`;
    return `gridline-${axis}-${index}`;
  }

  /** Whether any labels are hidden at rest (axis.valueLabels) */
  get hasHiddenLabels(): boolean {
    const resting = this._options.restingIndices();
    return !!resting && resting.length < this._options.tickCount;
  }

  /** The id of the gridline at a label, drawn or not */
  gridlineIdOfLabel(index: number): string {
    return this._gridLineId(labelIndexAtTick(index, this._options.tickCount, this._isInLabelOrder));
  }

  /**
   * The id of the gridline, drawn or not, at the label nearest `along`, a
   * place along the axis; null if that's past either end
   */
  gridlineIdOfNearestLabel(along: number): string | null {
    const position = nearestTick(along, this._length, this._options.tickCount, this._isFromEnd);
    return position < 0 ? null : this._gridLineId(position);
  }

  // Where each tick in _indices is along the axis, in the same order
  protected abstract get _rulePositions(): number[];

  // Whether tick positions count from the right or the bottom
  protected abstract get _isFromEnd(): boolean;

  // Whether tick positions count from the same end of the axis as its labels
  protected abstract get _isInLabelOrder(): boolean;

  // Whether the label at tick `position` is hidden at rest
  // (axis.valueLabels). Its gridline is hidden with it.
  protected _isLabelHidden(position: number): boolean {
    const resting = this._options.restingIndices();
    return !!resting && !resting.includes(labelIndexAtTick(position, this._options.tickCount, this._isInLabelOrder));
  }

  protected _nearOpacity(position: number): () => number | undefined {
    const index = labelIndexAtTick(position, this._options.tickCount, this._isInLabelOrder);
    return () => this._options.nearLabels().get(index);
  }

  // The tick mark too, unless axis.isTickHiddenWithLabel is off
  protected _isTickHidden(position: number): boolean {
    return this.paraview.paraState.config.axis.isTickHiddenWithLabel && this._isLabelHidden(position);
  }

  /**
   * The id of the gridline at `position` along the axis (in the strip's
   * coordinates, which its tick labels and the plot share), within
   * `maxDistance` (by default a quarter of the tick interval), or null. A
   * tick label hovered shows its gridline at its hover width this way;
   * labels between ticks (on bands, with ticks on the boundaries) are a half
   * interval from any, so find none. The pointer in the plot passes a few
   * pixels instead (ParaView.updatePlotGridlineHover()).
   */
  gridlineIdNear(position: number, maxDistance = this._interval / 4): string | null {
    const i = nearestIndex(this._rulePositions, position, maxDistance);
    return i < 0 ? null : this._gridLineId(this._indices[i]);
  }

}

/**
 * A horizontal strip of tick marks.
 */
export class HorizTickStrip extends TickStrip {
  protected _ruleXs: number[] = [];
  protected _ruleY = 0;

  constructor(paraview: ViewContext,
    _axisSettings: AxisHorizConfig,
    _majorModulus: number,
    _options: TickStripOptions,
  ) {
    super(paraview, _axisSettings, _majorModulus, _options);
    this._canWidthFlex = true;
  }

  // AT-RISK: axis.horiz.ticks.step (see HorizAxis._createTickStrip()).
  // REVIEW: above 1, this looks like it spaces ticks `step` times too far
  // apart: the interval here is already `step` positions wide, and
  // horizTickXs() multiplies it by each tick's position, which is itself a
  // multiple of `step` (horizTickIndices()). E.g. step 2: the tick at
  // position 2 lands where position 4 should be. Not checked in the browser;
  // the default step is 1, which is unaffected. VertTickStrip has the same
  // formula.
  protected _computeInterval() {
    const n = (this._options.isChartIntertick && this._options.isFacetIndep)
      ? this._options.tickCount
      : this._options.tickCount - 1;
    this._interval = this._length / (n / this._options.tickStep);
  }

  computeSize() {
    return [
      this._options.length,
      // NB! The grid lines DON'T COUNT toward the height!
      // The ticks, and the gap between them and the axis line
      this._axisSettings.ticks.length + this._axisSettings.ticks.offsetGap
    ] as [number, number];
  }

  protected get _length(): number {
    return this._width;
  }

  get ruleXs() {
    return this._ruleXs;
  }

  protected get _rulePositions() {
    return this._ruleXs;
  }

  // Ticks count from the vertical axis's side
  protected get _isFromEnd() {
    return this._options.orthoAxisPosition === 'east';
  }

  protected get _isInLabelOrder() {
    return !this._isFromEnd === (this._axisSettings.labelOrder === 'westToEast');
  }

  protected _updateSizeFromLength(length: number) {
    this._width = length;
    super._updateSizeFromLength(length);
  }

  // resize(width: number, height: number, interval: number) {
  //   this.width = width;
  //   this._gridLineLength = height;
  //   super.resize(width, height, interval);
  // }

  protected _createTicks() {
    if (!this._axisSettings.ticks.isDrawTicks) return;
    const isOrthoEast = this._options.orthoAxisPosition === 'east';
    let tickLength = this._axisSettings.ticks.length;
    // Between the axis line and the ticks' near ends
    const offsetGap = this._axisSettings.ticks.offsetGap;
    // _ruleY is where the axis is: where the gridlines start, and the
    // ticks, offsetGap further out (tickMarkStart())
    this._ruleY = 0;
    // REVIEW: axis.*.ticks.padding ("Padding around tick marks", default 3)
    // is used only here, for a horizontal axis on the north, where it puts
    // space between the ticks' far ends and the strip's top edge (the
    // labels' side); it does nothing for a south axis or either vertical
    // axis. Is it needed? If so, it should apply on every side, and its
    // description should say which space it is: it's easily confused with
    // ticks.offsetGap (axis line to ticks) and ticks.labels.offsetGap
    // (ticks to labels), which do apply everywhere. If not, remove it.
    // Also: the strip's height (computeSize()) doesn't include it, so on the
    // north the ticks may overlap the labels by that much; not checked.
    if (this._axisSettings.position === 'north') {
      this._ruleY = (this._axisSettings.ticks.isDrawTicks || this._options.isDrawOverhang)
        ? tickLength + offsetGap + this._axisSettings.ticks.padding
        : 0;
    }
    const isXIntertick = this._options.isChartIntertick && this._options.isFacetIndep;
    // Which positions get a tick, and where (horizTickIndices() and
    // horizTickXs(), tick_indices.ts): one per label, or per band, or per
    // boundary between bands, with the label's index
    this._indices = horizTickIndices({
      tickCount: this._options.tickCount,
      tickStep: this._options.tickStep,
      isXIntertick,
      isOnDatapoint: this._axisSettings.ticks.isOnDatapoint,
      isOrthoEast,
      isDrawOppositeLine: this.paraview.paraState.config.grid.isDrawVertAxisOppositeLine,
    });
    this._ruleXs = horizTickXs(this._indices, this._interval, this.width, isOrthoEast,
      this._axisSettings.ticks.isOnDatapoint && isXIntertick);
    this._indices.forEach((idx, i) => {
      const tick = new HorizTick(
        this._axisSettings.position as VertCardinalDirection,
        this.paraview, idx % this._majorModulus === 0, tickLength);
      tick.isHiddenAtRest = () => this._isTickHidden(idx);
      tick.gridlineId = this._gridLineId(idx);
      tick.nearOpacity = this._nearOpacity(idx);
      this.append(tick);
      this._children.at(-1)!.x = this._ruleXs[i];
      this._children.at(-1)!.y = tickMarkStart(this._ruleY, offsetGap,
        this._axisSettings.position === 'north');
      //this._children.at(-1)!.hidden = !this._axisSettings.ticks.isDrawTicks;
    });
  }

  addRules(length: number) {
    this._indices.forEach((idx, i) => {
      // Matched by tick position, not by place in _indices: the two differ
      // whenever a tick before it is left out (horizTickIndices()).
      // By grid.zeroLineEmphasis; by default only inside the plot, since
      // position 0 is on the vertical axis, whose line marks it
      // (isEmphasizedZero()). With ticks on bands, none is on the axis.
      const axisPosition = (this._axisSettings.ticks.isOnDatapoint
        && this._options.isChartIntertick && this._options.isFacetIndep) ? -1 : 0;
      const gridline = new HorizGridLine(
        this._axisSettings.position as VertCardinalDirection,
        this.paraview, undefined, length, isEmphasizedZero(idx, this._options.zeroIndex, axisPosition,
          this.paraview.paraState.config.grid.zeroLineEmphasis),
        this._gridLineId(idx), this._options.coord);
      gridline.isHiddenAtRest = () => this._isLabelHidden(idx);
      gridline.gridlineId = this._gridLineId(idx);
      gridline.nearOpacity = this._nearOpacity(idx);
      this.append(gridline);
      this._children.at(-1)!.x = this._ruleXs[i];
      this._children.at(-1)!.y = this._ruleY;
      // Off when both its widths are 0 (isGridlineDrawn())
      this._children.at(-1)!.hidden = !isGridlineDrawn(this.paraview.paraState.config.grid.vertStrokeWidth);
    });
  }
}

/**
 * A vertical strip of tick marks.
 */
export class VertTickStrip extends TickStrip {

  protected _ruleX = 0;
  protected _ruleYs: number[] = [];

  // _ruleYs is by tick index; _indices holds the indices drawn
  protected get _rulePositions() {
    return this._indices.map(i => this._ruleYs[i]);
  }

  // Ticks count from the top, unless the horizontal axis is there
  protected get _isFromEnd() {
    return this._options.orthoAxisPosition === 'north';
  }

  protected get _isInLabelOrder() {
    return this._isFromEnd === (this._axisSettings.labelOrder === 'southToNorth');
  }

  constructor(paraview: ViewContext,
    _axisSettings: AxisVertConfig,
    _majorModulus: number,
    _options: TickStripOptions
  ) {
    super(paraview, _axisSettings, _majorModulus, _options);
    this._canHeightFlex = true;
  }

  protected _computeInterval() {
    const n = (this._options.isChartIntertick && this._options.isFacetIndep)
      ? this._options.tickCount
      : this._options.tickCount - 1;
    this._interval = this._length / (n / this._options.tickStep);
  }

  computeSize() {
    return [
      // NB! The grid lines DON'T COUNT toward the width!
      // The ticks, and the gap between them and the axis line
      this._axisSettings.ticks.length + this._axisSettings.ticks.offsetGap,
      this._options.length
    ] as [number, number];
  }

  protected get _length(): number {
    return this._height;
  }

  protected _updateSizeFromLength(length: number) {
    this._height = length;
    super._updateSizeFromLength(length);
  }

  // protected _adjustToSizeConstraint() {
  //   this._gridLineLength = width;
  //   this.height = height;
  //   super.resize(width, height, interval);
  // }

  protected _createTicks() {
    if (!this._axisSettings.ticks.isDrawTicks) return;
    const isNorth = this._options.orthoAxisPosition === 'north';
    const tickLength = this._axisSettings.ticks.length;
    // Between the axis line and the ticks' near ends
    const offsetGap = this._axisSettings.ticks.offsetGap;
    // _ruleX is where the axis is: where the gridlines start, and the
    // ticks, offsetGap further out (tickMarkStart())
    this._ruleX = tickLength + offsetGap;
    const isXIntertick = this._options.isChartIntertick && this._options.isFacetIndep;
    this._indices = mapn(this._options.tickCount, i => i);
    if (!this.paraview.paraState.config.grid.isDrawHorizAxisOppositeLine) {
      this._indices = isNorth
        ? this._indices.slice(1)
        : this._indices.slice(0, -1);
    }
    if (this._axisSettings.position === 'east') {
      this._ruleX = 0;
    }
    const yOffset = (this._axisSettings.ticks.isOnDatapoint && isXIntertick)
      ? this._interval / 2
      : 0;
    this._ruleYs = this._indices.map(i => isNorth
      ? this.height - i * this._interval
      : i * this._interval + yOffset);
    this._indices.forEach(i => {
      const tick = new VertTick(
        this._axisSettings.position as HorizCardinalDirection,
        this.paraview, i % this._majorModulus === 0, tickLength);
      tick.isHiddenAtRest = () => this._isTickHidden(i);
      tick.gridlineId = this._gridLineId(i);
      tick.nearOpacity = this._nearOpacity(i);
      this.append(tick);
      this._children.at(-1)!.x = tickMarkStart(this._ruleX, offsetGap,
        this._axisSettings.position !== 'east');
      this._children.at(-1)!.y = this._ruleYs[i];
      //this._children.at(-1)!.hidden = !this._axisSettings.ticks.isDrawTicks;
    });
  }

  addRules(length: number) {
    this._indices.forEach(i => {
      const gridline = new VertGridLine(
        this._axisSettings.position as HorizCardinalDirection,
        // XXX don't use `plotWidth` here
        this.paraview, undefined, length,
        // By grid.zeroLineEmphasis; by default only inside the plot, since
        // the last position is on the horizontal axis (north or south),
        // whose line marks it (isEmphasizedZero()). The zero label counts
        // from the other end.
        isEmphasizedZero(i, this._options.zeroIndex < 0 ? -1 : this._indices.length - 1 - this._options.zeroIndex,
          this._options.tickCount - 1, this.paraview.paraState.config.grid.zeroLineEmphasis),
        this._gridLineId(i), this._options.coord);
      gridline.isHiddenAtRest = () => this._isLabelHidden(i);
      gridline.gridlineId = this._gridLineId(i);
      gridline.nearOpacity = this._nearOpacity(i);
      this.append(gridline);
      this._children.at(-1)!.x = this._ruleX;
      this._children.at(-1)!.y = this._ruleYs[i];
      // Off when both its widths are 0 (isGridlineDrawn())
      this._children.at(-1)!.hidden = !isGridlineDrawn(this.paraview.paraState.config.grid.horizStrokeWidth);
    });
  }
}
