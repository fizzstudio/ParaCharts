import { ClassInfo } from 'lit/directives/class-map.js';
import { enumerate, formatBox } from '@fizz/chartsignal-internal';
import { type BaseChartInfo } from '../../../../chart_types';
import { type PastryChartInfo } from '../../../../chart_types/pastry_chart';
import { ConfigSetting, DeepReadonly } from '../../../../config/config_types';
import { Label, type LabelTextAnchor } from '../../../label';
import { type DataLayerContext } from '../../../view_context';
import { type Shape, SectorShape, PathShape } from '../../../shape';
import { Vec2 } from '../../../../common/vector';
import { bboxOppositeAnchor } from '../../../../common/utils';
import { SnapLocation, type BboxAnchorCorner } from '../../../base_view';
import { TypePastryConfig } from '../../../../config/config_types';
import { DataLayer } from '../data_layer';
import { SeriesView } from '../../../data/series';
import { DatapointView } from '../../../data/datapoint';
import { sketchStyle } from '../../../sketch/sketch_style';
import { explodedScale, explodedSlices } from './exploded_slices';
import { fitsInHole, movedContents, percentageText, sliceLabelText } from './pastry_labels';

export type ArcType = 'circle' | 'semicircle';

export abstract class PastryPlotView extends DataLayer {

  protected _cx!: number;
  protected _cy!: number;
  protected _radius!: number;
  protected _arcType: ArcType = 'circle';
  // start slices at 12 o'clock
  protected _startAngleOffset = -0.25;
  // values 0 to 1
  protected _arc = 1;
  // TODO: calculate radius_divisor based on longest label, for pie and donut
  protected _radiusDivisor = 2.3;

  protected _centerLabel: Label | null = null;

  constructor(
    paraview: DataLayerContext,
    width: number,
    height: number,
    index: number,
    chartInfo: BaseChartInfo
  ) {
    super(paraview, width, height, index, chartInfo);
  }

  protected _addedToParent() {
    super._addedToParent();
    //this.options = this.chart_obj.options[this.chart_type] || {};
    //if (!this.options.center_label) {
    // HACK: if center_label options not specified, add empty object to prevent errors on read
    //  this.options.center_label = {};
    //}
    //this.orientation = orientation;
    //this.title = title;
    //this.label = null;

    // const radius: Partial<RadiusSettings> = this._settings.radius ?? {};
    // radius.innerPercent ??= 0.6;

    this._resetRadius();

    if (this._arcType === 'semicircle') {
      this._arc = 0.5; // semicircle
      this._startAngleOffset = -0.25; // 9 o'clock
      // if y_offset not explicitly set in options, override default to set to vertical baseline, not vertically centered
      //      this.center_label.y_offset = this.options.center_label.y_offset ? this.options.center_label.y_offset : 0; // vertical baseline
    }

    // if (radius.outer === undefined) {
    //   let outerRadiusCalc = Math.min(this._height, this._width)/this._radiusDivisor;
    //   // for gauge charts that don't take up full height, move gauge down
    //   if (this._arc < 1) {
    //     outerRadiusCalc = Math.max(this._height, this._width)/this._radiusDivisor;
    //     radius.outer = outerRadiusCalc;
    //     this._cy = radius.outer;
    //   } else {
    //     radius.outer = outerRadiusCalc;
    //   }
    // }
    // if (radius.inner === undefined) {
    //   radius.inner = radius.outer*radius.innerPercent;
    // }
    // this._radius = radius as RadiusSettings;

    // for gauge charts that don't take up full height, move gauge down
    // if (this._arc < 1) {
    //   this._cy = this._radius.outer;
    // }

    // optional central label
    /*this.centerLabel = {
      label: null,
      label_pattern: this.options.center_label.label_pattern,
      is_render: this.options.center_label.is_render || false,
      value: null,
      value_index: this.options.center_label.value_index || 0,
      unit: null,
      subtext: this.options.center_label.subtext || null,
      class: null,
      x: 0,
      y: 0,
      y_offset: this.options.center_label.y_offset || 0.33,
      font_size_percent: this.options.center_label.font_size_percent || 0.8,
      unit_size_percent: this.options.center_label.unit_size_percent || 0.8
    };*/

    //this.label_font_size = chart_obj.options.axis.r.tick.font_size;
    //this.label_margin = chart_obj.options.axis.r.tick.margin;
  }

