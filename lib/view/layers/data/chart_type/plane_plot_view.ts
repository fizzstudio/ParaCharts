/* ParaCharts: XY Charts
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
import {
  DataLayer,
} from '../data_layer';
import { type DataLayerContext } from '../../../view_context';
import { Popup } from '../../../popup';
import { PathShape } from '../../../shape';
import { Vec2, moveCrosshairLabel } from '../../../../common';
// Which edges a crosshair's value labels go on (crosshair.labelSide)
import { crosshairLabelSides, roomAroundPlot } from '../../../crosshair_label_sides';
// Who a popup or crosshair belongs to (popup_store.ts)
import { type PopupOwner } from '../../../../state/popup_store';
import { ConfigSetting } from '../../../../config/config_types';
import { SeriesView } from '../../../data/series';
import { type PlaneChartInfo } from '../../../../chart_types/plane_chart';
import { DatapointView } from '../../../data/datapoint';
import { PlaneDatapoint, type Intersection } from '@fizz/chartsignal-internal';
import { type BaseChartInfo } from '../../../../chart_types/base_chart';
// The one check of popup.activation (see popup_activation.ts)
import { popupsOn, pointerCrosshairOn } from '../../../popup_activation';
import { ParaView } from '../../../../paraview';

export type DatapointViewType<T extends PlaneDatapointView> =
  (new (...args: any[]) => T);

/**
 * Abstract base class for charts with X and Y axes.
 */
export abstract class PlanePlotView extends DataLayer {
  constructor(
    paraview: DataLayerContext,
    width: number,
    height: number,
    dataLayerIndex: number,
    chartInfo: BaseChartInfo
  ) {
    super(paraview, width, height, dataLayerIndex, chartInfo);
    this.log = getLogger("PlanePlotView");
  }

  get datapointViews() {
    return super.datapointViews as PlaneDatapointView[];
  }

  get visitedDatapointViews() {
    return super.visitedDatapointViews as PlaneDatapointView[];
  }

  get selectedDatapointViews() {
    return super.selectedDatapointViews as PlaneDatapointView[];
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting): void {
    // Under the settings this chart uses: a step line chart's are type.line's
    const configType = this.paraview.paraState.chartInfo.configType;
    if ([`type.${configType}.minYValue`, `type.${configType}.maxYValue`].includes(path)) {
      this.paraview.paraState.createChartInfo();
      this.paraview.paraState.chartInfo.setParaView(this.paraview as ParaView);
      this.paraview.paraState.comboChartInfo?.setParaView(this.paraview as ParaView);
      this.paraview.paraState.resetLegendID();
      this.paraview.paraState.resetMarkerID();
      this.paraview.paraState.chartInfo.setup().then(() => {
        this.paraview.createDocumentView();
        this.paraview.requestUpdate();
      })
    }
    super.settingDidChange(path, oldValue, newValue);
  }

  /**
   * The datapoint (of the first series) a pointer at `x` is on, for charts
   * where only the horizontal distance counts. Overridden by StepLinePlotView.
   */
  protected _datapointAtX(x: number): PlaneDatapointView {
    const points = this.datapointViews;
    const distances = points.map(dp => Math.abs(dp.x - x));
    return points[distances.indexOf(Math.min(...distances))];
  }

