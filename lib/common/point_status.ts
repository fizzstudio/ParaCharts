// THE STATUS OF A POINT'S VALUE: whether it's actual, estimated, or projected.
// It's in the data, as a facet with the key 'status', which every record then
// has a value for:
//
//   "facets": { "x": ..., "y": ..., "status": {
//     "label": "Status", "variableType": "dependent", "measure": "nominal",
//     "datatype": "string", "displayType": { "type": "marking" } } }
//   "records": [{ "x": "2027", "y": "320", "status": "projected" }]
//
// It goes after the facets for the axes, and is dependent, since charts take
// the first dependent facet, and the only independent one, for their axes.

import type { Datapoint } from '@fizz/chartsignal-internal';

const STATUS_FACET = 'status';
const STATUSES = ['actual', 'estimated', 'projected'] as const;

export type PointStatus = typeof STATUSES[number];

/** Whether a record's value for the status facet is one of ours: the data may have its own 'status', such as "married" */
export function isPointStatus(value: string | undefined): value is PointStatus {
  return STATUSES.some(status => status === value);
}

/** A point's status: actual, unless its data says otherwise */
export function pointStatus(datapoint: Datapoint): PointStatus {
  const value = datapoint.facetBox(STATUS_FACET)?.raw;
  return isPointStatus(value) ? value : 'actual';
}

/**
 * A point without its status, if it has one, to put into words: ChartSignal
 * would read the status out as it is in the data, in English, and say
 * "actual" for every ordinary point.
 */
export function withoutStatus(datapoint: Datapoint): Datapoint {
  if (!isPointStatus(datapoint.facetBox(STATUS_FACET)?.raw)) return datapoint;
  return Object.create(datapoint, {
    entries: { value: () => [...datapoint.entries()].filter(([key]) => key !== STATUS_FACET)[Symbol.iterator]() },
  });
}

/** The facets that can be plotted: all but the status, going by the records */
export function plottedFacets<T>(facets: { [key: string]: T }, records: readonly { [key: string]: string }[] | undefined): { [key: string]: T } {
  return isPointStatus(records?.[0]?.[STATUS_FACET])
    ? Object.fromEntries(Object.entries(facets).filter(([key]) => key !== STATUS_FACET))
    : facets;
}
