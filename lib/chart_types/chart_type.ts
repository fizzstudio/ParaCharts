/* ParaCharts: Chart Types
Copyright (C) 2026 Fizz Studio

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.*/

import { type ChartType as ChartSignalChartType, type Manifest } from '@fizz/chartsignal-internal';

// TEMPORARY, until ChartSignal has area charts: this whole file. ParaCharts
// treats 'area' as a chart type like any other. Only ChartSignal is told that
// it's a line chart, by manifestForChartSignal(). When ChartSignal has the
// type, delete this file, import ChartType from ChartSignal where it's imported
// from here, and delete the calls to manifestForChartSignal() and asSubtype(). A test in
// area.test.ts fails when that time comes. The plan is in
// _ignore/ai/claude/area-chart-plan.md.

/**
 * The type of a chart.
 * @public
 */
export type ChartType = ChartSignalChartType | 'area';

/** A chart type, as the manifest's own type for it, which doesn't have 'area' */
export function asSubtype(type: ChartType): ChartSignalChartType {
  return type as ChartSignalChartType;
}

/** The manifest to give ChartSignal: a copy, if it's for an area chart */
export function manifestForChartSignal(manifest: Manifest): Manifest {
  const isArea = (dataset: Manifest['jim']['datasets'][number]) =>
    (dataset.representation.subtype as ChartType) === 'area';
  if (!manifest.jim.datasets.some(isArea)) return manifest;
  const copy = structuredClone(manifest);
  copy.jim.datasets.filter(isArea).forEach(dataset => { dataset.representation.subtype = 'line'; });
  return copy;
}
