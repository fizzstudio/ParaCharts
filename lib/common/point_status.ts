// THE STATUS OF A POINT'S VALUE: what kind of value it is.
//
// - observed: it's been measured or reported
// - estimated: it's inferred, for something that exists or has happened
// - projected: it's a possible future outcome, under certain assumptions
//
// These are different kinds, not degrees of certainty: an estimate can be less
// reliable than a projection. How uncertain a value is would be a facet of its
// own. How each kind is drawn is separate too (view/sketch/uncertain_bar.ts
// and uncertain_line.ts).
//
// It's in the data, as a facet with the key 'status', which every record then
// has a value for:
//
//   "facets": { "x": ..., "y": ..., "status": {
//     "label": "Status", "variableType": "dependent", "measure": "nominal",
//     "datatype": "string", "displayType": { "type": "marking" } } }
//   "records": [{ "x": "2027", "y": "320", "status": "projected" }]
//
// The key is reserved in our manifest format, a strict subset of JIM plus
// extensions. It isn't reserved in JIM, where a facet can have any key.
//
// It goes after the facets for the axes, and is dependent, since charts take
// the first dependent facet, and the only independent one, for their axes.

import type { Box, Datapoint, Datatype } from '@fizz/chartsignal-internal';
import type { Localization } from '../l10n/l10n';

const STATUS_FACET = 'status';
const STATUSES = ['observed', 'estimated', 'projected'] as const;

export type PointStatus = typeof STATUSES[number];
export type UncertainStatus = Exclude<PointStatus, 'observed'>;

/** Whether a record's value for the status facet is one of ours: the data may have its own 'status', such as "married" */
export function isPointStatus(value: string | undefined): value is PointStatus {
  return STATUSES.some(status => status === value);
}

/** A point's status: observed, unless its data says otherwise */
export function pointStatus(datapoint: Datapoint): PointStatus {
  const value = datapoint.facetBox(STATUS_FACET)?.raw;
  return isPointStatus(value) ? value : 'observed';
}

/** Words for a point, or its value, marked if it's estimated or projected: "2027, $34.9 billion (projected)" */
export function markStatus(text: string, datapoint: Datapoint, words: Localization): string {
  const status = pointStatus(datapoint);
  return status === 'observed' ? text : words.message(`messages.status.${status}.cell`, { value: text });
}

/** The same for what several points come to, such as their average. If only some are, it says that they're included. */
export function markStatuses(text: string, datapoints: readonly Datapoint[], words: Localization): string {
  const found = uncertainStatuses([{ datapoints }]);
  if (!found.length) return text;
  if (found.length === 1 && datapoints.every(point => pointStatus(point) === found[0])) return markStatus(text, datapoints[0], words);
  return words.message(`messages.status.including.${found.length > 1 ? 'both' : found[0]}`, { text });
}

/** Which of estimated and projected any of these series' values are, in that order */
export function uncertainStatuses(allSeries: readonly { datapoints: readonly Datapoint[] }[]): UncertainStatus[] {
  const found = new Set(allSeries.flatMap(({ datapoints }) => datapoints.map(pointStatus)));
  return (['estimated', 'projected'] as const).filter(status => found.has(status));
}

/** How many projected points in a row come right before this one: 0 for the first, and for one that isn't projected */
export function projectionStep(datapoints: readonly Datapoint[], index: number): number {
  let first = index;
  while (first >= 0 && pointStatus(datapoints[first]) === 'projected') first--;
  return Math.max(0, index - first - 1);
}

/**
 * A point without its status, if it has one, to put into words: ChartSignal
 * would read the status out as it is in the data, in English, and say
 * "observed" for every ordinary point.
 */
export function withoutStatus(datapoint: Datapoint): Datapoint {
  if (!isPointStatus(datapoint.facetBox(STATUS_FACET)?.raw)) return datapoint;
  return Object.create(datapoint, {
    entries: { value: () => [...datapoint.entries()].filter(([key]) => key !== STATUS_FACET)[Symbol.iterator]() },
  });
}

/** A point with only this in place of its values, for what ChartSignal says about it after them */
export function withValues(datapoint: Datapoint, text: string): Datapoint {
  return Object.create(datapoint, {
    entries: { value: () => ([['x', { raw: text }]] as [string, Box<Datatype>][])[Symbol.iterator]() },
  });
}

/** The facets that can be plotted: all but the status, going by the records */
export function plottedFacets<T>(facets: { [key: string]: T }, records: readonly { [key: string]: string }[] | undefined): { [key: string]: T } {
  return isPointStatus(records?.[0]?.[STATUS_FACET])
    ? Object.fromEntries(Object.entries(facets).filter(([key]) => key !== STATUS_FACET))
    : facets;
}
