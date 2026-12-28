
import { Shape, type ShapeOptions } from './shape';
import { type ViewContext } from '../view_context';
import { fixed } from '../../common/utils';
import { sketchHatch, sketchRect } from '../sketch/sketch';
import type { ShapeSketch } from '../sketch/sketch_style';
//import { DatapointView } from '../data/datapoint';

import { svg, nothing } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { classMap } from 'lit/directives/class-map.js';
import { ref } from 'lit/directives/ref.js';

export interface RectOptions extends ShapeOptions {
  width: number;
  height: number;
  /** Draw it as if by hand (not in the pattern palette, which has fills of its own) */
  sketch?: ShapeSketch;
}

// A sketched rectangle's outline, in pixels
const SKETCH_OUTLINE_WIDTH = 1.5;

export class RectShape extends Shape {

  constructor(paraview: ViewContext, public options: RectOptions) {
    super(paraview, options);
    this._width = options.width;
    this._height = options.height;
    if (options.isPattern){
      this._isPattern = options.isPattern;
    }
  }

  protected get _options(): RectOptions {
    let options = super._options as RectOptions;
    options.width = this._width;
    options.height = this._height;
    options.isPattern = this._isPattern
    options.sketch = this.options.sketch;
    return options;
  }

  clone(): RectShape {
    return new RectShape(this.paraview, this._options);
  }

  // SKETCHED: the hatching and outline, drawn over the plain rectangle, which
  // stays, unseen, for the pointer (and shows with a solid fill). They take
  // their color from the data point's group, as it does, so a visited bar's
  // hatching changes color too.
  protected _renderSketch({ style, key, steady }: ShapeSketch) {
    const rect = { x: this._x, y: this._y, width: this.width, height: this.height };
    const draw = (part: string, d: string, width: number) => d ? svg`
      <path
        class=${part}
        d=${d}
        fill="none"
        stroke=${this.fill ?? nothing}
        stroke-width=${width}
        stroke-linecap="round"
        pointer-events="none"
        clip-path=${this._isClip ? 'url(#clip-path)' : nothing}
      ></path>` : '';
    return svg`
      ${draw('sketch-hatch', sketchHatch(rect, style, key), style.hatchWidth)}
      ${draw('sketch-outline', sketchRect(rect, style, key, steady), SKETCH_OUTLINE_WIDTH)}
    `;
  }

  render() {
    const sketch = this.options.sketch;
    const index = this.parent?.parent?.index ?? undefined;
    if (this.paraview.paraState.colors.palette.isPattern && index !== undefined) {
      this._styleInfo.fill = this.paraview.paraState.colors.patternFill(index)
      return svg`
      <rect
        x=${fixed`${this._x}`}
        y=${fixed`${this._y}`}
        width=${fixed`${this.width}`}
        height=${fixed`${this.height}`}
        fill="white"
        stroke-width=2
      ></rect>
      <rect
        ${this._ref ? ref(this._ref) : undefined}
        id=${this._id || nothing}
        style=${Object.keys(this._styleInfo).length ? styleMap(this._styleInfo) : nothing}
        class=${Object.keys(this._classInfo).length ? classMap(this._classInfo) : nothing}
        role=${this._role ||  nothing}
        x=${fixed`${this._x}`}
        y=${fixed`${this._y}`}
        width=${fixed`${this.width}`}
        height=${fixed`${this.height}`}
        @pointerenter=${this.options.pointerEnter ?? nothing}
        @pointerleave=${this.options.pointerLeave ?? nothing}
        @pointermove=${this.options.pointerMove ?? nothing}
        @click=${this.options.click ?? nothing}
      ></rect>
    `;
    }
    else{
      return svg`
      <rect
        ${this._ref ? ref(this._ref) : undefined}
        id=${this._id || nothing}
        style=${Object.keys(this._styleInfo).length ? styleMap(this._styleInfo) : nothing}
        class=${Object.keys(this._classInfo).length ? classMap(this._classInfo) : nothing}
        role=${this._role ||  nothing}
        x=${fixed`${this._x}`}
        y=${fixed`${this._y}`}
        width=${fixed`${this.width}`}
        height=${fixed`${this.height}`}
        clip-path=${this._options.isClip ? 'url(#clip-path)' : nothing}
        opacity=${sketch && sketch.style.fillStyle !== 'solid' ? 0 : nothing}
        @pointerenter=${this.options.pointerEnter ?? nothing}
        @pointerleave=${this.options.pointerLeave ?? nothing}
        @pointermove=${this.options.pointerMove ?? nothing}
        @click=${this.options.click ?? nothing}
      ></rect>
      ${sketch ? this._renderSketch(sketch) : ''}
    `;
    }
  }

}