  // get radius() {
  //   return this._radius;
  // }

  get config() {
    return super.config as DeepReadonly<TypePastryConfig>;
  }

  get cx() {
    return this._cx;
  }

  get cy() {
    return this._cy;
  }

  get arcType() {
    return this._arcType;
  }

  get startAngleOffset() {
    return this._startAngleOffset;
  }

  get radius() {
    return this._radius;
  }

  /**
   * How far the exploded slices move out: explodeDistance on a pie that fills
   * the plot, and less on a smaller one, in proportion
   */
  get explodeDistance() {
    return this._fullRadius ? this.config.explodeDistance * this._radius / this._fullRadius : 0;
  }

  get chartInfo() {
    return super.chartInfo as PastryChartInfo;
  }

  get datapointViews() {
    return super.datapointViews as RadialSlice[];
  }

  protected _completeDatapointLayout(): void {
    super._completeDatapointLayout();
    this._createLabels();
  }

  protected _animStep(bezT: number, linearT: number): void {
    super._animStep(bezT, linearT);
    this._createLabels();
  }

  init() {
    super.init();
    this._resizeToFitLabels();
    this._createCenterLabel();
  }

  protected get _holeRadius() {
    return this.radius * (1 - this.config.annularThickness);
  }

  // The title in the center, wrapped to the hole; null if it doesn't fit
  protected _fittedCenterLabel(): Label | null {
    const label = new Label(this.paraview, {
      text: this.paraview.paraState.title,
      centerX: this._cx,
      centerY: this._cy,
      wrapWidth: 2 * this._holeRadius - this.config.centerLabelPadding * 2,
      id: 'center-label'
    });
    return fitsInHole(label.width, label.height, this._holeRadius) ? label : null;
  }

  // Laid out here, before init(), since the size of the hole depends on the
  // slices' labels
  isCenterTitleTooBig(): boolean {
    if (!this.chartInfo.hasCenterTitle) return false;
    this._layoutDatapoints();
    this._resizeToFitLabels();
    return !this._fittedCenterLabel();
  }

  // The title in the center, if that's where it goes
  protected _createCenterLabel() {
    this._centerLabel?.remove();
    this._centerLabel = this.chartInfo.hasCenterTitle ? this._fittedCenterLabel() : null;
    if (this._centerLabel) this.append(this._centerLabel);
    // const labels = this.datapointViews.map(dp => (dp as RadialSlice).categoryLabel!);
    // const minX = Math.min(...labels.map(label => label.left));
    // const maxX = Math.max(...labels.map(label => label.right));
    // this._width = maxX - minX;
    // this._parent.width = this._width;
    // if (minX < 0) {
    //   this.datapointViews.forEach(dp => {
    //     dp.x += -minX;
    //   });
    //   this._cx += -minX;
    // }
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting): void {

    // annularThickness: the ring's thickness changes the slices' shapes and
    // where inside labels fit, so it's laid out again like the rest
    const settings = ['explode', 'explodeDistance', 'orientationAngleOffset', 'insideLabels.contents', 'insideLabels.position',
      'outsideLabels.contents', 'outsideLabels.leaderStyle', 'annularThickness'];
    if (settings.map(s => `type.${this.paraview.paraState.type}.${s}`).includes(path)) {
      this._resetRadius();
      this._chartLandingView.clearChildren();
      this._layoutDatapoints();
      // Needed to replace existing node datapoint views
      // this._createNavMap();
      // XXX `_resizeToFitLabels()` will recreate the datapoints, which may
      // cause inside labels to move outside, potentially requiring a second
      // resize. We don't currently do that...
      this._resizeToFitLabels();
      // The hole may be another size
      this._createCenterLabel();
      // The title no longer fits there, or it didn't and now might: the
      // chart is built again, to put it in the right place
      if (this.chartInfo.wantsCenterTitle && !this._centerLabel) this.paraview.createDocumentView();
      this.paraview.requestUpdate();
    }

    super.settingDidChange(path, oldValue, newValue);
  }

  // The radius of a pie that fills the plot
  protected get _fullRadius() {
    return Math.min(this._height, this._width) / 2;
  }

