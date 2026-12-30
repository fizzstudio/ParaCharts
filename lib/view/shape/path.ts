
import { fixed } from '../../common/utils';
import { type ViewContext } from '../view_context';
import { Shape, type ShapeOptions } from './shape';
import { Vec2 } from '../../common/vector';
import { sketchHalfLine, sketchLine } from '../sketch/sketch';
import type { ShapeSketch } from '../sketch/sketch_style';

import { svg, nothing } from 'lit';
import { StyleInfo, styleMap } from 'lit/directives/style-map.js';
import { classMap } from 'lit/directives/class-map.js';
import { ref } from 'lit/directives/ref.js';

/** How a path's line is drawn, where it's not as its group's is */
export interface LineStroke {
  width?: number;
  /** The lengths of the dashes and the gaps, in turn */
  dashes?: number[];
  dashOffset?: number;
  cap?: 'butt' | 'round';
}

export interface PathOptions extends ShapeOptions {
  points: Vec2[];
  pattern?: string;
  /** Draw it as if by hand: it wobbles between its points, but passes through them */
  sketch?: ShapeSketch;
  lineStroke?: LineStroke;
}

export class PathShape extends Shape {
  protected _points: Vec2[];
  protected pathStored?: string;

  constructor(paraview: ViewContext, public options: PathOptions) {
    super(paraview, options);
    this._points = options.points.map(p => p.clone());
  }

  protected get _options(): PathOptions {
    let options = super._options as PathOptions;
    options.points = this._points.map(p => p.clone());
    options.pattern = this.options.pattern;
    options.sketch = this.options.sketch;
    options.lineStroke = this.options.lineStroke;
    return options;
  }

  clone(): PathShape {
    return new PathShape(this.paraview, this._options);
  }

  get points() {
    return this._points.map(p => p.clone());
  }

  set points(points: Vec2[]) {
    this._points = points.map(p => p.clone());
  }

  get xs() {
    return this._points.map(point => point.x);
  }

  get ys() {
    return this._points.map(point => point.y);
  }

  get width() {
    return Math.max(...this.xs) - Math.min(...this.xs);
  }

  get height() {
    return Math.max(...this.ys) - Math.min(...this.ys);
  }

  get left() {
    return this._x + Math.min(...this.xs);
  }

  set left(left: number) {
    this._x += left - this.left;
  }

  get right() {
    return this._x + Math.max(...this.xs);
  }

  set right(right: number) {
    this._x += right - this.right;
  }

  get top() {
    return this._y + Math.min(...this.ys);
  }

  set top(top: number) {
    this._y += top - this.top;
  }

  get bottom() {
    return this._y + Math.max(...this.ys);
  }

  set bottom(bottom: number) {
    this._y += bottom - this.bottom;
  }

  protected get _pathD() {
    if (!this.pathStored) {
      const relPoints = this._points.map(p => p.add(this._loc));
      const sketch = this.options.sketch;
      if (sketch && relPoints.length > 1) {
        this.pathStored = sketch.half
          ? sketchHalfLine(relPoints[0], relPoints[1], sketch.half, sketch.style, sketch.key)
          : sketchLine(relPoints, sketch.style, sketch.key);
        return this.pathStored;
      }
      let d = fixed`M${relPoints[0].x},${relPoints[0].y}`;
      relPoints.slice(1).forEach(p => {
        d += fixed`L${p.x},${p.y}`;
      });
      this.pathStored = d;
    }
    return this.pathStored;
  }

  render() {
    if (this.options.pattern) {
      const patternFill = this.paraview.registerPattern(this.options.pattern);
      if (patternFill) {
        this._styleInfo.fill = patternFill;
      }
    }

    const stroke = this.options.lineStroke;
    return svg`
      <path
        ${this._ref ? ref(this._ref) : undefined}
        id=${this._id || nothing}
        style=${Object.keys(this._styleInfo).length ? styleMap(this._styleInfo) : nothing}
        class=${Object.keys(this._classInfo).length ? classMap(this._classInfo) : nothing}
        role=${this._role || nothing}
        d=${this._pathD}
        stroke-width=${stroke?.width ?? nothing}
        stroke-dasharray=${stroke?.dashes?.map(size => fixed`${size}`).join(' ') ?? nothing}
        stroke-dashoffset=${stroke?.dashOffset === undefined ? nothing : fixed`${stroke.dashOffset}`}
        stroke-linecap=${stroke?.cap ?? nothing}
        clip-path=${this._options.isClip ? 'url(#clip-path)' : nothing}
        @pointerenter=${this.options.pointerEnter ?? nothing}
        @pointerleave=${this.options.pointerLeave ?? nothing}
        @pointermove=${this.options.pointerMove ?? nothing}
        @click=${this.options.click ?? nothing}
      ></path>
    `;
  }

}