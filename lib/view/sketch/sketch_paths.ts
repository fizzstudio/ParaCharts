// SKETCHED SHAPES' PATHS: drawing them, and keeping them between redraws.
// A chart redraws whenever the reader moves, a popup shows, or a color
// changes, and none of those change the sketch.

import { svg, nothing } from 'lit';
import type { SketchHatch, SketchStyle } from './sketch';

// A sketched shape's outline, in pixels
const OUTLINE_WIDTH = 1.5;

/** Keeps the last value made, until one of the things it's made from changes */
export class Kept<T> {
  protected _from: readonly unknown[] | null = null;
  protected _value!: T;

  get(from: readonly unknown[], make: () => T): T {
    const last = this._from;
    if (!last || last.length !== from.length || from.some((item, i) => item !== last[i])) {
      this._value = make();
      this._from = from;
    }
    return this._value;
  }
}

/** A sketched shape's hatching (or dots), and its outline, as path data */
export interface SketchPaths {
  /** None for a symbol that isn't hatched */
  hatch?: SketchHatch;
  outline: string;
}

/** Whether a style's fill is hatching, of one kind or another, or dots */
export const isHatching = ({ fillStyle }: SketchStyle) => fillStyle !== 'solid' && fillStyle !== 'none';

/** A sketched shape's elements, together in a group */
export function sketchGroup(plain: unknown, sketch: unknown) {
  return svg`<g class="sketch">${plain}${sketch}</g>`;
}

/**
 * A sketched shape's hatching and outline, drawn over the plain shape, which
 * stays, unseen, for the pointer (and shows with a solid fill).
 * @param stroke - Their color. Without one, they take their group's stroke.
 */
export function renderSketch({ hatch, outline }: SketchPaths, isClip: boolean, stroke?: string) {
  const draw = (part: string, d: string, width: number) => d ? svg`
    <path
      class=${part}
      d=${d}
      fill="none"
      stroke=${stroke ?? nothing}
      stroke-width=${width}
      stroke-linecap="round"
      stroke-linejoin="round"
      pointer-events="none"
      clip-path=${isClip ? 'url(#clip-path)' : nothing}
    ></path>` : '';
  return svg`
    ${hatch ? draw('sketch-hatch', hatch.d, hatch.width) : ''}
    ${draw('sketch-outline', outline, OUTLINE_WIDTH)}
  `;
}