  /**
   * Which of the datapoints at one place a pointer at `x`, `y` is on, for
   * charts where that's the nearest. Overridden by AreaPlotView.
   */
  protected _closestInY(points: PlaneDatapointView[], _x: number, y: number): PlaneDatapointView {
    return points.toSorted((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
  }

  /**
   * Which of the vertical bars at one place a pointer at `y` is on.
   * Overridden by LollipopPlotView.
   */
  protected _stackedAtY(stacked: PlaneDatapointView[], y: number): PlaneDatapointView {
    return stacked.find(p => p.y < y && p.y + p.height + this.paraview.paraState.config.type.bar.barGap > y)
      ?? stacked.toSorted((a, b) => a.y - b.y)[0];
  }

  pointerMove() {
    const coords = this.paraview.paraState.pointerCoords;
    const type = this.paraview.paraState.type;
    // Hover also runs when only the crosshair is on, so it can show without
    // popups (then with just its axis value labels)
    const config = this.paraview.paraState.config;
    // Popups on hover? (one shared check: popup_activation.ts)
    const showPopups = config.chart.isShowPopups && popupsOn(config, 'onHover');
    // The pointer's crosshair: not in focus mode with popups on, where the
    // keyboard's crosshair is the one shown (why: popup_activation.ts)
    const showCrosshair = pointerCrosshairOn(config);
    if ((showPopups || showCrosshair)
      && !config.ui.isTourGuideEnabled
    ) {
      if (coords.x > 0 && coords.x < this.width && coords.y > 0 && coords.y < this.height) {
        const points = this.datapointViews;
        const { drawsSeriesLines: isLine, hasVerticalBars } = this.paraview.paraState.chartInfo;
        let distances: number[] = [];
        if (isLine) {
          // Found by _datapointAtX() below
        }
        else if (hasVerticalBars || ['waterfall', 'histogram'].includes(type)) {
          distances = points.map((dp, i) => Number(Math.abs((dp.x + dp.width / 2 - coords.x) ** 2)));
        }
        else if (['bar'].includes(type)) {
          distances = points.map(dp => Number(Math.abs((dp.centerY - coords.y) ** 2)));
        }
        else if (['heatmap'].includes(type)) {
          distances = points.map((dp, i) => Number(Math.abs((dp.x + dp.width / 2 - coords.x) ** 2 + (dp.y + dp.height / 2 - coords.y) ** 2)));
        }
        else {
          distances = points.map((dp, i) => Number(Math.abs((dp.x - coords.x) ** 2 + (dp.y - coords.y) ** 2)));
        }
        let nearestPoint = isLine
          ? this._datapointAtX(coords.x)
          : points[distances.indexOf(Math.min(...distances))];
        if (nearestPoint.cousins.length > 0) {
          if (hasVerticalBars || type === 'histogram') {
            // Only the ones stacked with it. Side by side, the others are in
            // places of their own.
            const stacked = nearestPoint.withCousins.filter(p => Math.abs(p.x - nearestPoint.x) < 0.5);
            nearestPoint = this._stackedAtY(stacked, coords.y);
          } else if (type === 'bar') {
            nearestPoint = nearestPoint.withCousins.find(p =>
              p.x <= coords.x && p.right >= coords.x
              && p.y <= coords.y && p.bottom >= coords.y
            ) ?? nearestPoint.withCousins.sort((a, b) =>
              Math.abs(a.centerY - coords.y) - Math.abs(b.centerY - coords.y)
            )[0];
          }
          else {
            nearestPoint = this._closestInY(nearestPoint.withCousins, coords.x, coords.y);
          }
        }
        if (showCrosshair) {
          if (config.crosshair.target !== 'pointer') {
            nearestPoint.popup?.remove();
            // 'allDatapoints' marks every series at this x-value on
            // multi-series line charts (chord mode); 'closestDatapoint' only
            // the nearest one
            const isChord = config.crosshair.target === 'allDatapoints'
              && isLine && (this.paraview.paraState.model!.series.length > 1);
            this.removeDatapointPopup(nearestPoint);
            // The pointer's crosshair replaces the pointer's last one, and
            // only that: a crosshair locked by keyboard or placed by the
            // API belongs to another owner and stays
            this.paraview.paraState.crosshairStore.clear('hover');
            // Likewise its popup replaces the pointer's last popup. Without
            // this, moving over the plot between datapoints (above the bars,
            // say) left one popup per datapoint passed: a datapoint removes
            // its popup only when the pointer leaves its own shape, which it
            // never entered. Line and candlestick charts clear the same way.
            this.paraview.paraState.popupStore.clear('hover');
            // The datapoint (or chord) popup only when popups are on. No
            // note: the pointer's crosshair popup shows only the value, not
            // the point's annotations, which the keyboard's crosshair popup
            // does carry (PopupLayer.addPopups()). Decided with Doug: only
            // navigation popups carry annotation text, for now. To change
            // it, pass navigationPopupNote() for nearestPoint here, and
            // leave out the point's separate annotation popups the way
            // focusPopupCarriesAnnotations() does for the keyboard.
            this.makeCrosshairsLocked([nearestPoint], 'hover', isChord, showPopups);
          }
          else {
            this.makeCrosshairsAtPointer(nearestPoint);
          }
        }
      }
    }
  }

  // A crosshair line's look comes from the crosshair.* settings (color,
  // thickness, dashed or solid)
  protected _styleCrosshairLine(line: PathShape) {
    const { color, width, lineStyle } = this.paraview.paraState.config.crosshair;
    line.classInfo = { 'crosshair': true };
    line.styleInfo = {
      ...line.styleInfo,
      stroke: color,
      strokeWidth: width,
      // Dashes scale with the thickness, so thick lines stay readable
      strokeDasharray: lineStyle === 'dashed' ? `${width * 8} ${width * 8}` : 'none',
    };
  }

  /**
   * The room between each edge of the plot and the SVG's edge
   * (crosshair_label_sides.ts). The plot sits inside the document's
   * padding, offset by the chart layers' position, as the pointer code
   * reckons it (pointermanager.ts). The SVG's size is its viewBox, read
   * from the element once it's drawn, before that the document's size
   * with its padding.
   */
  protected _roomAroundPlot() {
    const document = this.paraview.documentView!;
    const layers = document.chartLayers;
    const viewBox = this.paraview.root?.viewBox.baseVal;
    const svg = viewBox && viewBox.width > 0
      ? { width: viewBox.width, height: viewBox.height }
      : {
        width: document.padding.left + document.width + document.padding.right,
        height: document.padding.top + document.height + document.padding.bottom,
      };
    return roomAroundPlot({
      x: document.padding.left + layers.x,
      y: document.padding.top + layers.y,
      width: this.width,
      height: this.height,
    }, svg);
  }

  /**
   * A crosshair's value labels, on the edges crosshair.labelSide picks
   * (crosshair_label_sides.ts): `xLabel` where the vertical line meets the
   * bottom and/or top edge, and each of `yLabels` where its horizontal line
   * meets the left and/or right edge. Leave either out for no such label.
   *
   * One place to make them: the three crosshair builders below made each
   * label by hand, nine near-identical copies, all at the bottom and left.
   */
  protected _crosshairLabels(
    xLabel: { text: string; x: number } | undefined,
    yLabels: { text: string; y: number }[],
  ): Popup[] {
    const config = this.paraview.paraState.config;
    const sides = crosshairLabelSides(config.crosshair.labelSide,
      config.axis.horiz.position, config.axis.vert.position);
    // One label, as each copy made it: black text in a white box. `inbounds`:
    // whether the popup keeps itself inside the plot when it's made, which
    // the x-value labels did (left and right) and the y-value labels didn't
    const label = (text: string, x: number, y: number, inbounds: boolean) =>
      new Popup(this.paraview, {
        text, x, y, margin: 0, inbounds, fill: 'black',
      }, { shape: 'box', fill: 'hsl(0, 0%, 100%)' });
    const room = this._roomAroundPlot();
    const { upPadding, downPadding, leftPadding, rightPadding } = config.popup;
    // A label for each edge asked for: outside the plot if it fits before
    // the SVG's edge, else just inside the plot's edge. How far it reaches
    // past the edge: the 11px gap, its text, and its box's padding.
    const place = (popup: Popup, edge: 'top' | 'bottom' | 'left' | 'right') => {
      const reach = 11 + (edge === 'top' ? popup.grid.height + upPadding
        : edge === 'bottom' ? popup.grid.height + downPadding
          : edge === 'left' ? popup.grid.width + leftPadding
            : popup.grid.width + rightPadding);
      moveCrosshairLabel(popup, edge, reach <= room[edge], this.width, this.height);
      return popup;
    };
    const labels: Popup[] = [];
    if (xLabel) {
      // Each is made at the bottom edge, then moved to its edge
      for (const edge of ['bottom', 'top'] as const) {
        if (sides[edge]) {
          labels.push(place(label(xLabel.text, xLabel.x, this.height, true), edge));
        }
      }
    }
    for (const yLabel of yLabels) {
      // Each is made at the left edge, then moved to its edge
      for (const edge of ['left', 'right'] as const) {
        if (sides[edge]) {
          labels.push(place(label(yLabel.text, 0, yLabel.y, false), edge));
        }
      }
    }
    return labels;
  }

  /**
   * Add a crosshair locked to each of these datapoints, and (unless `popup`
   * is false) each one's popup, or chord popup. Both go in `owner`'s group:
   * 'hover' for the pointer, 'focus' for the keyboard, 'highlight' for
   * crosshairs placed by the API.
   *
   * Adds only: the caller clears its own group first if these replace
   * earlier ones. (This used to remove every crosshair first, whoever's, so
   * the keyboard's crosshair removed the pointer's and the other way round.)
   */
  // `owner` replaces a `focus` flag, which could only say keyboard or not
  // `note`: a line after each datapoint popup's value (an annotation's
  // text). The keyboard's crosshair passes its point's unselected
  // annotations' text (PopupLayer); the pointer's passes none (see
  // pointerMove() above).
  makeCrosshairsLocked(datapointViews: PlaneDatapointView[], owner: PopupOwner, chord?: boolean, popup: boolean = true, note?: string) {
    const chartInfo = this.chartInfo as PlaneChartInfo;
    const type = this.paraview.paraState.type;
    for (let nearestPoint of datapointViews) {
      if (popup) {
        if (chord) {
          this.addChordPopup(nearestPoint, owner);
        }
        else {
          nearestPoint.addDatapointPopup({ owner, note });
        }
      }
      let horizLines: PathShape[] = [];
      // What the labels say and where: the vertical line's x-value, and
      // each horizontal line's y-value (made by _crosshairLabels() below)
      let xLabel: { text: string; x: number } | undefined;
      const yLabels: { text: string; y: number }[] = [];
      let vertLine = new PathShape(this.paraview, {
        points: [new Vec2(nearestPoint.x, 0),
        new Vec2(nearestPoint.x, this.height),],
        fill: "black",
        stroke: "black"
      });
      if (['bar', 'waterfall', 'column', 'lollipop', 'histogram', 'heatmap'].includes(type)) {
        vertLine = new PathShape(this.paraview, {
          points: [new Vec2(nearestPoint.x + nearestPoint.width / 2, 0),
          new Vec2(nearestPoint.x + nearestPoint.width / 2, this.height),],
          fill: "black",
          stroke: "black"
        });
      }
      let horizLine = new PathShape(this.paraview, {
        points: [
          new Vec2(0, nearestPoint.symbolY),
          new Vec2(this.width, nearestPoint.symbolY),
        ],
        fill: "black",
        stroke: "black"
      });
      horizLines.push(horizLine);
      if (type == 'bar') {
        const valueX = nearestPoint.datapoint.facetValueAsNumber('y')! < 0
          ? nearestPoint.left
          : nearestPoint.right;
        vertLine = new PathShape(this.paraview, {
          points: [new Vec2(valueX, 0), new Vec2(valueX, this.height)],
          fill: "black",
          stroke: "black"
        });
        horizLine = new PathShape(this.paraview, {
          points: [new Vec2(0, nearestPoint.centerY), new Vec2(this.width, nearestPoint.centerY)],
          fill: "black",
          stroke: "black"
        });
        horizLines = [horizLine];
        // Horizontal bars: the value runs across, the category down
        xLabel = { text: chartInfo.valueLabel(nearestPoint.datapoint), x: valueX };
        yLabels.push({ text: String(nearestPoint.datapoint.facetBox("x")!.raw), y: nearestPoint.centerY });
      }
      else if (type == 'waterfall') {
        let sum = 0
        for (let i = 0; i < nearestPoint.index + 1; i++) {
          sum += Number(this.paraview.paraState.model!.series[0].rawData[i]!.y)
        }
        const semanticHeight = nearestPoint.datapoint.facetValueAsNumber('y')! >= 0
          ? nearestPoint.y
          : nearestPoint.y + nearestPoint.height
        horizLines = []
        let horiz = new PathShape(this.paraview, {
          points: [
            new Vec2(0, semanticHeight),
            new Vec2(this.width, semanticHeight),
          ],
          fill: "black",
          stroke: "black"
        });
        horizLines.push(horiz);
        // The running total, with this bar's own change in brackets
        xLabel = {
          text: String(chartInfo.facetTickLabelValues("x")[nearestPoint.index]),
          x: nearestPoint.x + nearestPoint.width / 2,
        };
        yLabels.push({
          text: `${sum.toFixed(1)} (${String(nearestPoint.datapoint.facetBox("y")!.raw)})`,
          y: semanticHeight,
        });
      }
      else {
        const isColumn = ['column', 'lollipop', 'histogram'].includes(this.paraview.paraState.type);
        // Every other chart: the point's x-value where the vertical line
        // meets the plot's edge (from a column's middle), and its y-value
        // where the horizontal line does
        xLabel = {
          text: String(nearestPoint.datapoint.facetBox("x")!.raw),
          x: isColumn ? nearestPoint.x + nearestPoint.width / 2 : nearestPoint.x,
        };
        yLabels.push({ text: chartInfo.valueLabel(nearestPoint.datapoint), y: nearestPoint.symbolY });
        if (chord) {
          for (let cousin of nearestPoint.cousins) {
            // Each other series at this x-value gets its own line and label
            yLabels.push({ text: String(cousin.datapoint.facetBox("y")!.raw), y: cousin.y });
            let horizCousin = new PathShape(this.paraview, {
              points: [
                new Vec2(0, cousin.y),
                new Vec2(this.width, cousin.y),
              ],
              fill: "black",
              stroke: "black"
            });
            horizLines.push(horizCousin);
          }
        }
      }
      // The labels, on the sides crosshair.labelSide picks (each label
      // was moved below the plot or left of it here before, always)
      const labels = this._crosshairLabels(xLabel, yLabels);
      for (let line of [vertLine, ...horizLines]) {
        this._styleCrosshairLine(line);
      }
      // Each crosshair under its own point's id. It was datapointViews[0].id
      // for every point in this loop; harmless in an array, but the store
      // keeps one item per id, so locked crosshairs on several points would
      // have replaced each other, leaving only the last. It goes in its
      // owner's group.
      this.paraview.paraState.crosshairStore.add(owner, { id: nearestPoint.id, popups: [vertLine, ...horizLines, ...labels] });
    }
    this.paraview.requestUpdate();
  }

  makeCrosshairsAtPointer(nearestPoint: PlaneDatapointView) {
    const chartInfo = this.chartInfo as PlaneChartInfo;
    const coords = this.paraview.paraState.pointerCoords;
    const isBar = this.paraview.paraState.type == 'bar' ? true : false;
    const x = coords.x;
    const y = coords.y;
    const vertLine = new PathShape(this.paraview, {
      points: [new Vec2(x, 0),
      new Vec2(x, this.height),],
      fill: "black",
      stroke: "black"
    });
    let horizLine = new PathShape(this.paraview, {
      points: [
        new Vec2(0, y),
        new Vec2(this.width, y),
      ],
      fill: "black",
      stroke: "black"
    });
    const vertProportion = isBar
      ? (x / this.width) * (chartInfo.yRangeInfo!.interval.end - chartInfo.yRangeInfo!.interval.start)
      + chartInfo.yRangeInfo!.interval.start
      : ((this.height - y) / this.height)
      * (chartInfo.yRangeInfo!.interval.end - chartInfo.yRangeInfo!.interval.start)
      + chartInfo.yRangeInfo!.interval.start;
    let horizText = '';
    if (chartInfo.xRangeInfo) {
      horizText = ((x / this.width) * (chartInfo.xRangeInfo.interval.end - chartInfo.xRangeInfo.interval.start) + chartInfo.xRangeInfo.interval.start).toFixed(2);
    }
    else {
      horizText = String(nearestPoint.datapoint.facetBox("x")!.raw);
    }

    const valueText = vertProportion.toFixed(2) + (chartInfo.isValueAxisPercent ? '%' : '');

    // The labels, on the sides crosshair.labelSide picks
    const labels = this._crosshairLabels(
      { text: isBar ? valueText : horizText, x },
      [{ text: isBar ? String(nearestPoint.datapoint.facetBox("x")!.raw) : valueText, y }]);
    // The crosshair that follows the pointer replaces the pointer's last
    // crosshair, and only that (it replaced every crosshair before)
    this.paraview.paraState.crosshairStore.clear('hover');
    for (let line of [vertLine, horizLine]) {
      this._styleCrosshairLine(line);
    }
    this.paraview.paraState.crosshairStore.add('hover', { id: `crosshair-${nearestPoint.id}`, popups: [...labels, vertLine, horizLine] });
  }


  /**
   * Where two series cross, in pixels (before a horizontal bar chart's axes
   * are swapped), or null if they don't cross where they're drawn. Overridden
   * by StepLinePlotView and AreaPlotView.
   */
  crossingPosition(intersection: Intersection): Vec2 | null {
    const { start, end } = (this.chartInfo as PlaneChartInfo).yRangeInfo!.interval;
    const points = this.paraview.paraState.model!.series[0].datapoints;
    const first = points[0].facetValueAsNumber('x')!;
    const last = points.at(-1)!.facetValueAsNumber('x')!;
    return new Vec2(
      (intersection.independentValue - first) / (last - first) * this.width,
      this.height - (intersection.dependentValue - start) / (end - start) * this.height);
  }

  /**
   * How far down a trend line's end is, at one of a series' datapoints.
   * Overridden by AreaPlotView.
   */
  lineY(seriesKey: string, index: number): number {
    const { start, end } = (this.chartInfo as PlaneChartInfo).yRangeInfo!.interval;
    const value = this.paraview.paraState.model!.atKey(seriesKey)!.datapoints[index].facetValueNumericized('y')!;
    return this.height - (value - start) / (end - start) * this.height;
  }

  /**
   * The corners of the line drawn through some of a series' datapoints.
   * Overridden by StepLinePlotView.
   */
  lineThrough(datapointViews: readonly { x: number, y: number }[]): Vec2[] {
    return datapointViews.map(({ x, y }) => new Vec2(x, y));
  }

  /**
   * Add a crosshair at a place in the plot (an intersection, a data-space
   * point given by the API) to `owner`'s group. Adds only; the owner clears
   * its group when it rebuilds it.
   */
  makeCrosshairsAtPixelsCoords(x: number, y: number, id: string, owner: PopupOwner) {
    const chartInfo = this.chartInfo as PlaneChartInfo;
    const isBar = this.paraview.paraState.type == 'bar' ? true : false;
    if (isBar) {
      const categoryY = x;
      x = this.width - y;
      y = categoryY;
    }
    const vertLine = new PathShape(this.paraview, {
      points: [new Vec2(x, 0),
      new Vec2(x, this.height),],
      fill: "black",
      stroke: "black"
    });
    const horizLine = new PathShape(this.paraview, {
      points: [
        new Vec2(0, y),
        new Vec2(this.width, y),
      ],
      fill: "black",
      stroke: "black"
    });
    for (let line of [vertLine, horizLine]) {
      this._styleCrosshairLine(line);
    }
    // Each label only if its axis has a numeric range to read it from
    let xLabel: { text: string; x: number } | undefined;
    const yLabels: { text: string; y: number }[] = [];
    if (chartInfo.xRangeInfo) {
      let horizText = ((x / this.width) * (chartInfo.xRangeInfo.interval.end - chartInfo.xRangeInfo.interval.start) + chartInfo.xRangeInfo.interval.start).toFixed(2);
      // At the plot's bottom edge, like every other x-value label. (It was
      // made at `this.width` on horizontal bar charts, which is the bottom
      // edge only when the plot is square.)
      xLabel = { text: horizText, x };
    }
    if (chartInfo.yRangeInfo) {
      const vertProportion = isBar
        ? (x / this.width) * (chartInfo.yRangeInfo.interval.end - chartInfo.yRangeInfo.interval.start)
        + chartInfo.yRangeInfo.interval.start
        : ((this.height - y) / this.height)
        * (chartInfo.yRangeInfo.interval.end - chartInfo.yRangeInfo.interval.start)
        + chartInfo.yRangeInfo.interval.start;
      yLabels.push({ text: vertProportion.toFixed(2), y });
    }
    // The labels, on the sides crosshair.labelSide picks
    const labels = this._crosshairLabels(xLabel, yLabels);
    // Under the id the caller gives (each intersection has its own). It was
    // the literal string `id` for every call; the store keeps one item per
    // id, so every intersection's crosshair but the last would have been
    // replaced. It goes in its owner's group.
    this.paraview.paraState.crosshairStore.add(owner, { id, popups: [...labels, vertLine, horizLine] });
  }

  addChordPopup(datapoint: PlaneDatapointView, owner: PopupOwner) {
    let datapointViews = datapoint.withCousins;
    let text = '';
    for (let dpView of datapointViews) {
      text = text.concat(`${dpView.series.label}: ${this.paraview.documentView!.chartLayers!.dataLayer.chartInfo.datapointText(dpView.datapoint)}\n`);
    }
    const dpView = datapointViews[0];
    const items = this.paraview.documentView?.chartLayers.dataLayer.chartInfo.popuplegend()!;
    this.paraview.documentView?.chartLayers.backgroundAnnotationLayer.render()!;
    const popup = new Popup(this.paraview,
      {
        text,
        x: dpView!.x,
        y: dpView!.y,
        id: this.id,
        colorIndex: dpView!.colorIndex,
        type: "chord",
        items,
        points: datapointViews
      },
      {
        fill: "hsl(0, 0%, 100%)"
        ,
        stroke: "hsl(0, 0%, 0%)"
      });
    // Into its owner's group (a `focus` flag chose the list before)
    this.paraview.paraState.popupStore.add(owner, popup);
  }

  protected _newSeriesView(seriesKey: string) {
    return new PlaneSeriesView(this, seriesKey);
  }
  /*
  protected get _eventActions(): Actions<this> {
    return {
      ...super._eventActions,
      // User attempted to move past series endpoint in chord mode
      series_endpoint_reached: function() {
        todo().controller.announce('On final point.');
      },
      // User attempted to move past endpoint of final series
      final_series_endpoint_reached: function() {
        todo().controller.appendAnnouncement('Press the up arrow to go to the previous series, or the left arrow to go to the previous point in this series');
        todo().controller.announce('On final point of final series.');
      },
      // User attempted to move up from first series
      first_series_reached: function() {
        todo().controller.appendAnnouncement('Press the down arrow to go to the next series, or the left or right arrow to explore this series');
        todo().controller.announce('On first series.');
      },
      // User attempted to move down from final series
      final_series_reached: function() {
        todo().controller.appendAnnouncement('Press the up arrow to go to the previous series, or the left or right arrow to explore this series');
        todo().controller.announce('On final series.');
      },
      // User attempted to move up or down while on the root nav point
      no_series: function() {
        todo().controller.announce('No series selected.');
      },
      chord_mode_no_up_down: function() {
        todo().controller.announce('Cannot switch series in chord mode.');
      },
    };
  }*/

  /*compareDatapoints(datapoint1: XYDatapointView, datapoint2: XYDatapointView) :
    {
      comparator: string,
      diff: number
    }
  {
    // TODO: localize this text output
    // TODO: move this to some statistical / NLP module
    const value1 = datapoint1.datapoint.y;
    const value2 = datapoint2.datapoint.y;
    const result = value1.compare(value2);
    let comparator = '';
    if (result.relationship === 'equal') {
      comparator = 'equal to';
    } else {
      comparator = (result.relationship === 'greater') ? 'greater than' : 'less than';
    }
    return {
      comparator,
      diff: result.diff!
    };
  }

  capitalize(string: string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
  }*/

}

type Mutable<Type> = {
  -readonly [Property in keyof Type]: Type[Property];
};

/**
 * Abstract base class for a view representing an entire series on an XYChart.
 * @public
 */

export class PlaneSeriesView extends SeriesView {

  declare protected _children: PlaneDatapointView[];
  declare chart: PlanePlotView;

  get children(): readonly PlaneDatapointView[] {
    return super.children as PlaneDatapointView[];
  }

  get siblings(): readonly this[] {
    return super.siblings as this[];
  }

}

/**
 * Abstract base class for chart views representing XYChart datapoint values
 * (e.g., points, bars, etc.).
 * @public
 */

export abstract class PlaneDatapointView extends DatapointView {

  declare readonly chart: PlanePlotView;
  declare _datapoint: PlaneDatapoint;

  protected centroid?: string;

  constructor(seriesView: SeriesView) {
    super(seriesView);
  }

  // override to get more specific return type
  get datapoint(): PlaneDatapoint {
    return super.datapoint as PlaneDatapoint;
  }

}