/* ParaCharts: Candlestick Chart Info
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

import { getLogger } from '@fizz/logger';
import { type ChartType, PlaneDatapoint } from '@fizz/chartsignal-internal';
import { PointChartInfo } from './point_chart';
import { type ParaState } from '../state';
import { DataSymbols } from '../view/symbol';
import { ConfigSetting } from '../config/config_types';
import { CandlestickNavNodeOptions, NavMap, type NavNode } from '../view/layers';
import { LegendItem } from '../view/legend';
import { populateNavMap } from '../navigation/nav_map_builder';

/**
 * Business logic for candlestick charts.
 * @public
 */
export class CandlestickChartInfo extends PointChartInfo {

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
    this.log = getLogger('CandlestickChartInfo');
  }

  protected _addSettingControls(): void {
    super._addSettingControls();
    this._paraState.settingControls.insert('type.line.lineWidth', {
      max: this._paraState.config.type.line.lineWidthMax
    });
    this._paraState.settingControls.insert('type.candlestick.isHollow');
  }

  get isIntertick(): boolean {
    return true;
  }

  pointerClick(datasetIndex: number, seriesKey: string, datapointIndex: number, isShift: boolean) {
    // Set quiet = true so that the visit announcement doesn't overwrite
    // the selection announcement
    this._navMap!.goTo('candlestick', {
      index: datapointIndex
    }, true);
    this.selectCurrent(isShift);
  }

  goChartMinMax(isMin: boolean) {
    if (this._navMap!.cursor!.isNodeType('chord')) {
      const averages = this._openCloseAverage();
      const matchTarget = isMin ? Math.min(...averages) : Math.max(...averages);
      this._navMap!.goTo('chord', {
        index: averages.indexOf(matchTarget)
      });
      this._paraState.postNotice('goChartMinMax', { isMin, options: this._navMap!.cursor.options });
    } else {
      super.goChartMinMax(isMin);
    }
  }

  protected _composeVisitAnnouncement(): string {
    const index = (this._navMap!.cursor!.options as CandlestickNavNodeOptions).index;
    const x = this.model!.series[0].datapoints[index].facetBox('x')!.raw;
    return this._paraState.globalState.l10n.message('messages.visit.candlestick', { label: x });
  }

  async navRunDidEnd(cursor: NavNode, quiet?: boolean) {
    await super.navRunDidEnd(cursor, quiet);
    if (cursor.isNodeType('candlestick')) {
      if (this._paraState.config.sonification.isSonificationEnabled) {
        if (this._paraState.config.sonification.isArpeggiateChords) {
          await this._playCurrentRiff(this._chordRiffOrder(), true);
        } else {
          const datapoints = cursor.datapoints.map(dp =>
            this.model!.atKeyAndIndex(dp.seriesKey, dp.datapointIndex)!);
          await this.playDatapoints(datapoints as PlaneDatapoint[]);
        }
      }
      if (!quiet) {
        this._paraState.announce(this._composeVisitAnnouncement());
      }
      this._paraState.sparkBrailleInfo = this._sparkBrailleInfo();
    }
  }

  protected _openCloseAverage(): number[] {
    const open = this._paraState.model!.atKey('open')!;
    const close = this._paraState.model!.atKey('close')!;
    return open.datapoints.map((dp, i) =>
        (dp.facetValueAsNumber('y')! + close.datapoints[i].facetValueAsNumber('y')!)/2);
  }

  protected _sparkBrailleData(): string {
    return this._navMap!.cursor!.isNodeType('chord')
      ? this._openCloseAverage().join(' ')
      : super._sparkBrailleData();
  }
}
