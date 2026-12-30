// WHAT A POPUP SAYS ABOUT A RUN OF POINTS. What a chart says when it's asked
// about a datapoint is in lib/query/.

import { type PlaneDatapoint } from '@fizz/chartsignal-internal';
import { type Localization } from '../l10n/l10n';

/** The change in value over these points, with a "+" if it's a rise */
function changeOver(points: readonly PlaneDatapoint[]): string {
  const change = parseFloat(
    (points.at(-1)!.facetValueAsNumber('y')! - points[0].facetValueAsNumber('y')!).toFixed(4));
  return `${change > 0 ? '+' : ''}${change}`;
}

/** The name of a trend in the language files, from its slope: 1, -1, or 0 */
export const trendName = (slope: number | string): 'rising' | 'falling' | 'stable' =>
  Number(slope) > 0 ? 'rising' : Number(slope) < 0 ? 'falling' : 'stable';

/**
 * What a popup says about a run of points, a line for each: `heading`, the
 * change in value, where it starts and ends, and how many records it has.
 * `labels` are the points' x labels.
 */
export function describeRun(
  l10n: Localization, heading: string, points: readonly PlaneDatapoint[], labels: readonly string[],
): string {
  return [
    heading,
    changeOver(points),
    `${labels[0]}-${labels.at(-1)}`,
    l10n.countMessage('messages.trend.records', points.length, { count: String(points.length) }),
  ].join('\n');
}
