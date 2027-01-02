/* ParaCharts: Axes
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

import { svg, type TemplateResult } from 'lit';
import { literal } from 'lit/static-html.js';
import { type Datatype } from '@fizz/dataframe';
import { type Facet } from '@fizz/chartsignal-internal';
import { Container, Padding, PaddingInput, View } from '../base_view';
import { ColumnLayout, FlexLayout, GridLayout, RowLayout, type Layout } from '../layout';
import { Label } from '../label';
import { type AxisLine, HorizAxisLine, VertAxisLine } from './axis_line';
import { type TickLabelTier, HorizTickLabelTier, VertTickLabelTier } from './tick_label_tier';
import { type TickStrip, HorizTickStrip, VertTickStrip } from './tick_strip';
import { isOverLabels, labelsNear } from './value_labels';
import { isGridlineDrawn } from './tick_indices';
import { datapointIdToCursor, type ParaState } from '../../state/parastate';
import { Popup } from '../popup';
import { type ViewContext } from '../view_context';
import { type AxisLabelTier, type PlaneChartInfo } from '../../chart_types';
import { type AxisHorizConfig, type AxisVertConfig } from '../../config/config_types';

export type AxisOrientation = 'horiz' | 'vert';
export type AxisCoord = 'x' | 'y';
export type OrthoAxis<T> = T extends 'horiz' ? 'vert' : 'horiz';

// The lowest opacity of the further of the two labels around a datapoint. It's
// meant to be too faint to compete with the nearer one, which is always solid,
// so it isn't held to a contrast ratio.
const FAINTEST_NEAR_LABEL = 0.2;

export class ChartTooDenseError extends Error {
  constructor(public readonly preferredWidth: number) {
    super();
  }
}

export class ChartTooWideError extends Error {
  constructor(public readonly preferredTickStep: number) {
    super();
  }
}

export abstract class Axis<T extends AxisOrientation> extends Container(View) {
  declare protected _parent: Layout;

  readonly datatype: Datatype;

  protected _layout!: FlexLayout;
  // protected _layout!: GridLayout;
  protected _titleText!: string;
  protected _axisTitle?: Label;
  protected _tickLabelTiers: TickLabelTier[] = [];
  protected _tickStrip: TickStrip | null = null;
  protected _axisLine!: AxisLine<T>;
  protected _tickLabelTierValues!: AxisLabelTier[];

  protected _paraState: ParaState;

  constructor(
    paraview: ViewContext,
    public readonly orientation: T,
    protected _facet: Facet,
    protected _chartInfo: PlaneChartInfo,
    _length: number,
    protected _isPrimary = true
  ) {
    super(paraview);
    this._paraState = this.paraview.paraState;

    // FIXME (@simonvarey): This is a temporary fix until we guarantee that plane charts
    //   have two axes
    // this._facet = docView.chartInfo.axisInfo!.getFacetForOrientation(this.orientation);
    //  ?? this._paraState.model!.getFacet(coord)!;
    this.datatype = this._facet.datatype;

    // this.orientationSettings = SettingsManager.getGroupLink<OrientedAxisSettings<T>>(
    //   `axis.${orientation}`, this._paraState.config
    // );
    // this._tickStep = this.config.ticks.step;
  }

  get coord() {
    const model = this._isPrimary ? this._paraState.model : this._paraState.comboModel;
    return model!.facetKeys.find(key =>
      model!.getFacet(key) === this._facet) as AxisCoord;
  }

  protected _createId() {
    return `${this.orientation}-axis`;
  }

  isHoriz(): this is Axis<'horiz'> {
    return this.orientation === 'horiz';
  }

  isVert(): this is Axis<'vert'> {
    return this.orientation === 'vert';
  }

  get asHoriz(): Axis<'horiz'> {
    if (this.isHoriz()) {
      return this;
    }
    throw new Error('axis is not horizontal');
  }

  get asVert(): Axis<'vert'> {
    if (this.isVert()) {
      return this;
    }
    throw new Error('axis is not vertical');
  }

  get managedSettingKeys() {
    return [`axis.${this.coord}`];
  }

  abstract get config(): AxisHorizConfig | AxisVertConfig;

  get parent() {
    return this._parent;
  }

  set parent(parent: Layout) {
    super.parent = parent;
  }

  get tickLabelTiers(): readonly TickLabelTier[] {
    return this._tickLabelTiers;
  }

  get tickLabelTierValues() {
    return this._tickLabelTierValues;
  }

  get role() {
    return 'graphics-object';
  }

  get roleDescription() {
    return `${this.coord}-axis`;
  }

  get extraAttrs() {
    return [
      {
        attr: literal`data-axistype`,
        value: this.datatype
      }
    ];
  }

  get viewGroup() {
    return this._layout;
  }

  // get titleText() {
  //   return this._titleText;
  // }

  get layout() {
    return this._layout;
  }

  get tickStrip() {
    return this._tickStrip;
  }

  resize(width: number, height: number) {
    this._layout.resize(width, height);
    super.resize(width, height);
  }

  abstract get length(): number;

  protected _childDidResize(_kid: View) {
    this.updateSize();
  }

  // settingDidChange(path: string, _oldValue?: Setting, _newValue?: Setting): void {
  //   if (['axis.y.maxValue', 'axis.y.minValue'].includes(path)) {
  //     this._layout.clearChildren();
  //     this.createComponents();
  //     this.layoutComponents();
  //   }
  // }

  createComponents() {
    if (this.config.title.isDrawTitle && this._titleText) {
      this._createAxisTitle();
      this._appendTitle();
    }
    if (this.config.ticks.labels.isDrawTickLabels) {
      this._tickLabelTiers = this._createTickLabelTiers();
      this._appendTickLabelTiers();
    }
    this._tickStrip = this._createTickStrip();
    this._appendTickStrip();
    if (this.config.line.isDrawAxisLine && !this._isZeroLineInstead()) {
      this._createAxisLine();
      this._appendAxisLine();
    }
  }

  /**
   * Whether the other axis's zero line is drawn inside the plot, and this
   * axis's line is left out because of it (axis.isLineDrawnWithZeroLine). The
   * two are parallel, so the zero line has the gridline setting for this
   * axis's direction.
   */
  protected _isZeroLineInstead(): boolean {
    const { axis, grid } = this._paraState.config;
    const otherAxis = this.orientation === 'horiz' ? axis.vert : axis.horiz;
    const gridlines = this.orientation === 'horiz' ? grid.horizStrokeWidth : grid.vertStrokeWidth;
    return !axis.isLineDrawnWithZeroLine
      && otherAxis.isDrawAxis
      && grid.zeroLineEmphasis !== 'never'
      && isGridlineDrawn(gridlines)
      && this._chartInfo.isZeroAboveStart(this.coord === 'x' ? 'y' : 'x');
  }

  layoutComponents() {
    // uncomment if using flex layout
    this._layout.layoutViews();
  }

  protected _createAxisTitle() {
    this._axisTitle = new Label(this.paraview, {
      id: `axis-title-${this.orientation}`,
      text: this._titleText,
      classList: [`axis-title-${this.orientation}`],
      role: 'heading',
      angle: this._getAxisTitleAngle(),
      wrapWidth: this._height,
      //textAnchor: 'middle',
      pointerEnter: (e) => {
        this.shouldAddHoverPopup() ? this.addPopup() : undefined;
      },
      pointerMove: (e) => {
        this.shouldAddHoverPopup() ?
          this.addPopup(undefined, this.paraview.paraState.pointerCoords.x, this.paraview.paraState.pointerCoords.y + this.paraview.paraState.config.popup.margin)
          : undefined;
      },
      pointerLeave: (e) => {
        this.paraview.paraState.removePopup(this.id);
      }
    });
    this._axisTitle.padding = this._getAxisTitlePadding();
  }

  addPopup(text?: string, x?: number, y?: number) {
    this.paraview.paraState.removePopup(this.id);
    let datapointText = `${this._titleText}`
    let popup = new Popup(this.paraview,
      {
        text: text ?? datapointText,
        x: x ?? this.x,
        y: y ?? this.y,
        id: this.id,
        type: "vertAxis",
        fill: "hsl(0, 0%, 0%)"
      },
      {
        fill: "hsl(0, 0%, 100%)",
        shape: "boxWithArrow"
      })
    // A tooltip is a hover popup. add() replaces a popup with the same id,
    // so the removePopup() at the top no longer needs to remove anything;
    // it stays because it also asks for the redraw that shows this popup
    // (add() doesn't). It no longer removes someone else's popup when this
    // one isn't there yet, as it did on the first hover.
    this.paraview.paraState.popupStore.add('hover', popup)
    this._popup = popup;
  }

  protected abstract _appendTitle(): void;
  protected abstract _createTickLabelTiers(): TickLabelTier[];
  protected abstract _appendTickLabelTiers(): void;
  protected abstract _createTickStrip(): TickStrip;
  protected abstract _appendTickStrip(): void;
  protected abstract _createAxisLine(): void;
  protected abstract _appendAxisLine(): void;

  updateTickLabelIds() {
    for (const tier of this._tickLabelTiers) {
      tier.updateTickLabelIds();
    }
  }

  setAxisLabelText(text?: string) {
    this._titleText = text ?? this.config.title.text ?? '';
    if (this._axisTitle) {
      this._axisTitle.text = this._titleText;
    }
  }

  protected abstract _getAxisTitlePadding(): PaddingInput;

  protected _getAxisTitleAngle() {
    return 0;
  }

  addGridRules(length: number) {
    this._tickStrip?.addRules(length);
  }

  // nearLabels, and what it was worked out from: every label, tick mark, and
  // gridline asks for it at each render
  protected _near: { from: unknown[], labels: ReadonlyMap<number, number> } = { from: [], labels: new Map() };

  /**
   * With axis.isLabelShownNearDatapoint, the hidden labels to show near the
   * datapoint that the pointer is on, or else the visited ones, by index, and
   * their opacities (labelsNear())
   */
  get nearLabels(): ReadonlyMap<number, number> {
    const { config, activeInput, hoveredDatapoints, visitedDatapoints } = this._paraState;
    const isOn = config.axis.isLabelShownNearDatapoint && !config.crosshair.isShown
      && !!this._tickStrip?.hasHiddenLabels;
    const isPointed = activeInput === 'pointer' && hoveredDatapoints.length > 0;
    const ids = !isOn ? null : isPointed ? hoveredDatapoints : visitedDatapoints;
    // The labels are made again when the axis is resized
    const from = [ids, config.color.contrastLevel, this._tickLabelTiers[0]?.children[0]];
    if (from.some((value, i) => value !== this._near.from[i])) {
      this._near = {
        from,
        labels: ids ? this._labelsNear([...ids]) : new Map()
      };
    }
    return this._near.labels;
  }

  /**
   * With axis.valueLabels, the indices of the labels shown at rest: without
   * any that don't fit, which changes with the axis's size. Null if they all show.
   */
  get restingIndices(): readonly number[] | null {
    if (this._paraState.config.axis.valueLabels === 'all') return null;
    const tiers = this._tickLabelTiers;
    if (!tiers.length) return this._chartInfo.restingLabels(this.coord)?.indices ?? null;
    return tiers.some(tier => tier.restingIndices) ? tiers.flatMap(tier => tier.restingIndices ?? []) : null;
  }

  protected _labelsNear(datapointIds: string[]): Map<number, number> {
    const values = datapointIds.map(id => {
      const { seriesKey, index } = datapointIdToCursor(id);
      return this._chartInfo.valueOnAxis(seriesKey, index, this.coord);
    }).filter(value => value !== null);
    return labelsNear(values, this._chartInfo.valueAxisRange(this.coord), {
      resting: this.restingIndices!,
      isTooClose: (a, b) => this._tickLabelTiers.some(tier => tier.isTooClose(a, b)),
      // No fading at the highest contrast. (In forced colors, CSS stops it.)
      minOpacity: this._paraState.config.color.contrastLevel >= 1 ? 1 : FAINTEST_NEAR_LABEL
    });
  }

  /**
   * With axis.valueLabels, the id of the gridline, drawn or not, at the label
   * nearest `point`, if that's over this axis's labels; otherwise null.
   * @param point - in the document view's coordinates, as is `plot`
   */
  gridlineIdAt(point: { x: number, y: number }, plot: { x: number, y: number }): string | null {
    const strip = this._tickStrip;
    if (!strip?.hasHiddenLabels) return null;
    const sizes = [...this._tickLabelTiers, strip].map(view => this.isHoriz() ? view.paddedHeight : view.paddedWidth);
    const depth = sizes.reduce((sum, size) => sum + size, 0);
    const isOver = this.isHoriz()
      ? isOverLabels(point.y, this.y, this.height, depth, plot.y)
      : isOverLabels(point.x, this.x, this.width, depth, plot.x);
    return isOver ? strip.gridlineIdOfNearestLabel(this.isHoriz() ? point.x - plot.x : point.y - plot.y) : null;
  }
}

