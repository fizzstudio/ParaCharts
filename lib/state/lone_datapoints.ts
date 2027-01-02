/* ParaCharts: Series With One Datapoint
Copyright (C) 2027 Fizz Studio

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

import { type PlaneModel } from '@fizz/chartsignal-internal';

/**
 * Makes `model` give null for the trends of a series that has only one
 * datapoint, since a trend needs two. Changes the model itself, because
 * ChartSignal's descriptions ask it for trends too.
 *
 * TEMPORARY, until ChartSignal does this: it throws an error instead, and the
 * chart doesn't load. Then delete this file and the calls to it. A test in
 * one_datapoint.test.ts fails when that time comes.
 */
export function withoutLoneTrends(model: PlaneModel): PlaneModel {
  const getSeriesAnalysis = model.getSeriesAnalysis.bind(model);
  model.getSeriesAnalysis = async (seriesKey, ...rest) =>
    model.atKey(seriesKey)!.length < 2 ? null : getSeriesAnalysis(seriesKey, ...rest);
  return model;
}
