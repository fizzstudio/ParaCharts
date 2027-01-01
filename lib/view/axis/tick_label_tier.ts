/* ParaCharts: Tick Label Tier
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

import { type TemplateResult } from 'lit';
import { Logger, getLogger } from '@fizz/logger';
import { Datatype, PlaneModel } from '@fizz/chartsignal-internal';
import { View, Container } from '../base_view';
import { type Layout } from '../layout/layout';
import { type AxisOrientation } from './axis';
import { Label } from '../label';
import { type ViewContext } from '../view_context';
import { Vec2 } from '../../common/vector';
import { Popup } from '../popup';
import { type AxisLabelTier } from '../../chart_types';
import { type AxisHorizConfig, type AxisVertConfig } from '../../config/config_types';
// The one check of popup.activation (see popup_activation.ts)
import { popupsOn } from '../popup_activation';
import { isApart, isLabelHidden, labelsThatFit, type LabelSpan, type RestingLabels } from './value_labels';

export interface TickLabelTierOptions {
  orientation: AxisOrientation;
  content: AxisLabelTier;
  index: number;
  length: number;
  step: number;
  // mainStep: number;
  numTicks: number;
  /** Whether the chart's datapoints fall on an x-axis tick or between them. */
  isChartIntertick: boolean;
  datatype: Datatype;
  isFacetIndep: boolean;
  /** The labels shown at rest (axis.valueLabels); null for all of them */
  resting: RestingLabels | null;
  /** The id of the gridline at a label, which marks the label as hovered too */
  gridlineIdOfLabel: (index: number) => string | undefined;
  /** The hidden labels shown near datapoints, by index, and their opacities (Axis.nearLabels) */
  nearLabels: () => ReadonlyMap<number, number>;
}

export class LabelOverlapError extends Error {}

/**
 * A single tier of tick labels.
 */
export abstract class TickLabelTier extends Container(View) {
  declare protected _parent: Layout;
  declare protected _children: Label[];

  /** Distance between label centers (or starts or ends) */
  protected _labelDistance!: number;
  protected _tickDistance!: number;
  /**
   * With axis.valueLabels, the indices of the labels shown at rest. The
   * others are made too, so that the axis keeps the room they need, but are
   * invisible (.hidden-at-rest) until hovered.
   */
  protected _restingIndices: readonly number[] | null = null;

  constructor(
    paraview: ViewContext,
    protected _axisSettings: AxisHorizConfig | AxisVertConfig,
    protected _options: TickLabelTierOptions,
    protected _axisIsPrimary: boolean
  ) {
    super(paraview);
    if (this._options.resting) {
      this._restingIndices = this._options.resting.indices;
      // Make every label: hidden ones don't crowd each other
      this._options.step = 1;
    }
    this._updateSizeFromLength(this._options.length);
    this.createTickLabels();
  }

  protected abstract _updateSizeFromLength(length: number): void;

  resize(width: number, height: number) {
    super.resize(width, height);
    this.createTickLabels();
  }

  protected abstract get _length(): number;

  get class() {
    return 'tick-label-tier';
  }

  get parent() {
    return this._parent;
  }

  set parent(parent: Layout) {
    super.parent = parent;
  }

  get tickInterval() {
    return this._labelDistance;
  }

  get options() {
    return this._options;
  }

  protected _createId(..._args: any[]): string {
    return `tick-label-tier-${this._options.orientation}-${this._options.index}`;
  }

  protected _maxLabelWidth() {
    if (!this._children.length) {
      return 0;
    }
    return Math.max(...this._children.map(kid => kid.paddedWidth ?? 0));
  }

  protected _maxLabelHeight() {
    if (!this._children.length) {
      return 0;
    }
    return Math.max(...this._children.map(kid => kid.paddedHeight ?? 0));
  }

  protected abstract get _labelWrapWidth(): number | undefined;

