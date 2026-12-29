// SKETCHED CHARTS: whether this chart is sketched, and how, from its
// settings (sketching.*, in Sketching Options). Shapes aren't sketched unless the
// chart type asks for it (their `sketch` option), since the same shapes draw
// the focus ring and other marks that should stay exact.

import type { Config } from '../../config/config_types';
import type { LineHalf } from './hand_line';
import type { SketchSide, SketchStyle } from './sketch';
import type { Kept, SketchPaths } from './sketch_paths';

/** A shape's `sketch` option: how to sketch it, and its key (sketch.ts) */
export interface ShapeSketch {
  style: SketchStyle;
  key: string;
  /** Which of the palette's colors it's in, for its hatching's direction (0, the first, if left out) */
  color?: number;
  /** The side that shows the value, on a bar */
  steady?: SketchSide;
  /** Which half of a line it is, if both halves are to look like one line; their keys are the same */
  half?: LineHalf;
}

/** A data symbol's `sketch` option */
export interface SymbolSketch extends ShapeSketch {
  /** Whether to hatch it, if it's solid. For bubbles: most symbols are too small. */
  isHatched?: boolean;
  /** Where its paths are kept. Its point's, since symbols are made again on every frame of an animation. */
  kept: Kept<SketchPaths>;
}

/**
 * How to sketch this chart, or null for not at all. Low vision mode and
 * tactile mode leave it off, since both need plain, solid shapes.
 */
export function sketchStyle(config: Config): SketchStyle | null {
  return config.sketching.isSketched && !config.ui.isLowVisionModeEnabled && !config.chart.isTactileEnabled
    ? config.sketching
    : null;
}

// Straight, even diagonal lines: the same as the pattern palette's first
// pattern, 'diagonal' (colors.ts), whose tiles are 6 pixels wide. That one's
// colors are fixed; these lines are in the bar's own color, and change with it
// when it's visited.
const RULED = {
  wobble: 0,
  bend: 0,
  isDoubleStroke: false,
  fillStyle: 'hatching',
  hatchGap: 6 / Math.SQRT2,
  hatchWidth: 1.4,
} as const satisfies SketchStyle;

/**
 * How to draw a point that's estimated or projected (point_status.ts), in any
 * chart style: sketched, or in low vision mode, with a plain pattern of diagonal
 * lines. Null in tactile mode. It's never a solid fill or none, so that it
 * looks different from a solid bar.
 */
export function uncertainStyle(config: Config): SketchStyle | null {
  if (config.chart.isTactileEnabled) return null;
  if (config.ui.isLowVisionModeEnabled) return RULED;
  const { fillStyle } = config.sketching;
  return { ...config.sketching, fillStyle: fillStyle === 'solid' || fillStyle === 'none' ? 'hatching' : fillStyle };
}

/** How to sketch this chart's axis lines, tick marks, and gridlines, or null for not at all */
export function axisSketchStyle(config: Config): SketchStyle | null {
  const style = sketchStyle(config);
  const { axisWobble, axisBend, isAxisDoubleStroke } = config.sketching;
  return style && { ...style, wobble: axisWobble, bend: axisBend, isDoubleStroke: isAxisDoubleStroke };
}