  // As big as the plot allows, with room for the exploded slices. Labels may
  // make it smaller (_resizeToFitLabels()).
  protected _resetRadius() {
    this._radius = this._fullRadius * this._explodedScale();
    this._cx = this._width / 2;
    this._cy = this._height / 2;
  }

  // From the data, not the slices as drawn, which start at nothing if the
  // chart is animated
  protected _explodedScale(): number {
    const { explode, explodeDistance, orientationAngleOffset } = this.config;
    const values = this.paraview.paraState.model!.series[0].datapoints.map(dp => dp.facetValueNumericized('y')!);
    const total = values.reduce((a, b) => a + b, 0);
    if (!(total > 0)) return 1;
    const turn = 2 * Math.PI;
    const slices = explodedSlices(explode).filter(i => i < values.length).map(i => ({
      start: turn * (values.slice(0, i).reduce((a, b) => a + b, 0) / total - orientationAngleOffset / 360),
      sweep: turn * values[i] / total,
    }));
    return explodedScale(slices, this._fullRadius, explodeDistance, this._width, this._height);
  }

  protected _resizeToFitLabels() {
    while (true) {
      // NB: There may be outside labels even if they are disabled if
      // one or more inside labels was moved to the outside for space
      const labels = this.datapointViews
        .map(dp => dp.outsideLabel)
        .filter(label => label) as Label[];
      if (!labels.length) return;

      let minScale = 1;
      const minX = Math.min(...labels.map(label => label.paddedLeft));
      if (minX < 0) {
        const slice = this.datapointViews.find(slice => slice.outsideLabel?.paddedLeft === minX)!;
        const v = slice.shapes[0].arcCenter.subtract(slice.shapes[0].loc);
        const x = Math.abs(v.x);
        const scale = Math.max((x + minX) / x, 0.5);
        if (scale < minScale) {
          minScale = scale;
        }
      }
      const maxX = Math.max(...labels.map(label => label.paddedRight));
      if (maxX > this._width) {
        // Not every slice may have an outside label
        const slice = this.datapointViews.find(slice => slice.outsideLabel?.paddedRight === maxX)!;
        const v = slice.shapes[0].arcCenter.subtract(slice.shapes[0].loc);
        const x = Math.abs(v.x);
        const scale = Math.max((x - (maxX - this._width)) / x, 0.5);
        if (scale < minScale) {
          minScale = scale;
        }
      }
      const minY = Math.min(...labels.map(label => label.paddedTop));
      if (minY < 0) {
        const slice = this.datapointViews.find(slice => slice.outsideLabel?.paddedTop === minY)!;
        const v = slice.shapes[0].arcCenter.subtract(slice.shapes[0].loc);
        const y = Math.abs(v.y);
        const scale = Math.max((y + minY) / y, 0.5);
        if (scale < minScale) {
          minScale = scale;
        }
      }
      const maxY = Math.max(...labels.map(label => label.paddedBottom));
      if (maxY > this._height) {
        const slice = this.datapointViews.find(slice => slice.outsideLabel?.paddedBottom === maxY)!;
        const v = slice.shapes[0].arcCenter.subtract(slice.shapes[0].loc);
        const y = Math.abs(v.y);
        const scale = Math.max((y - (maxY - this._height)) / y, 0.5);
        if (scale < minScale) {
          minScale = scale;
        }
      }

      if (Math.round(minScale * 100) < 100) {
        this._radius *= minScale;
        this._chartLandingView.clearChildren();
        this._layoutDatapoints();
        //this._createNavMap();
      } else {
        break;
      }
    }
  }

  protected _createDatapoints() {
    const xs = this.paraview.paraState.model!.series[0].datapoints.map(dp =>
      formatBox(dp.facetBox('x')!, 'raw')
    );
    const ys = this.paraview.paraState.model!.series[0].datapoints.map(dp =>
      dp.facetValueNumericized('y')!);

    const totalValue = ys.reduce((a, b) => a + b, 0);
    const seriesView = new SeriesView(this, this.paraview.paraState.model!.seriesKeys[0], false);
    this._chartLandingView.append(seriesView);

    let accum = 0;
    for (const [category, i] of enumerate(xs)) {
      const value = ys.at(i)!;

      // modify percentage by arc degree, for circle fragments
      const percentage = this._arc * value / totalValue;
      // if (i) {
      //   accum += percentage;
      // }
      const datapointView = this._createSlice(seriesView, {
        value,
        category,
        seriesIdx: i,
        percentage,
        accum,
        numDatapoints: xs.length
      });
      seriesView.append(datapointView);
      accum += percentage;
    }
  }

