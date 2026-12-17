// LINE SPACING for the chart's wrapped labels (long titles), drawn as one
// SVG tspan per line, each moved down from the one above by its `dy`. SVG
// has no line-height, so the chart's line spacing (chart.lineHeight) uses
// HTML's convention, a unitless multiple of the font size, and is turned
// into that distance here. Tactile labels keep their measured line height
// plus any extra spacing: their line spacing follows braille's own
// conventions, not the reader's text preferences.

/**
 * The distance, in px, from one line of a wrapped label to the next.
 * @param lineHeight - chart.lineHeight, a multiple of the font size (as CSS line-height)
 * @param fontSize - the label's font size, in px
 * @param measuredHeight - the height of the line's box, as measured
 * @param isTactile - whether the label is for a tactile chart
 * @param extra - extra spacing between lines, in px (the label's lineSpacing option)
 */
export function linePitch(
  lineHeight: number, fontSize: number, measuredHeight: number, isTactile: boolean, extra = 0,
): number {
  return (isTactile ? measuredHeight : lineHeight * fontSize) + extra;
}