  createTickLabels(_checkLabels = true) {
    const n = (this._options.isChartIntertick && this._options.isFacetIndep)
      ? this._options.content.labels.length
      : this._options.content.labels.length - 1;
    this._labelDistance = this._length/(n/this._options.step);
    this._tickDistance = this._length/n;
    this.clearChildren();
    const tiers = this.paraview.paraState.model!.allFacetValues("x")!.map(box => box.raw);
    for (const [i, labelText] of this._options.content.labels.entries()) {
      if (i % this._options.step) {
        continue;
      }
      const label = new Label(this.paraview, {
        id: `tick-label-${this._options.orientation}-${i}`,
        classList: [
          'tick-label', `tick-label-${this._options.orientation}`,
          this._axisSettings.position as string],
        isHiddenNow: this._restingIndices ? () => this._isLabelHidden(i) : undefined,
        opacityNow: this._restingIndices ? () => this._labelOpacity(i) : undefined,
        role: 'axislabel',
        text: labelText,
        wrapWidth: this._labelWrapWidth,
        x: 0,
        y: 0,
        pointerEnter: (e) => {
          if (!labelText) return;
          this._hoverGridline(label, true);
          if (this._options.content.intervals) {
            this.paraview.paraState.highlightRange(
              this._options.content.intervals[i].start,
              this._options.content.intervals[i].end);
          }
          if (this.paraview.paraState.config.chart.isShowPopups
            // Popups on hover? (one shared check: popup_activation.ts)
            && popupsOn(this.paraview.paraState.config, 'onHover')
            && !this.paraview.paraState.config.ui.isTourGuideEnabled) {
              this.addPopup(labelText[0] == "Q" ? tiers[i] : labelText, i);
          }
        },
        pointerLeave: (e) => {
          if (!labelText) return;
          this._hoverGridline(label, false);
          if (this._options.content.intervals) {
            this.paraview.paraState.clearRangeHighlight(
              this._options.content.intervals[i].start,
              this._options.content.intervals[i].end);
          }
          if (this.paraview.paraState.config.chart.isShowPopups
            // Popups on hover? (one shared check: popup_activation.ts)
            && popupsOn(this.paraview.paraState.config, 'onHover')
            && !this.paraview.paraState.config.ui.isTourGuideEnabled) {
              this.paraview.paraState.removePopup(`${this.id}-${i}`);
          }
        }
      });
      this.append(label);
    }
  }

  addPopup(text: string, index: number): void{}

  /**
   * With axis.valueLabels, hides any label at rest that would touch another
   * (labelsThatFit()). It's used instead of _optimizeLabelSpacing(), which
   * keeps every nth label, and so could drop the highest or the middle one.
   */
  protected _fitRestingLabels() {
    const { indices, zeroIndex } = this._options.resting!;
    // A staggered tier has blanks where the other tier has labels
    const spans = indices
      .filter(i => this._options.content.labels[i])
      .map(index => this._labelSpan(index));
    this._restingIndices = labelsThatFit(spans, this._axisSettings.ticks.labels.gap, zeroIndex);
  }

  /** Where a label is along the axis */
  protected abstract _labelSpan(index: number): LabelSpan;

  /** With axis.valueLabels, the labels shown at rest, without any that don't fit; null if they all show */
  get restingIndices(): readonly number[] | null {
    return this._restingIndices;
  }

  /** Whether two labels, by index, are too close to show together */
  isTooClose(index: number, other: number): boolean {
    const { labels } = this._options.content;
    // A staggered tier's blanks don't need any room
    return !!labels[index] && !!labels[other]
      && !isApart(this._labelSpan(index), this._labelSpan(other), this._axisSettings.ticks.labels.gap);
  }

  protected _isHovered(index: number): boolean {
    return this.paraview.paraState.hoveredGridlines.includes(this._options.gridlineIdOfLabel(index) ?? '');
  }

  // With axis.valueLabels, asked at each render, since it follows the
  // hovered gridlines (ParaView.updatePlotGridlineHover()) and datapoints
  // (Axis.nearLabels)
  protected _isLabelHidden(index: number): boolean {
    const hovered = this.paraview.paraState.hoveredGridlines.length
      ? this._children.map((_, i) => i).filter(i => this._isHovered(i))
      : [];
    return isLabelHidden(index, this._restingIndices!, hovered, this._options.nearLabels(),
      (a, b) => this.isTooClose(a, b));
  }

  protected _labelOpacity(index: number): number | undefined {
    return this._isHovered(index) ? undefined : this._options.nearLabels().get(index);
  }