/**
 * A horizontal axis.
 * @internal
 */
export class HorizAxis extends Axis<'horiz'> {

  constructor(
    paraview: ViewContext,
    facet: Facet,
    chartInfo: PlaneChartInfo,
    length: number,
    isPrimary = true
  ) {
    super(paraview, 'horiz', facet, chartInfo, length, isPrimary);
    this._tickLabelTierValues = this._chartInfo.computeAxisLabelTiers(
      this.coord, this.config.isStaggerLabels);
    this._titleText = this.config.title.text ?? '';

    this._width = length;
    this._canWidthFlex = true;
    // this._layout = new GridLayout(this.paraview, {
    //   numCols: 1,
    //   rowAligns: 'end',
    //   colAligns: 'center',
    //   canWidthFlex: true,
    //   // width: this.docView.width,
    //   width: this.width,
    //   isAutoHeight: true
    // }, 'horiz-axis-layout');
    this._layout = new ColumnLayout(this.paraview, 0, 'center', 'horiz-axis-layout');
    this._layout.isBubbleSizeChange = true;
    this.append(this._layout);
  }

  get config(): AxisHorizConfig {
    return this.paraview.paraState.config.axis.horiz;
  }

  get length() {
    return this._width;
  }

  computeSize(): [number, number] {
    return [
      // uncomment if using flex layout
      this._width,
      //this._layout.width,
      this._layout.height
    ];
  }

