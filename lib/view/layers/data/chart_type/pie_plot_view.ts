import { getLogger } from '@fizz/logger';
import { PastryPlotView, RadialSlice, type RadialDatapointParams } from './pastry_plot_view';
import { type SeriesView } from '../../../data/series';
import { SectorShape } from '../../../shape/sector';
import { sketchStyle } from '../../../sketch/sketch_style';
import { explodedSlices } from './exploded_slices';

export class PiePlotView extends PastryPlotView {

  protected _createSlice(seriesView: SeriesView, params: RadialDatapointParams): RadialSlice {
    return new PieSlice(seriesView, params);
  }

}

export class PieSlice extends RadialSlice {
  constructor(parent: SeriesView, params: RadialDatapointParams) {
    super(parent, params);
    this.log = getLogger("PieSlice");
    this._x = this.chart.cx;
    this._y = this.chart.cy;
    // const {x, y, className} = this._computeLabelOptions();
    // this._params.label.x = x;
    // this._params.label.y = y;
    // this._params.label.classList.push(className);
    // this._params.label.hidden = false;
    // this.append(this._params.label);
  }

  get width() {
    // XXX
    return 0;
  }

  get height() {
    // XXX
    return 0;
  }

  computeLocation(): void {
    if (this.paraview.paraState.config.animation.isAnimationEnabled) {
      this._centralAngle = this.chart.animateRevealComplete
        ? this._params.percentage*360
        : 0;
    } else {
      this._centralAngle = this._params.percentage*360;
    }
  }

  beginAnimStep(bezT: number, linearT: number): void {
    this._centralAngle = this._params.percentage*360*bezT;
    super.beginAnimStep(bezT, linearT);
  }

  protected _createShapes() {
    const isPattern = this.paraview.paraState.colors.palette.isPattern;
    this._shapes.forEach(shape => {
      shape.remove();
    });
    this._shapes = [];
    const style = sketchStyle(this.paraview.paraState.config);
    const colorIndex = this.colorIndex % this.paraview.paraState.colors.numSeriesColors;
    const slice = new SectorShape(this.paraview, {
      x: this._x,
      y: this._y,
      r: this.chart.radius,
      centralAngle: this._centralAngle,
      orientationAngle: this._params.accum*360,
      orientationAngleOffset: this.chart.config.orientationAngleOffset,
      annularThickness: this.chart.config.annularThickness,
      isPattern: isPattern ? true : false,
      sketch: style ? { style, key: this._id, color: colorIndex } : undefined,
      // As .series-N has it (paraview.ts)
      sketchColor: `var(--color-palette-series-${colorIndex})`,
      pointerEnter: (e) => {
        this.shouldAddHoverPopup() ? this.addDatapointPopup() : undefined;
      },
      pointerMove: (e) => {
        this.shouldAddHoverPopup() ? this.movePopupAction() : undefined;
      },
      pointerLeave: (e) => {
        this.paraview.paraState.removePopup(this.id);
      },
    });
    this._shapes.push(slice);
    if (explodedSlices(this.chart.config.explode).includes(this.index)) {
      slice.loc = slice.loc.add(slice.orientationVector.multiplyScalar(this.chart.config.explodeDistance));
    }
    super._createShapes();
  }

  // protected _computeLabelOptions() {
  //   const r = this.chart.radius.outer;
  //   const sector = (this._children[0] as Sector);
  //   const centerAngle = sector.options.orientationAngle + sector.options.centralAngle/2;
  //   let className = 'radial_label';
  //   // if (centerAngle >= 0.05 && centerAngle <= 0.45) {
  //   //   className = 'radial_label_right';
  //   // } else if (centerAngle >= 0.55 && centerAngle <= 0.95) {
  //   //   className = 'radial_label_left';
  //   // }

  //   // this.log.info('LABEL OPTS', r, centerAngle, this.chart.cx, this.chart.cy, this._radians);

  //   return {
  //     x: this.chart.cx + r*Math.cos(centerAngle*Math.PI/180),
  //     y: this.chart.cy + r*Math.sin(centerAngle*Math.PI/180),
  //     className
  //   };
  // }

  get selectedMarker() {
    return new SectorShape(this.paraview, {
      x: this._x,
      y: this._y,
      r: this.chart.radius,
      centralAngle: this._params.percentage*360,
      orientationAngle: this._params.accum*360,
      orientationAngleOffset: this.chart.config.orientationAngleOffset,
      annularThickness: this.chart.config.annularThickness,
      fill: 'none',
      stroke: 'black',
      strokeWidth: 2
    });
  }
}