  // GRIDLINE HOVER: show the gridline at this label's place along the axis
  // at its hover width while the label is hovered (grid.horizStrokeWidth,
  // grid.vertStrokeWidth). The label and its axis's tick strip share their
  // coordinates along the axis (side by side in the axis's layout), so the
  // gridline is found by position (TickStrip.gridlineIdNear()).
  // (Not with axis.valueLabels, when the pointer's place along the axis does
  // this: Axis.gridlineIdAt().)
  protected _hoverGridline(label: Label, hovered: boolean) {
    if (this._options.resting) return;
    const documentView = this.paraview.documentView;
    const axis = this._options.orientation === 'horiz' ? documentView?.horizAxis : documentView?.vertAxis;
    const position = this._options.orientation === 'horiz' ? label.centerX : label.centerY;
    const id = axis?.tickStrip?.gridlineIdNear(position);
    if (id) {
      this.paraview.paraState.setGridlineHovered(id, hovered);
    }
  }

  updateTickLabelIds() {
    // const xSeries = todo().controller.model!.indepVar;
    // for (const [i, label] of this._children.entries()) {
    //   const id = this.axis.coord === 'x'
    //     ? todo().canvas.jimerator.modelSelectors[xSeries][i*this.axis.tickStep][0]
    //     : `tick-y-${utils.strToId(label.text)}`;
    //   this._children[i].id = id;
    // }
  }

   abstract _tickLabelX(index: number): number;

   abstract _tickLabelY(index: number): number;

}

/**
 * A horizontal tier of tick labels.
 */
export class HorizTickLabelTier extends TickLabelTier {
  constructor(
    paraview: ViewContext,
    axisSettings: AxisHorizConfig,
    options: TickLabelTierOptions,
    axisIsPrimary: boolean
  ) {
    super(paraview, axisSettings, options, axisIsPrimary);
    this.log = getLogger('HorizTickLabelTier');
    this._canWidthFlex = true;
    this.padding = {top: this._axisSettings.ticks.labels.offsetGap};
  }

  protected _updateSizeFromLength(length: number) {
    this._width = length;
  }

  protected get _length(): number {
    return this._width;
  }

  protected _labelSpan(index: number) {
    const { left, right } = this._children[index].bbox;
    return { index, start: left, end: right };
  }

  protected get _labelWrapWidth() {
    // With axis.valueLabels, the labels have more room than the distance
    // between ticks, since most are hidden
    return this._axisSettings.isWrapLabels && !this._options.resting ? this._labelDistance : undefined;
  }

  computeSize(): [number, number] {
    return [this._width, this._maxLabelHeight()];
  }

  _tickLabelX(index: number) {
    // Labels are positioned with respect to their anchors. So if
    // labels are center-anchored, the first and last labels will
    // hang off the start and end boundaries of the tier.
    // These "hanging off" bits won't contribute to the size of
    // the tier, to make it easier to align.
    const isXIntertick = this._options.isChartIntertick && this._options.isFacetIndep;
    let pos: number;
    if (this._options.index && this._options.datatype === 'date') {
      const intIdx = index*this._options.step;
      const intStart = this._length*this._options.content.intervals![intIdx].start;
      const intEnd = this._length*this._options.content.intervals![intIdx].end;
      pos = (intStart + intEnd)/2;
    } else {
      pos = this._labelDistance*index;
    }
    if (isXIntertick && (!this._options.index || this._options.datatype !== 'date')) {
      pos += (this._labelDistance/this._options.step)/2;
    }
    return (this._axisSettings.labelOrder === 'westToEast'
      ? pos
      : this._width - pos
    );
  }

   _tickLabelY(index: number) {
    // FIXME (@simonvarey): This is a temporary fix until we guarantee that plane charts
    //   have two axes
    //const facet = (this.paraview.paraState.model as PlaneModel).getAxisFacet(this._options.orientation)
    //   ?? this.paraview.paraState.model!.getFacet(this._options.orientation === 'horiz' ? 'x' : 'y')!;
    // const tickLen = facet!.variableType === 'independent'
    //   ? this.paraview.paraState.settings.axis.x.tick.length
    //   : this.paraview.paraState.settings.axis.y.tick.length;
    // Right-justify if west, left-justify if east;
    return this._axisSettings.position === 'north'
    ? this.height // - this._children[index].height
    : 0; //tickLen;
  }

