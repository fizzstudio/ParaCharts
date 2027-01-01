// VISITED STYLE: how the visited data point (the one the reader is on) is
// marked, from highlight.visitedStyle and highlight.visitedColor (the
// Highlight Options dialog, on the Colors tab; Minimal mode chooses the
// halo). Kept apart from the views so the choices can be unit-tested.
//
// - 'color': the point and its line segment in the visit color, the symbol
//   larger and the segment wider (the original look).
// - 'halo': the point keeps its color and size, with a ring around it: a
//   hollow copy of its symbol, larger, in its series color, like the ring
//   around a point Tour Guide highlights (the annotation overlay in
//   AnnotationLayer: 3x, hollow, 0.5 opacity). The ring's opacity is
//   highlight.haloOpacity.

/** highlight.visitedStyle */
export type VisitedStyle = 'color' | 'halo';

/**
 * Chart types that draw the halo. Point symbols suit a larger hollow copy;
 * bars, slices and the rest keep the color change until they have a halo of
 * their own (each chart type has its own style plans).
 */
export const HALO_CHART_TYPES: readonly string[] = ['line', 'stepline', 'area', 'scatter', 'lollipop'];

/** The halo's size, a multiple of the symbol's, as the annotation overlay's */
export const HALO_SCALE = 3;

/**
 * Whether this chart marks visited points with the halo instead of the
 * color change: the halo style, on a chart type that draws it.
 */
export function usesVisitedHalo(style: VisitedStyle, chartType: string): boolean {
  return style === 'halo' && HALO_CHART_TYPES.includes(chartType);
}

/**
 * Whether a visited point shows its halo now. Not while a whole series is
 * visited (moving up and down between series): every point would have one,
 * and dimming the other series already marks it. `visitType` is what the
 * points were visited as ('datapoint', 'chord', 'series', …):
 * ParaState.visitType.
 */
export function showsVisitedHalo(style: VisitedStyle, chartType: string, visitType: string): boolean {
  return usesVisitedHalo(style, chartType) && visitType !== 'series';
}

/**
 * The visit color: highlight.visitedColor when set, else the palette's own
 * 'visit' color. Every built-in palette's is the same red, which is the
 * setting's default, so the setting decides unless it's emptied.
 */
export function visitColorValue(setting: string, paletteVisit: string): string {
  return setting.trim() || paletteVisit;
}