  protected _appendTitle(): void {
    this._layout.append(this._axisTitle!);
  }

  protected _createTickLabelTiers() {
    return this._tickLabelTierValues.map((tier, i) =>
      new HorizTickLabelTier(
        this.paraview,
        this.config,
        {
          orientation: this.orientation,
          content: tier,
          index: i,
          length: this._width,
          // AT-RISK: axis.horiz.ticks.step (see _createTickStrip())
          step: this.config.ticks.step,
          numTicks: this._tickLabelTierValues[0].labels.length,
          isChartIntertick: this._chartInfo.isIntertick,
          datatype: this.datatype,
          isFacetIndep: this._facet.variableType === 'independent',
          resting: this._chartInfo.restingLabels(this.coord),
          gridlineIdOfLabel: index => this._tickStrip?.gridlineIdOfLabel(index),
          nearLabels: () => this.nearLabels
        },
        this._isPrimary
      ));
  }

  protected _appendTickLabelTiers() {
    this._tickLabelTiers.toReversed().forEach((tier, i) => {
      // this._layout.splitRowTop(0, 'end');
      this._layout.append(tier);
    });
  }

  protected _createTickStrip() {
    return new HorizTickStrip(this.paraview, this.config, 1, {
      orientation: this.orientation,
      coord: this.coord,
      length: this._width,
      // tickCount: this._labelInfo.labelTiers[0].length,
      tickCount: this._tickLabelTierValues[0].labels.length,
      isDrawOverhang: this.paraview.paraState.config.axis.vert.line.isDrawOverhang,
      // AT-RISK: axis.horiz.ticks.step. Nothing in ParaCharts sets it: it
      // defaults to 1, with no Control Panel control, no chart-type default,
      // and no demo, doc or test using it; only a page's config or the
      // Custom setting field can change it. The tick label tiers start from
      // it, then thin out numeric labels on their own (TickLabelTier.
      // _optimizeLabelSpacing()) without changing it, so ticks and labels
      // can step differently. And above 1, the tick spacing looks doubled
      // (see HorizTickStrip._computeInterval()). The same goes for
      // axis.vert.ticks.step.
      // REVIEW: is this setting needed? If so, what should it mean: a tick
      // on every nth label, matching the labels' own thinning? If not,
      // remove it (from axis/*/ticks/index.json and settings_ranges.ts).
      tickStep: this.config.ticks.step,
      orthoAxisPosition: this.paraview.paraState.config.axis.vert.position,
      // zeroIndex: this._labelInfo.labelTiers[0].findIndex(label => label === '0') - 1
      // The tick position of the '0' label. It was one less, the place in a
      // tick list that always skipped the origin; HorizTickStrip.addRules()
      // now matches by position, since the origin's tick is now kept
      zeroIndex: this._tickLabelTierValues[0].labels.findIndex(label => label === '0'),
      isChartIntertick: this._chartInfo.isIntertick,
      isFacetIndep: this._facet.variableType === 'independent',
      restingIndices: () => this.restingIndices,
      nearLabels: () => this.nearLabels,
      isPrimary: this._isPrimary
    },);
  }

