// SERIES DIMMING: which series are drawn dimmed (the .lowlighted class).
// Kept apart from ParaState so the rule can be tested on its own.

/**
 * Whether `seriesKey` is dimmed:
 * - `explicit` (hovering or pinning a legend item or direct label, or the
 *   API) wins: the series in it are dimmed, and nothing else;
 * - otherwise, if `isDimOnVisit` (chart.isDimOtherSeriesOnVisit), the
 *   series with no visited point are dimmed, when the visited points are on
 *   some series but not all of them (`visitedSeries` of `allSeries`). So a
 *   visited series, or any point on it, brings it forward, and visiting
 *   points across every series (a whole column, say) dims nothing.
 */
export function isSeriesDimmed(
  seriesKey: string, explicit: readonly string[], visitedSeries: ReadonlySet<string>,
  allSeries: readonly string[], isDimOnVisit: boolean,
): boolean {
  if (explicit.length) return explicit.includes(seriesKey);
  if (!isDimOnVisit || !visitedSeries.size) return false;
  if (allSeries.every(key => visitedSeries.has(key))) return false;
  return !visitedSeries.has(seriesKey);
}
