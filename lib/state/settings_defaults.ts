/* ParaCharts: Default Settings
Copyright (C) 2025 Fizz Studio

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

import { SettingsInput } from '../config/config_types';
import { type ChartType } from '../chart_types/chart_type';

// Per-chart-type default settings outside of the chart's own setting group.
// Applied over the general defaults when the config is made, before the
// user's saved preferences and modes (ParaState._createSettings()). A
// gridline width of '0' turns that direction off. Charts with a value axis and
// a comparison axis (categories or times) have gridlines only for the value
// axis: horizontal bar charts have no horizontal ones, and vertical bar,
// lollipop, line, step line, area, and waterfall charts no vertical ones.
export const chartTypeDefaults: Partial<{ [Property in ChartType]: SettingsInput }> = {
  bar: {
    'axis.vert.labelOrder': 'northToSouth',
    'axis.horiz.ticks.isDrawTicks': false,
    'grid.horizStrokeWidth': '0',
    'legend.position': 'south',
  },
  column: {
    'axis.horiz.ticks.isDrawTicks': true,
    'axis.vert.line.isDrawOverhang': true,
    'grid.vertStrokeWidth': '0',
  },
  lollipop: {
    'grid.vertStrokeWidth': '0'
  },
  line: {
    'grid.vertStrokeWidth': '0'
  },
  stepline: {
    'grid.vertStrokeWidth': '0'
  },
  area: {
    'grid.vertStrokeWidth': '0'
  },
  // // @ts-ignore
  // combo: {
  //   'legend.position': 'south',
  //   'legend.isAlwaysDrawLegend' : true
  // },
  waterfall: {
    //'axis.horiz.ticks.isDrawTicks': false,
    'grid.vertStrokeWidth': '0'
  },
  scatter: {
    'legend.isAlwaysDrawLegend': true,
    'legend.position': 'north'
  },
  bubble: {
    'legend.isAlwaysDrawLegend': true,
    'legend.position': 'north'
  },
};

/**
 * This chart type's own default for a setting, by path, or undefined if it
 * has none (and the library-wide default in defaultConfig applies). Used
 * wherever settings go back to their defaults for this chart: Reset in the
 * dialogs (dialog_reset.ts), and the reset before saved preferences are
 * re-applied (UserPreferenceManager.reapplySavedPreferences()), so a line
 * chart's vertical gridlines stay off.
 */
export function chartTypeDefault(type: ChartType | undefined, path: string): SettingsInput[string] | undefined {
  const typeDefaults = type ? chartTypeDefaults[type] : undefined;
  // hasOwn: a chart-type default may itself be false or 0
  return typeDefaults && Object.hasOwn(typeDefaults, path) ? typeDefaults[path] : undefined;
}