  createTickLabels(checkLabels = true) {
    super.createTickLabels();
    this._children.forEach((kid, i) => {
      if (this.paraview.paraState.config.axis.horiz.ticks.labels.angle) {
        kid.angle = this._axisSettings.ticks.labels.angle;
      }
      if (kid.angle === 0) {
        kid.top = this._tickLabelY(i);
        kid.centerX = this._tickLabelX(i);
      } else if (kid.angle > 0) {
        kid.topLeft = new Vec2(this._tickLabelX(i), this._tickLabelY(i));
      } else {
        kid.topRight = new Vec2(this._tickLabelX(i), this._tickLabelY(i));
      }
    });
    this.updateSize();
    if (checkLabels) {
      if (this._options.resting) {
        this._fitRestingLabels();
        this.createTickLabels(false);
      } else if (this._options.datatype === 'string') {
        if (this._labelsDoOverlap() && !this._axisSettings.isStaggerLabels) {
          throw new LabelOverlapError();
        }
      } else {
        this._options.step = this._optimizeLabelSpacing();
        this.createTickLabels(false);
      }
    }
  }

  protected _labelsDoOverlap(): boolean {
    const bboxes = this._children.map(kid => kid.bbox);
    const gaps = bboxes.slice(1).map((bbox, i) => bbox.left - bboxes[i].right);
    return Math.round(Math.min(...gaps)) < this._axisSettings.ticks.labels.gap;
  }

  protected _optimizeLabelSpacing(): number {
    const origBboxes = this._children.map(kid => kid.bbox);
    let bboxes = [...origBboxes];
    const anchorOffsets = this._children.map(kid => kid.locOffset.x);

    let tickStep = this._options.step;
    let width = this._width;
    while (true) {
      const gaps = bboxes.slice(1).map((bbox, i) => bbox.left - bboxes[i].right);
      const minGap = Math.min(...gaps);
      // this.log.info('MINGAP', minGap, 'TICKSTEP', tickStep, 'WIDTH', width,
      //   `(WANTED: ${this.axis.orientationSettings.tick.tickLabel.gap})`
      // );
      if (Math.round(minGap) < this._axisSettings.ticks.labels.gap) {
        // if (width > 800 && this.axis.datatype !== 'string') {
        tickStep++;
        bboxes = origBboxes.filter((bbox, i) => i % tickStep === 0);
        const newLabelCount = Math.floor(this._options.content.labels.length/tickStep) + this._options.content.labels.length % tickStep;
        if (!newLabelCount) {
          throw new Error('tick labels will always overlap');
        }
        continue;
        // }
        // continue;
      }
      break;
    }
    return tickStep;
  }

  addPopup(text?: string, index?: number) {
    let datapointText = `no text detected`
    const regFactor = (this._options.content.labels.length % this.children.length == 0)
      ? this.children.length / this._options.content.labels.length
      : (this.children.length) / (this._options.content.labels.length + 1)
    let popup = new Popup(this.paraview,
      {
        text: text ?? datapointText,
        x: this._tickLabelX(index ?? 0) * regFactor,
        y: this.paraview.documentView?.chartLayers.height!,
        id: `${this.id}-${index}`,
        type: "horizTick",
        fill: "hsl(0, 0%, 0%)",
        inbounds: false
      },
      {
        fill: "hsl(0, 0%, 100%)",
        shape: "boxWithArrow"
      })
    // A tooltip is a hover popup (owners: popup_store.ts)
    this.paraview.paraState.popupStore.add('hover', popup)
  }
}

/**
 * A vertical tier of tick labels.
 */
export class VertTickLabelTier extends TickLabelTier {

  constructor(
    paraview: ViewContext,
    axisSettings: AxisVertConfig,
    options: TickLabelTierOptions,
    axisIsPrimary: boolean
  ) {
    super(paraview, axisSettings, options, axisIsPrimary);
    this._canHeightFlex = true;
    this.padding = {right: this._axisSettings.ticks.labels.offsetGap};
  }

  protected _updateSizeFromLength(length: number) {
    this._height = length;
  }