  protected _appendTickStrip() {
    // this._layout.splitRowTop(0, 'end');
    this._layout.append(this._tickStrip!);
  }

  protected _createAxisLine() {
    this._axisLine = new HorizAxisLine(this, this._width);
  }

  protected _appendAxisLine() {
    // this._layout.splitRowTop(0, 'end');
    this._layout.append(this._axisLine);
  }

  protected _getAxisTitlePadding(): PaddingInput {
    return this.config.position === 'south'
      ? { top: this.config.title.gap }
      : { bottom: this.config.title.gap };
  }

  layoutComponents() {
    if (this._isPrimary) {
      this._layout.reverseChildren();
      this._layout.layoutViews();
    }
    super.layoutComponents();
  }

  renderHighlight(type: 'fg' | 'bg') {
    return svg`
      <rect
        x=${this.x - 20}
        y=${this.y - 5}
        width=${this.width + 40}
        height=${this.height + 10}
        class="view-highlight-${type}"
      ></rect>
    `;
  }
}

/**
 * A vertical axis.
 * @internal
 */
export class VertAxis extends Axis<'vert'> {

  constructor(
    paraview: ViewContext,
    facet: Facet,
    chartInfo: PlaneChartInfo,
    length: number,
    isPrimary = true
  ) {
    super(paraview, 'vert', facet, chartInfo, length, isPrimary);
    this._tickLabelTierValues = this._chartInfo.computeAxisLabelTiers(
      this.coord, this.config.isStaggerLabels);
    this._titleText = this.config.title.text ?? '';

    this._height = length;
    this._canHeightFlex = true;
    // this._layout = new GridLayout(this.paraview, {
    //   numCols: 1, // new cols will get added as needed
    //   rowAligns: 'center',
    //   colAligns: 'start',
    //   canHeightFlex: true,
    //   // height: this.docView.height,
    //   height: this.height,
    //   isAutoWidth: true,
    // }, 'vert-axis-layout');
    this._layout = new RowLayout(this.paraview, 0, 'center', 'vert-axis-layout');
    this._layout.isBubbleSizeChange = true;
    this.append(this._layout);
  }

