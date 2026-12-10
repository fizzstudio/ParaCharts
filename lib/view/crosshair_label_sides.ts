// CROSSHAIR LABEL SIDES: which edges of the plot a crosshair's value labels
// go on, from the crosshair.labelSide setting and where the axes are.
//
// A crosshair has a vertical line, labeled where it meets the top or bottom
// edge with its x-value, and one or more horizontal lines, labeled where
// they meet the left or right edge with their y-values. Until this setting,
// those labels always went at the bottom and the left, wherever the axes
// were. Now 'axis' puts them next to the axes, 'opposite' on the far
// sides, and 'both' on all four. Each goes outside the plot when there's
// room before the SVG's edge, and just inside the plot when there isn't
// (roomAroundPlot()).
//
// In a module of its own, with no imports from the views, so it can be
// unit-tested on plain values (src/tests/unit/view/crosshair_label_sides.test.ts).
// PlanePlotView._crosshairLabels() uses it.

import type {
  CrosshairConfig, HorizCardinalDirection, VertCardinalDirection,
} from '../config/config_types';

/** Which edges get labels: top and bottom for x-values, left and right for y-values. */
export interface CrosshairLabelSides {
  readonly top: boolean;
  readonly bottom: boolean;
  readonly left: boolean;
  readonly right: boolean;
}

/** Room in pixels between each edge of the plot and the edge of the SVG. */
export interface PlotRoom {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/**
 * The room around the plot inside the SVG, from where the plot is in the
 * SVG and the SVG's size. A crosshair label goes outside the plot when it
 * fits in this room, and just inside the plot's edge when it doesn't, so it
 * never goes past the SVG's edge, where it would be cut off.
 *
 * @param plot - the plot's position and size in the SVG's coordinates
 * @param svg - the SVG's viewBox size
 */
export function roomAroundPlot(
  plot: { x: number; y: number; width: number; height: number },
  svg: { width: number; height: number },
): PlotRoom {
  return {
    top: plot.y,
    bottom: svg.height - (plot.y + plot.height),
    left: plot.x,
    right: svg.width - (plot.x + plot.width),
  };
}

/**
 * The edges a crosshair's labels go on.
 *
 * @param labelSide - crosshair.labelSide
 * @param horizAxisPosition - axis.horiz.position: the horizontal axis is
 *   at the plot's top ('north') or bottom ('south')
 * @param vertAxisPosition - axis.vert.position: the vertical axis is at the
 *   plot's right ('east') or left ('west')
 */
export function crosshairLabelSides(
  labelSide: CrosshairConfig['labelSide'],
  horizAxisPosition: VertCardinalDirection,
  vertAxisPosition: HorizCardinalDirection,
): CrosshairLabelSides {
  // The axis sides first; the other two settings are worked out from them
  const axisSides = {
    top: horizAxisPosition === 'north',
    bottom: horizAxisPosition === 'south',
    left: vertAxisPosition === 'west',
    right: vertAxisPosition === 'east',
  };
  if (labelSide === 'both') {
    return { top: true, bottom: true, left: true, right: true };
  }
  if (labelSide === 'opposite') {
    return {
      top: !axisSides.top,
      bottom: !axisSides.bottom,
      left: !axisSides.left,
      right: !axisSides.right,
    };
  }
  return axisSides;
}
