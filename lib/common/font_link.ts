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