  protected _createLabels() {
    const xs = this.paraview.paraState.model!.series[0].datapoints.map(dp =>
      formatBox(dp.facetBox('x')!, 'raw')
    );
    for (const [x, i] of enumerate(xs)) {
      const slice = this._chartLandingView.children[0].children[i] as RadialSlice;
      if (this.config.outsideLabels.contents) {
        slice.createOutsidelabel();
      }
      if (this.config.insideLabels.contents) {
        slice.createInsideLabel();
      }
      // Labels draw as children of the slice so the highlights layer can `use` them
    }
    // NB: There may be outside labels even if they are disabled if
    // one or more inside labels was moved to the outside for space
    const outsideLabels = this.datapointViews
      .map(dp => dp.outsideLabel)
      .filter(label => label) as Label[];
    if (!outsideLabels.length) return;
    this._resolveOutsideLabelCollisions();
  }

  protected _resolveOutsideLabelCollisions() {
    // Only slices that have outside labels
    const slices = this.datapointViews.filter(slice => slice.outsideLabel);
    // Sort slices according to label vertical location onscreen from lowest to highest
    slices.sort((a, b) => b.outsideLabel!.y - a.outsideLabel!.y);

    // const leaderLabelOffset = this.paraview.paraState.settings.chart.isDrawSymbols
    //   ? -this._chart.settings.seriesLabelPadding
    //   : 0;

    slices.slice(1).forEach((s, i) => {
      // Move each label up out of collision with the one onscreen below it.
      if (s.outsideLabel!.intersects(slices[i].outsideLabel!)) {
        const oldY = s.outsideLabel!.y;
        s.outsideLabel!.bottom = slices[i].outsideLabel!.top - this.config.outsideLabels.vertGap; // - s.categoryLabel!.height;
        const diff = s.outsideLabel!.y - oldY;
        s.adjustLeader(diff);
      }
    });

    // colliders.forEach(c => {
    //   // NB: this value already includes the series label padding
    //   c.label.x += (this._chart.settings.leaderLineLength + leaderLabelOffset);
    //   this.leaders.push(new LineLabelLeader(c.endpoint, c.label, this._chart));
    //   this.prepend(this.leaders.at(-1)!);
    // });
  }

  protected abstract _createSlice(seriesView: SeriesView, params: RadialDatapointParams): RadialSlice;

  focusRingShape(): Shape | null {
    const chartInfo = this.paraview.paraState.chartInfo;
    const cursor = chartInfo.navMap!.cursor;
    if (cursor!.isNodeType('datapoint')) {
      return this.datapointView(cursor.options.seriesKey, cursor.options.index)!.focusRingShape();
    }
    return null;
  }

}

export interface RadialDatapointParams {
  category: string;
  value: number;
  seriesIdx: number;
  percentage: number;
  accum: number;
  numDatapoints: number;
}

export abstract class RadialSlice extends DatapointView {
  declare readonly chart: PastryPlotView;
  declare protected _shapes: SectorShape[];

  protected _outsideLabel: Label | null = null;
  protected _insideLabel: Label | null = null;
  protected _leader: PathShape | null = null;
  protected _focusRingShape: SectorShape | null = null;
  protected _centralAngle = 0;

  constructor(parent: SeriesView, protected _params: RadialDatapointParams) {
    super(parent);
    this._isStyleEnabled = true;
  }

  get percentage() {
    return this._params.percentage;
  }

  get outsideLabel() {
    return this._outsideLabel;
  }

  get insideLabel() {
    return this._insideLabel;
  }

  get shapes() {
    return this._shapes;
  }

  get role() {
    return 'graphics-symbol';
  }

  get roleDescription() {
    return 'datapoint';
  }

  get classInfo() {
    const classInfo: ClassInfo = {
      ...super.classInfo,
      'pastry-slice': true,
      // bad workaround for the problem that, when a visited datapoint is recreated,
      // the store data cursor now has a ref to the old instance
      // visited: this.paraview.paraState.isVisited(this.seriesKey, this.index),
      // selected: this.paraview.paraState.isSelected(this.seriesKey, this.index)
    };
    return classInfo;
  }