  get config(): AxisVertConfig {
    return this.paraview.paraState.config.axis.vert;
  }

  get length() {
    return this._height;
  }

  computeSize(): [number, number] {
    return [
      this._layout.width,
      // this._layout.height
      this._height
    ];
  }

  protected _appendTitle(): void {
    this._layout.append(this._axisTitle!);
  }

  protected _createTickLabelTiers() {
    return this._tickLabelTierValues.map((tier, i) =>
      new VertTickLabelTier(
        this.paraview,
        this.config, {
        orientation: this.orientation,
        content: tier,
        index: i,
        length: this._height,
        step: this.config.ticks.step,
        numTicks: this._tickLabelTierValues[0].labels.length,
        isChartIntertick: this._chartInfo.isIntertick,
        datatype: this.datatype,
        isFacetIndep: this._facet.variableType === 'independent',
        resting: this._chartInfo.restingLabels(this.coord),
        gridlineIdOfLabel: index => this._tickStrip?.gridlineIdOfLabel(index),
          nearLabels: () => this.nearLabels
      },
        this._isPrimary
      ));
  }

  protected _appendTickLabelTiers() {
    this._tickLabelTiers.toReversed().forEach((tier, i) => {
      // this._layout.splitColumnRight(i, 0, 'start');
      // this._layout.append(tier, {
      //   x: i + 1,
      // });
      this._layout.append(tier);
    });
  }

