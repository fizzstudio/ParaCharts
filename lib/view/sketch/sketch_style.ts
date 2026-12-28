// SKETCHED CHARTS: whether this chart is sketched, and how, from its
// settings (sketch.*, in Sketch Options). Shapes aren't sketched unless the
// chart type asks for it (their `sketch` option), since the same shapes draw
// the focus ring and other marks that should stay exact.

import type { Config } from '../../config/config_types';
import type { SketchSide, SketchStyle } from './sketch';
import type { Kept } from './sketch_paths';

/** A shape's `sketch` option: how to sketch it, and its key (sketch.ts) */
export interface ShapeSketch {
  style: SketchStyle;
  key: string;
  /** The side that shows the value, on a bar */
  steady?: SketchSide;
}

/** A data symbol's `sketch` option */
export interface SymbolSketch extends ShapeSketch {
  /** Where its outline is kept. Its point's, since symbols are made again on every frame of an animation. */
  kept: Kept<string>;
}

/**
 * How to sketch this chart, or null for not at all. Low vision mode and
 * tactile mode leave it off, since both need plain, solid shapes.
 */
export function sketchStyle(config: Config): SketchStyle | null {
  return config.sketch.isSketched && !config.ui.isLowVisionModeEnabled && !config.chart.isTactileEnabled
    ? config.sketch
    : null;
}