  get styleInfo() {
    const style = super.styleInfo;
    delete style.strokeWidth;
    delete style.stroke;
    return style;
  }

  get x() {
    return super.x;
  }

  set x(x: number) {
    if (this._outsideLabel) {
      this._outsideLabel.x += x - this._x;
    }
    if (this._insideLabel) {
      this._insideLabel.x += x - this._x;
    }
    if (this._leader) {
      this._leader.x += x - this._x;
    }
    super.x = x;
  }

  get y() {
    return super.y;
  }

  set y(y: number) {
    if (this._outsideLabel) {
      this._outsideLabel.y += y - this._y;
    }
    if (this._insideLabel) {
      this._insideLabel.y += y - this._y;
    }
    if (this._leader) {
      this._leader.y += y - this._y;
    }
    super.y = y;
  }

  protected _createSymbol() {
  }

  get isPositionRight() {
    return this.shapes[0].arcCenter.x > this.chart.cx;
  }

  get isPositionBottom() {
    return this.shapes[0].arcCenter.y > this.chart.cy;
  }

  protected _createShapes(): void {
    const shape = this._shapes[0].clone();
    // The focus ring stays exact
    shape.sketch = null;
    const gap = this.paraview.paraState.config.ui.focusRingGap;
    const oldCentralAngle = shape.centralAngle;
    shape.centralAngle += 2 * gap * 360 / (2 * Math.PI * shape.r);
    shape.orientationAngle -= (shape.centralAngle - oldCentralAngle) / 2;
    if (shape.annularThickness! < 1) {
      shape.r += gap;
      // a0/r0 = A
      // r1 = r0 + D
      // a1 = a0 + D
      // A1 = (a0 + D)/(r0 + D)
      const a0 = shape.annularThickness! * shape.r;
      shape.annularThickness = (a0 + 2 * gap) / (shape.r + gap);
    } else {
      shape.scale = (shape.r + gap) / shape.r;
    }
    //shape.loc = shape.loc.add(shape.orientationVector.multiplyScalar(-gap));
    this._focusRingShape = shape;
    super._createShapes();
  }

  protected _labelContents(contentsSetting: string): string {
    return sliceLabelText(contentsSetting, {
      series: this.seriesKey,
      category: this._params.category,
      percentage: percentageText(this._params.percentage),
      value: `${this._params.value}`,
    });
  }

  createOutsidelabel(contents = '') {
    const sector = this.shapes[0];
    // Distance of label from chart circumference
    const arcDistVec = sector.orientationVector.multiplyScalar(
      this.chart.config.outsideLabels.arcGap);
    const { horizShift, horizPadding, leaderStyle } = this.chart.config.outsideLabels;
    // With no line to it, a label needs no room for one
    const hasLeader = leaderStyle !== 'none';
    let textAnchor: LabelTextAnchor = 'end';
    let bboxAnchor: BboxAnchorCorner = 'topLeft';
    let justify: SnapLocation = 'start';
    let leftPad = 0;
    let rightPad = 0;
    const loc = sector.arcCenter.add(arcDistVec);
    if (this.isPositionRight) {
      loc.x += hasLeader ? horizShift : 0;
      leftPad = hasLeader ? horizPadding : 0;
      textAnchor = 'start';
    } else {
      loc.x -= hasLeader ? horizShift : 0;
      rightPad = hasLeader ? horizPadding : 0;
      justify = 'end';
    }
    if (this.isPositionBottom) {
      bboxAnchor = textAnchor === ('start' as LabelTextAnchor) ? 'topLeft' : 'topRight';
    } else {
      bboxAnchor = textAnchor === ('start' as LabelTextAnchor) ? 'bottomLeft' : 'bottomRight';
    }
    this._outsideLabel?.remove();
    this._outsideLabel = new Label(this.paraview, {
      text: this._labelContents(contents || this.chart.config.outsideLabels.contents),
      id: this.id + '-rlb',
      classList: ['pastry-outside-label'],
      role: 'datapoint',
      [bboxAnchor]: loc,
      //textAnchor: textAnchor,
      justify
    });
    this._outsideLabel.padding = { left: leftPad, right: rightPad };
    this._leader?.remove();
    this._leader = hasLeader ? this._createOutsideLabelLeader() : null;
    if (this._leader) this.append(this._leader);
    this.append(this._outsideLabel);
  }

