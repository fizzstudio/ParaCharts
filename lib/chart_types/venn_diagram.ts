/* ParaCharts: Pastry Charts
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
import { BaseChartInfo, RiffOrder } from './base_chart';
import { type ParaState, datapointIdToCursor, describeSelections, getDatapointMinMax } from '../state';
import { directions, type HorizDirection, type Direction } from '../config/config_types';
import { NavLayer, NavNode, type VennPartNavNodeOptions } from '../view/layers/data/navigation';

export class VennDiagramInfo extends BaseChartInfo {

  constructor(type: ChartType, paraState: ParaState) {
    super(type, paraState);
  }

  get shouldDrawFocusRing() {
    return false;
  }

  private _regionOptionsForSeries(seriesKey: string): VennPartNavNodeOptions[] {
    const seriesKeys = this._paraState.model!.series.map(series => series.key);
    const seriesIndex = seriesKeys.indexOf(seriesKey);
    if (seriesIndex === -1) {
      return [];
    }
    if (seriesKeys.length === 2) {
      return [
        { seriesKey, part: 'only' },
        {
          seriesKey,
          part: 'pair',
          otherSeriesKey: seriesKeys[(seriesIndex + 1) % seriesKeys.length]!,
        },
      ];
    }
    if (seriesKeys.length === 3) {
      const nextSeriesKey = seriesKeys[(seriesIndex + 1) % seriesKeys.length]!;
      const prevSeriesKey = seriesKeys[(seriesIndex + seriesKeys.length - 1) % seriesKeys.length]!;
      return [
        { seriesKey, part: 'only' },
        { seriesKey, part: 'pair', otherSeriesKey: nextSeriesKey },
        { seriesKey, part: 'triple' },
        { seriesKey, part: 'pair', otherSeriesKey: prevSeriesKey },
      ];
    }
    return [];
  }

  private _matchesRegion(entry: Set<string>, region: VennPartNavNodeOptions): boolean {
    if (!entry.has(region.seriesKey)) {
      return false;
    }
    if (region.part === 'only') {
      return entry.size === 1;
    }
    if (region.part === 'triple') {
      return entry.size === this._paraState.model!.series.length;
    }
    if (!region.otherSeriesKey || !entry.has(region.otherSeriesKey)) {
      return false;
    }
    return entry.size === 2 || this._paraState.model!.series.length === 2;
  }

  protected _addSettingControls(): void {
    super._addSettingControls();
    this._paraState.settingControls.insert('type.venn.orientationAngleOffset');
    this._paraState.settingControls.insert('type.venn.insideLabels.contents');
    this._paraState.settingControls.insert('type.venn.outsideLabels.contents');
    this._paraState.settingControls.insert('type.venn.explode');
  }

  /*  protected _createNavMap() {
      super._createNavMap();
      const layer = this._navMap!.newLayer('circles');
      directions.forEach(dir => {
        this._navMap!.node('top', {})!.connect(dir, layer);
      });
      const nodes = this._paraState.model!.series.map((series, i) => {
        const node = new NavNode(layer, 'datapoint', {
          seriesKey: series.key,
          index: 0
        }, this._paraState);
        node.connect('out', this._navMap!.top.cursor!);
        node.connect('up', this._navMap!.top.cursor!);
  
        const regionOptions = this._regionOptionsForSeries(series.key);
        if (regionOptions.length) {
          const circleLayer = this._navMap!.newLayer(`circle-${series.key}`);
          const regionNodes = regionOptions.map(options => new NavNode(circleLayer, 'venn-part', options, this._paraState));
          regionNodes.forEach((regionNode, regionIndex) => {
            const nextRegion = regionNodes[(regionIndex + 1) % regionNodes.length]!;
            const prevRegion = regionNodes[(regionIndex + regionNodes.length - 1) % regionNodes.length]!;
            regionNode.connect('right', nextRegion, false);
            regionNode.connect('left', prevRegion, false);
            regionNode.connect('up', layer, false);
            regionNode.connect('out', layer, false);
          });
          node.connect('down', circleLayer, false);
        }
  
        return node;
      });
      nodes.slice(0, -1).forEach((node, i) => {
        node.connect('right', layer.get('datapoint', i + 1)!);
      });
      nodes.at(-1)!.connect('right', nodes[0]);
    } */

  async move(dir: Direction) {
    const dirStr = dir as string;
    if ((dirStr === 'shiftleft' || dirStr === 'shiftright')
      && this._navMap!.cursor!.isNodeType('venn-part')) {
      const allParts = this._paraState.model!.series.flatMap(series => this._regionOptionsForSeries(series.key));
      const cursor = this._navMap!.cursor;
      const currentIndex = allParts.findIndex(
        p => p.seriesKey === cursor.options.seriesKey
          && p.part === cursor.options.part
          && p.otherSeriesKey === cursor.options.otherSeriesKey
      );
      if (currentIndex !== -1) {
        const delta = dirStr === 'shiftright' ? 1 : -1;
        const nextIndex = (currentIndex + delta + allParts.length) % allParts.length;
        this._navMap!.goTo('venn-part', allParts[nextIndex]);
        this._paraState.postNotice('move', { dir, options: this._navMap!.cursor.options });
        return;
      }
    }
    await super.move(dir);
  }

  async navRunDidEnd(cursor: NavNode, quiet = false) {
    if (cursor.isNodeType('venn-part')) {
      if (!quiet) {
        this._paraState.announce([
          this._describeVennPart(cursor.options.seriesKey, cursor.options.part, cursor.options.otherSeriesKey)
        ]);
      }
    } else {
      await super.navRunDidEnd(cursor, quiet);
    }
  }

  private _describeVennPart(seriesKey: string, part: 'only' | 'pair' | 'triple', otherSeriesKey?: string): string {
    const allSeries = this._paraState.model!.series;
    const seriesLabel = this._paraState.model!.atKey(seriesKey)!.getLabel();
    const itemMap = new Map<string, Set<string>>();
    for (const s of allSeries) {
      for (const dp of s.datapoints) {
        const item = String(dp.facetValue('item') ?? '');
        if (!itemMap.has(item)) {
          itemMap.set(item, new Set());
        }
        if (dp.facetValue('membership') === 'included') {
          itemMap.get(item)!.add(s.key);
        }
      }
    }
    const region: VennPartNavNodeOptions = { seriesKey, part, otherSeriesKey };
    const items = [...itemMap.entries()]
      .filter(([, includedSeries]) => this._matchesRegion(includedSeries, region))
      .map(([item]) => item);
    const l10n = this._paraState.globalState.l10n;
    // Each part of the diagram has a whole sentence of its own, since other
    // languages can put the names in another order
    const itemList = items.join(', ');
    if (part === 'only') {
      return l10n.message('messages.visit.venn_only', { series: seriesLabel, items: itemList });
    }
    if (part === 'triple') {
      const allLabels = allSeries.map(series => series.getLabel()).join(', ');
      return l10n.message('messages.visit.venn_all', { series: allLabels, items: itemList });
    }
    const otherLabel = otherSeriesKey ? this._paraState.model!.atKey(otherSeriesKey)!.getLabel()
      : l10n.message('messages.visit.venn_other');
    return l10n.message('messages.visit.venn_pair', { first: seriesLabel, second: otherLabel, items: itemList });
  }

  playDatapoints(datapoints: PlaneDatapoint[]): Promise<void> {
    return this._sonifier.playDatapoints(datapoints, { invert: true, durationVariable: true });
  }

  playDir(dir: HorizDirection): void {
  }

  playRiff(datapoints: Datapoint[], order?: RiffOrder): Promise<void> {
    return Promise.resolve();
  }

  protected _sparkBrailleInfo() {
    const cursor = this._navMap!.cursor!;
    // Only a series or one of its datapoints has data to show
    const seriesKey = cursor.isNodeType('datapoint') || cursor.isNodeType('series')
      ? cursor.options.seriesKey
      : null;
    return {
      data: seriesKey === null
        ? '0'
        : JSON.stringify(this._paraState.model!.atKey(seriesKey)!.datapoints.map(dp => ({
            label: dp.facetValue('x') as string,
            value: dp.facetValueAsNumber('y')
          }))),
      isProportional: true,
      currentSeries: seriesKey ?? '',
      seriesKey
    };
  }

  // What the chart says when it's asked about where the reader is. The text is
  // in the language files (lib/assets/locales), under messages.explore and
  // messages.compare, so it can be translated. #1427 is about moving these
  // methods to ChartSignal's summarizer.
  queryData(): void {
    const l10n = this._paraState.globalState.l10n;
    const msgArray: string[] = [];

    const queriedNode = this._navMap!.cursor!;

    if (queriedNode.isNodeType('top')) {
      msgArray.push(l10n.message('messages.explore.chart', { title: this._paraState.title }));
    } else if (queriedNode.isNodeType('venn-part')) {
      msgArray.push(
        this._describeVennPart(
          queriedNode.options.seriesKey,
          queriedNode.options.part,
          queriedNode.options.otherSeriesKey,
        )
      );
    } else if (queriedNode.isNodeType('series')) {
      const seriesKey = queriedNode.options.seriesKey;
      const series = this._paraState.model!.atKey(seriesKey)!;
      const datapointCount = series.length;
      const seriesLabel = series.getLabel();
      msgArray.push(l10n.countMessage('messages.explore.series', datapointCount, { series: seriesLabel }));
    } else if (queriedNode.isNodeType('datapoint')) {

      const selectedDatapoints = this._paraState.selectedDatapoints;
      const seriesKey = queriedNode.options.seriesKey;
      const index = queriedNode.options.index;
      const datapoint = this._paraState.model!.atKey(seriesKey)!.datapoints[index];
      const datapointView = this._paraView.documentView!.chartLayers.dataLayer.datapointView(seriesKey, index)!;
      if (selectedDatapoints.size) {
        const selectedDatapointViews = Array.from(selectedDatapoints, (id) => {
          const cursor = datapointIdToCursor(id);
          return this._paraView.documentView!.chartLayers.dataLayer.datapointView(cursor.seriesKey, cursor.index)!;
        });
        const selectionMsgArray = describeSelections(
          l10n,
          datapointView,
          selectedDatapointViews
        );
        msgArray.push(...selectionMsgArray);
      } else {
        const series = this._paraState.model!.atKey(seriesKey)!;
        // KNOWN ISSUE: `percent` gets the x value, which is the slice's or
        // item's name, not a percentage. It was that way before the text moved
        // to the language files.
        msgArray.push(l10n.message('messages.explore.percent_of_chart', {
          percent: formatXYDatapointX(datapoint, 'raw'),
          index: queriedNode.options.index + 1,
          count: series.length,
        }));
        if (this._paraState.model!.multi) {
          msgArray.push(l10n.message('messages.explore.percent_of_series', {
            series: series.getLabel(),
            percent: formatXYDatapointX(datapoint, 'raw'),
            index: queriedNode.options.index + 1,
            count: series.length,
          }));
        }
      }
      const minMaxMsgArray = getDatapointMinMax(
        l10n,
        this._paraState.model!,
        datapoint.facetValueAsNumber('y')!,
        seriesKey
      );
      msgArray.push(...minMaxMsgArray);
    }
    this._paraState.announce(msgArray);
  }

}