  protected _createTickStrip() {
    return new VertTickStrip(this.paraview, this.config, 1, {
      orientation: this.orientation,
      coord: this.coord,
      length: this._height,
      // tickCount: this._labelInfo.labelTiers[0].length,
      tickCount: this._tickLabelTierValues[0].labels.length,
      isDrawOverhang: this.paraview.paraState.config.axis.horiz.line.isDrawOverhang,
      tickStep: this.config.ticks.step,
      orthoAxisPosition: this.paraview.paraState.config.axis.horiz.position,
      // XXX could be '0.0' or have a unit, etc.
      // zeroIndex: this._labelInfo.labelTiers[0].findIndex(label => label === '0')
      zeroIndex: this._tickLabelTierValues[0].labels.findIndex(label => label === '0'),
      isChartIntertick: this._chartInfo.isIntertick,
      isFacetIndep: this._facet.variableType === 'independent',
      restingIndices: () => this.restingIndices,
      nearLabels: () => this.nearLabels,
      isPrimary: this._isPrimary
    });
  }

  protected _appendTickStrip() {
    // this._layout.splitColumnRight(this._tickLabelTiers.length, 0, 'start');
    // this._layout.append(this._tickStrip!, {
    //   x: this._layout.numCols - 1,
    // });
    this._layout.append(this._tickStrip!);
  }

  protected _createAxisLine() {
    this._axisLine = new VertAxisLine(this, this._height);
  }

  protected _appendAxisLine() {
    // this._layout.splitColumnRight(this._tickLabelTiers.length + 1, 0, 'start');
    // this._layout.append(this._axisLine, {
    //   x: this._layout.numCols - 1,
    // });
    this._layout.append(this._axisLine);
  }

  protected _getAxisTitlePadding(): PaddingInput {
    return this._isPrimary
      ? { right: this.config.title.gap }
      : { left: this.config.title.gap };
  }

  tickLabelTotalWidth() {
    return this._tickLabelTiers
      .map(tier => tier.width)
      .reduce((a, b) => a + b, 0);
  }

  layoutComponents() {
    if (this._isPrimary) {
    } else {
      this._layout.reverseChildren();
    }
    super.layoutComponents();
  }

  protected _getAxisTitleAngle() {
    return this.config.position === 'east' ? 90 : -90;
  }

  renderHighlight(type: 'fg' | 'bg') {
    return svg`
      <rect
        x=${this.x - 5}
        y=${this.y - 10}
        width=${this.width + 10}
        height=${this.height + 20}
        class="view-highlight-${type}"
      ></rect>
    `;
  }
}