  protected _createOutsideLabelLeader() {
    const underlineStart = new Vec2(
      (this.isPositionRight
        ? this._outsideLabel!.paddedLeft
        : this._outsideLabel!.paddedRight),
      this.chart.config.outsideLabels.leaderStyle === 'direct'
        ? this._outsideLabel!.centerY
        : this._outsideLabel!.bottom
    ).addY(this.chart.config.outsideLabels.leaderStyle === 'underline'
      ? this.chart.config.outsideLabels.underlineGap
      : 0
    );
    const underlineSize = this.chart.config.outsideLabels.leaderStyle === 'direct'
      ? this.chart.config.outsideLabels.horizPadding
      : this._outsideLabel!.paddedWidth;
    const numColors = this.paraview.paraState.colors.numSeriesColors;
    const path = new PathShape(this.paraview, {
      points: [this.shapes[0].arcCenter, underlineStart, underlineStart.x > this._outsideLabel!.centerX
        ? underlineStart.subtractX(underlineSize)
        : underlineStart.addX(underlineSize)],
    });
    path.classInfo = {
      'pastry-outside-label-leader': true,
      [`series-${this.colorIndex % numColors}`]: true,
    };
    return path;
  }

  adjustLeader(diff: number) {
    if (!this._leader) return;
    this._leader.points = [
      this._leader.points[0],
      this._leader.points[1].addY(diff),
      this._leader.points[2].addY(diff)];
  }

  createInsideLabel() {
    const sector = this.shapes[0];
    let bboxAnchor: BboxAnchorCorner = 'topLeft';
    if (this.isPositionBottom) {
      bboxAnchor = this.isPositionRight ? 'topLeft' : 'topRight';
    } else {
      bboxAnchor = this.isPositionRight ? 'bottomLeft' : 'bottomRight';
    }
    this._insideLabel?.remove();
    // console.log('LABEL', this._labelContents(this.chart.settings.insideLabels.contents));
    this._insideLabel = new Label(this.paraview, {
      text: this._labelContents(this.chart.config.insideLabels.contents),
      id: this.id + '-ilb',
      classList: ['pastry-inside-label'],
      role: 'datapoint',
      [bboxOppositeAnchor(bboxAnchor)]: sector.loc.add(
        sector.orientationVector.multiplyScalar(
          this.chart.radius * this.chart.config.insideLabels.position)),
    });
    if (!Object.values(this._insideLabel.textCorners).every(point => sector.containsPoint(point))) {
      const { insideLabels, outsideLabels } = this.chart.config;
      const moved = movedContents(insideLabels.contents, outsideLabels.contents);
      if (this._outsideLabel && !moved) {
        // The outside label says it all already
      } else if (this._outsideLabel) {
        const oldBboxAnchor = this._outsideLabel[bboxAnchor];
        this._outsideLabel.text += `\n${this._labelContents(moved)}`;
        this._outsideLabel[bboxAnchor] = oldBboxAnchor;
        // the old leader is still appended to the datapoint!
        const oldLeader = this._leader;
        if (oldLeader) {
          this._leader = this._createOutsideLabelLeader();
          this.replaceChild(oldLeader, this._leader);
        }
      } else {
        this.createOutsidelabel(insideLabels.contents);
      }
      this._insideLabel = null;
    } else {
      // Over a solid slice, a color that contrasts with it. A sketched slice
      // is mostly background, so there the label keeps the chart's own text
      // color, with an outline in the background's to clear the lines.
      const { config, colors } = this.paraview.paraState;
      const style = colors.palette.isPattern ? null : sketchStyle(config);
      this._insideLabel.styleInfo = style && style.fillStyle !== 'solid'
        ? { stroke: 'var(--background-color)', strokeWidth: '5px', strokeLinejoin: 'round', paintOrder: 'stroke' }
        : { fill: colors.contrastValueAt(this.colorIndex) };
      this.append(this._insideLabel);
    }
  }

  focusRingShape() {
    return this._focusRingShape;
  }

}
