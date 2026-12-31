/* ParaCharts: Lollipop Charts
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

import { BarChartInfo } from './bar_chart';
import { type LegendItemsWithPosition } from '../view/legend';

/**
 * Business logic for lollipop charts: vertical bar charts with a line and a
 * symbol in place of each bar. They're navigated as bar charts.
 * @public
 */
export class LollipopChartInfo extends BarChartInfo {

  protected _addSettingControls(): void {
    super._addSettingControls();
    this._paraState.settingControls.insert('type.lollipop.lineWidth');
  }

  protected get _isColorByDatapoint(): boolean {
    return this._paraState.config.type.lollipop.colorByDatapoint;
  }

  // Each series with the symbol its heads have
  legend(): LegendItemsWithPosition[] {
    return super.legend().map(legend => ({
      ...legend,
      items: legend.items.map(item => ({
        ...item,
        symbol: this._paraState.seriesProperties!.properties(item.seriesKey).symbol,
        symbolOptions: { lighten: true },
      })),
    }));
  }
}
