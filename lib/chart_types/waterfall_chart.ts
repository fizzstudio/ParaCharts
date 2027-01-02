/* ParaCharts: Waterfall Charts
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

import { type Datapoint, type PlaneDatapoint, formatXYDatapointX } from '@fizz/chartsignal-internal';
import { type ChartType } from './chart_type';
import { type ParaState } from '../state';
import { type DeepReadonly, TypeWaterfallConfig } from '../config/config_types';
import { NavNode } from '../view/layers';
import { PlaneChartInfo, SONI_RIFF_SPEEDS, computeAxisRange, AxisRangeInfo } from './plane_chart';
import { loopParaviewRefresh } from '../common';
import { SoniPoint } from '../audio/soni_point';
import { type ChartColorUse } from '../common/contrast';
import { populateNavMap } from '../navigation/nav_map_builder';

export class WaterfallChartInfo extends PlaneChartInfo {
  protected _cumulativeTotals!: number[];
  protected _prevHighlightNavcode = '';

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
  }

  get isIntertick(): boolean {
    return true;
  }

  get config() {
    return super.config as DeepReadonly<TypeWaterfallConfig>;
  }

  protected _init(): void {
    // XXX HACK Cumulative totals must be computed before calling _init()
    // Assume the final point is a total column, unless it's the only one
    const { datapoints } = this._paraState.model!.series[0];
    const hasTotal = datapoints.length > 1;
    this._cumulativeTotals = (hasTotal ? datapoints.slice(0, -1) : datapoints).map(dp =>
      this._cumulativeTotalForDatapoint(dp));
    if (hasTotal) {
      this._cumulativeTotals.push(this._cumulativeTotals.at(-1)!);
    }
    super._init();
    const xValues = this._paraState.model!.series[0].datapoints.map(dp => formatXYDatapointX(dp, 'raw'));
    const yValues: number[] = [...this._cumulativeTotals];
    // this._paraState.model!.series[0].datapoints.forEach((dp, i) => {
    //   yValues.push(i === 0
    //     ? dp.facetValueAsNumber('y')!
    //     : yValues[i - 1] + dp.facetValueAsNumber('y')!
    //   );
    // });
    yValues.push(0);
    // this._axisInfo = new AxisInfo(this._paraState, {
    //   xTiers: [xValues],
    //   yValues: yValues,
    //   yMin: Math.min(0, Math.min(...yValues)),
    //   isXInterval: true,
    // });
  }

  protected _facetTickLabelValues(facetKey: string): string[] {
    if (facetKey === 'x') {
      return this._paraState.model!.series[0].datapoints.map(dp => formatXYDatapointX(dp, 'value'));
    } else if (facetKey === 'y') {
      return [...this._cumulativeTotals.map(ct => ct.toString())];
    } else {
      throw new Error("facet key must be 'x' or 'y'");
    }
  }

  protected _numericYAxisRange(facetKey: string): AxisRangeInfo {
    return facetKey === 'x'
      ? super._numericYAxisRange(facetKey)
      : computeAxisRange(0, Math.max(...this._cumulativeTotals))
  }

  // Where the running total is after it
  protected _axisValue(datapoint: Datapoint, facetKey: string): number | null {
    return facetKey === 'y'
      ? this._cumulativeTotals[datapoint.datapointIndex]
      : super._axisValue(datapoint, facetKey);
  }

  navCursorDidChange(cursor: NavNode): void {
  }

  // Waterfall bars use the semantic palette, not the current one
  // (see WaterfallBarView._updateStyleInfo)
  colorsInUse(): ChartColorUse[] {
    const colors = this._paraState.colors;
    const pal = colors.palettes[colors.indexOfPalette('semantic')];
    const datapoints = this._paraState.model?.series[0].datapoints ?? [];
    const middle = datapoints.slice(1, -1);
    const uses: ChartColorUse[] = [];
    if (middle.some(dp => dp.facetValueAsNumber('y')! >= 0)) {
      uses.push({ color: pal.colors[0].value, label: this._colorUseText('increases'), colorName: pal.colors[0].name });
    }
    if (middle.some(dp => dp.facetValueAsNumber('y')! < 0)) {
      uses.push({ color: pal.colors[1].value, label: this._colorUseText('decreases'), colorName: pal.colors[1].name });
    }
    if (datapoints.length) {
      uses.push({ color: pal.colors[2].value, label: this._colorUseText('start_and_total'), colorName: pal.colors[2].name });
    }
    return uses;
  }

  // async navRunDidEnd(cursor: NavNode) {
  //   super.navRunDidEnd(cursor);
  //   if (cursor.isNodeType('tableCell')) {
  //     this._paraState.announce(this._contents[cursor.options.row][cursor.options.column]);
  //   }
  // }

  protected _cumulativeTotalForDatapoint(datapoint: Datapoint): number {
    const series = this._paraState.model!.atKey(datapoint.seriesKey)!;
    return series.datapoints
      .slice(0, datapoint.datapointIndex + 1)
      .reduce((accum, dp) => accum + dp.facetValueAsNumber('y')!, 0);
  }

  // playDatapoints(datapoints: PlaneDatapoint[]): void {
  //   new PlaneDatapoint()
  //   super.playDatapoints(datapoints);
  // }

  async playDatapoints(datapoints: PlaneDatapoint[]): Promise<void> {
    const length = datapoints.length;
    loopParaviewRefresh(this._paraView,
      this._paraView.paraState.config.animation.popInAnimateRevealTimeMs
      + SONI_RIFF_SPEEDS.at(this._paraState.config.sonification.riffSpeedIndex)! * length, 50);
    // We can't make the sonipoint directly from the model datapoint; we need to
    // take the sonipoint y-min/max from the cumulative totals for each datapoint
    const soniPoints = [new SoniPoint(
      datapoints[0].datapointIndex,
      this._cumulativeTotals[datapoints[0].datapointIndex],
      0, this._paraState.model!.series[0].length - 1,
      Math.min(...this._cumulativeTotals), Math.max(...this._cumulativeTotals)
    )];
    if (datapoints[0].datapointIndex
      && datapoints[0].datapointIndex < this._paraState.model!.series[0].length - 1) {
      soniPoints.unshift(new SoniPoint(
        datapoints[0].datapointIndex - 1,
        this._cumulativeTotals[datapoints[0].datapointIndex - 1],
        0, this._paraState.model!.series[0].length - 1,
        Math.min(...this._cumulativeTotals), Math.max(...this._cumulativeTotals)
      ));
    }
    // const total = this._cumulativeTotalForDatapoint(datapoints[0]);
    // console.log('TOTAL', total);
    // soniPoint.y = total;
    await this._sonifier.playSoniPoints([soniPoints[0]]);
    if (soniPoints.length > 1) {
      await new Promise<void>(resolve =>
        setTimeout(resolve, SONI_RIFF_SPEEDS.at(this._paraState.config.sonification.riffSpeedIndex))
      );
      await this._sonifier.playSoniPoints([soniPoints[1]]);
    }
  }
}