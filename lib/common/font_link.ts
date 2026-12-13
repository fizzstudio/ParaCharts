// FONT LINK: whether the chart's font and the caption's font follow each
// other (chart.fontLink, chosen in Chart Font Options): 'none', each its
// own (chart.fontFamily, controlPanel.caption.fontFamily); 'matchCaption',
// the chart in the caption's font; or 'setCaption', the caption in the
// chart's. Both fonts reach the page as CSS custom properties on the chart's
// host (--chart-font-family, --caption-font-family; ParaChart), so a link is
// one of them pointing at the other, and neither setting is changed: turning
// the link off gives each its own font back. Chart labels are measured from
// the rendered text, so they follow too. Kept apart from ParaChart so it can
// be tested.

/** chart.fontLink */
export type FontLink = 'none' | 'matchCaption' | 'setCaption';

/**
 * The values for --chart-font-family and --caption-font-family, given each
 * one's own value (from its setting) and the link: the linked one becomes
 * var() of the other.
 */
export function linkedFontFamilies(
  link: FontLink, chartOwn: string, captionOwn: string,
): { chart: string, caption: string } {
  if (link === 'matchCaption') return { chart: 'var(--caption-font-family)', caption: captionOwn };
  if (link === 'setCaption') return { chart: chartOwn, caption: 'var(--chart-font-family)' };
  return { chart: chartOwn, caption: captionOwn };
}

/**
 * The font family setting the chart's text is drawn in, for loading the
 * font before measuring: the caption's when the chart matches it, else
 * the chart's own.
 */
export function chartFamilySetting(link: FontLink, chartFamily: string, captionFamily: string): string {
  return link === 'matchCaption' ? captionFamily : chartFamily;
}

// TEXT OPTIONS GRID: each of the caption's font, size, weight, and letter
// and word spacing can be "same as chart"
// (controlPanel.caption.is<Property>SameAsChart). As with the font link, the
// caption's CSS custom property then points at the chart's, and the
// caption's own setting is kept for when the link is turned off.

/**
 * The font link in effect: "same font as chart" (isFontSameAsChart) is the
 * caption set to the chart's font, and wins over the deprecated
 * chart.fontLink, so the two can't point at each other.
 */
export function effectiveFontLink(link: FontLink, isFontSameAsChart: boolean): FontLink {
  return isFontSameAsChart ? 'setCaption' : link;
}

/**
 * A caption CSS property's value: the chart's (`chartValue`, usually a var())
 * while it's "same as chart", else its own.
 */
export function captionTextValue(isSameAsChart: boolean, own: string, chartValue: string): string {
  return isSameAsChart ? chartValue : own;
}