  protected get _length() {
    return this._height;
  }

  protected _labelSpan(index: number) {
    const { top, bottom } = this._children[index].bbox;
    return { index, start: top, end: bottom };
  }

  protected get _labelWrapWidth() {
    return undefined;
  }

  computeSize(): [number, number] {
    return [this._maxLabelWidth(), this._height];
  }

  _tickLabelX(index: number) {
    // Right-justify if primary, left-justify if secondary;
    return this._axisIsPrimary
      ? this.width //- this._children[index].width
      : 0;
  }

  _tickLabelY(index: number) {
    let pos = this._labelDistance*index;
    const y = (this._axisSettings.labelOrder === 'northToSouth'
        ? pos + this._tickDistance/2 + this._children[index].height/3
        : this.height - pos + this._children[index].height/3);
    return y;
  }

  // protected _tickLabelX(index: number) {
  //   const tickDelta = this._length/(this._numTicks - (this.axis.isInterval ? 0 : 1));
  //   const offset = this.axis.isInterval ? 2 : 1.5;
  //   let pos = this.tierIndex
  //     ? 4*tickDelta*index + offset*tickDelta
  //     : this._labelDistance*index; // + this._labelDistance/2;
  //   if (this.axis.isInterval && !this.tierIndex) {
  //     pos += (this._labelDistance/this._tickStep)/2;
  //   }
  //   return (this.axis.orientationSettings.labelOrder === 'westToEast'
  //     ? pos
  //     : this._width - pos
  //   );
  // }


  createTickLabels(checkLabels = true) {
    super.createTickLabels();
    // We need to compute the width before setting the label xs,
    // and we don't need the xs to compute the width
    this.updateSize(false);
    this._children.forEach((kid, i) => {
      if (this._axisIsPrimary) {
        kid.right = this._tickLabelX(i);
      } else {
        kid.left = this._tickLabelX(i);
      }
      kid.y = this._tickLabelY(i);
    });
    if (checkLabels) {
      if (this._options.resting) {
        this._fitRestingLabels();
      } else {
        this._options.step = this._optimizeLabelSpacing();
      }
      this.createTickLabels(false);
    }
  }

  protected _optimizeLabelSpacing(): number {
    const origBboxes = this._children.map(kid => kid.bbox);
    let bboxes = [...origBboxes];
    if (this._axisSettings.labelOrder === 'southToNorth') {
      bboxes.reverse();
    }
    let tickStep = this._options.step;
    while (true) {
      const gaps = bboxes.slice(1).map((bbox, i) => bbox.top - bboxes[i].bottom);
      const minGap = Math.min(...gaps);
      if (Math.round(minGap) < this._axisSettings.ticks.labels.gap) {
        tickStep++;
        bboxes = origBboxes.filter((bbox, i) => i % tickStep === 0);
        if (this._axisSettings.labelOrder === 'southToNorth') {
          bboxes.reverse();
        }
        const newLabelCount = Math.floor(this._options.content.labels.length/tickStep) + this._options.content.labels.length % tickStep;
        if (!newLabelCount) {
          throw new Error('tick labels will always overlap');
        }
        continue;
      }
      break;
    }
    return tickStep;
  }

  addPopup(text?: string, index?: number) {
    let datapointText = `no text detected`
    let popup = new Popup(this.paraview,
      {
        text: text ?? datapointText,
        x: this._tickLabelX(index ?? 0) + 15,
        y: this._tickLabelY(index ?? 0) + this.paraview.paraState.config.popup.margin - this.children[index ?? 0].height ,
        // The id the shared pointerLeave in TickLabelTier removes, as the
        // horizontal tier already does. It was `this.id`, so the removal
        // never found it; the popup only went away because the old
        // removePopup() then removed the last popup instead, usually this
        // one. Now that a missing id removes nothing, the ids must match.
        id: `${this.id}-${index}`,
        type: "vertTick",
        fill: "hsl(0, 0%, 0%)",
        inbounds: false
      },
      {
        fill: "hsl(0, 0%, 100%)",
        shape: "boxWithArrow"
      })
    // A tooltip is a hover popup (owners: popup_store.ts)
    this.paraview.paraState.popupStore.add('hover', popup)
  }
}
