import { PlotLayer } from '../layer';
import { View, Container } from '../../base_view';
import { DataLayerContext, type ViewContext } from '../../view_context';
import { RectShape, PathShape, Shape } from '../../shape';
import { Vec2 } from '../../../common/vector';
import { datapointIdToCursor } from '../../../state/parastate';
import { PlaneChartInfo } from '../../../chart_types';
import { type ScatterPlotView } from '../data/chart_type/scatter_plot_view';
import { TrendLineView } from '../data/chart_type/point_plot_view';
import { ConfigSetting, MarkerConfig } from '../../../config/config_types';
import { svg } from 'lit';
import { ParaView } from '../../../paraview';
import { SettingsManager } from '../../../state';
import { LinePlotView, LineSection, PlaneDatapointView, PlanePlotView } from '../data';
import { Threshold } from './threshold';
import { ParaChart } from '../../../parachart/parachart';
import { ArrowAnnotation, DatapointAnnotation, PlaneModel, ThresholdAnnotation } from '@fizz/chartsignal-internal';
import { DataSymbol } from '../../symbol';
import { ArrowShape } from '../../shape/arrow';

export type AnnotationType = 'foreground' | 'background';

export class AnnotationLayer extends PlotLayer {
  protected _groups = new Map<string, DecorationGroup>();

  constructor(paraview: ViewContext, width: number, height: number, public readonly type: AnnotationType) {
    super(paraview, width, height);
    // (This layer no longer listens for page notices. Setting up the
    // chart's annotations, thresholds, and arrows is done once per document
    // view, for its own chart only, by DocumentView calling
    // setUpModelAnnotations() below; see there for why.)
  }

  protected _createId() {
    return super._createId(`${this.type}-annotation`);
  }

  group(name: string) {
    return this._groups.get(name);
  }

  addGroup(name: string, okIfExist = false) {
    if (this._groups.has(name)) {
      if (okIfExist) {
        return;
      }
      throw new Error(`group '${name}' already exists`);
    }
    this._groups.set(name, new DecorationGroup(this.paraview, name));
    this.append(this._groups.get(name)!);
  }

  removeGroup(name: string, okIfNotExist = false) {
    if (this._groups.has(name)) {
      this._groups.get(name)?.children.forEach(c => c.remove())
      this._groups.get(name)?.remove();
      this._groups.delete(name);
    } else if (okIfNotExist) {
      return;
    }
    else {
      throw new Error(`group '${name}' does not exist`);
    }
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting): void {
    if (['ui.isLowVisionModeEnabled'].includes(path)) {
      if (!oldValue) {
        this.paraview.paraState._selectedAnnotations = [];
      }
    }
  }

  /** The backgrounds of the regions between thresholds, which go behind the data */
  addThresholdRegions() {
    if (this.paraview.paraState.thresholds.length == 0) {
      return;
    }
    const backgroundHighlights: RectShape[] = [];
    const addDef = (keyIndex: number, x: number, y: number, width: number, height: number) => {
      const key = `marker-clip-${keyIndex}`;
      (this.paraview as ParaView).removeDef(key);
      this.paraview.addDef(key, svg`
                <clipPath id=${key}>
                  <rect x=${x} y=${y} width=${width} height=${height}></rect>
                </clipPath>
              `);
      const fillColor = this.paraview.paraState.colors.palettes[this.paraview.paraState.colors.indexOfPalette('semantic')].colors.find(c => c.name == 'negative');
      const rect = new RectShape(this.paraview, {
        x: x,
        y: y,
        width: width,
        height: height,
        opacity: .15,
        fill: fillColor?.value
      })
      rect.options.click = (e) => {
        const paraview = this.paraview as DataLayerContext
        (paraview.paraChart as ParaChart).controlPanel.annotationPanel.markerDialogRef.value?.show(keyIndex).then(() => { (paraview.paraChart as ParaChart).controlPanel.annotationPanel.markerDialogRef.value!.tempMarkerIndex = undefined })
      }
      backgroundHighlights.push(rect);
    }
    const sortedHorizThresholds = this.paraview.paraState.thresholds.filter(t => t.orientation == 'horiz').sort((a, b) => b.align - a.align);
    const sortedVertThresholds = this.paraview.paraState.thresholds.filter(t => t.orientation == 'vert').sort((a, b) => a.align - b.align);
    let runningY = 0;
    let runningX = 0;
    const clWidth = this.paraview.documentView!.chartLayers.width;
    const clHeight = this.paraview.documentView!.chartLayers.height;
    if (sortedHorizThresholds.length > 0 && sortedVertThresholds.length == 0) {
      //Only horizontal thresholds
      for (let i = 0; i < sortedHorizThresholds.length; i++) {
        const threshold = sortedHorizThresholds[i]
        threshold.classInfo = { 'threshold': true };
        const clipBox = threshold.highlightPoints()!;
        const newX = clipBox[0].start * clWidth;
        const newY = clipBox[1].start * clHeight;
        const height = (clipBox[1].start) * clHeight - runningY;
        addDef(i, newX, runningY, clWidth, height);
        runningY = newY;
      }
      const height = clHeight - runningY;
      addDef(sortedHorizThresholds.length, 0, runningY, clWidth, height);
    }
    else if (sortedHorizThresholds.length == 0 && sortedVertThresholds.length > 0) {
      //Only vertical thresholds
      for (let i = 0; i < sortedVertThresholds.length; i++) {
        const threshold = sortedVertThresholds[i]
        threshold.classInfo = { 'threshold': true };
        const clipBox = threshold.highlightPoints()!;
        const newX = clipBox[0].start * clWidth;
        const width = (clipBox[0].start) * clWidth - runningX;
        addDef(i, runningX, runningY, width, clHeight);
        runningX = newX
      }
      const width = clWidth - runningX;
      addDef(sortedVertThresholds.length, runningX, 0, width, clHeight);
    }
    else {
      //Horizontal and vertical thresholds
      for (let vertIndex = 0; vertIndex < sortedHorizThresholds.length + 1; vertIndex++) {
        let runningX = 0;
        let newY = 0;
        let newX = 0;
        for (let horizIndex = 0; horizIndex < sortedVertThresholds.length + 1; horizIndex++) {
          const id = horizIndex + vertIndex * (sortedVertThresholds.length + 1);
          if (vertIndex < sortedHorizThresholds.length && horizIndex < sortedVertThresholds.length) {
            const horizThreshold = sortedHorizThresholds[vertIndex];
            const vertThreshold = sortedVertThresholds[horizIndex];
            const horizClipBox = horizThreshold.highlightPoints()!;
            const vertClipBox = vertThreshold.highlightPoints()!;
            newX = vertClipBox[0].start * clWidth;
            newY = horizClipBox[1].start * clHeight;
            const width = (vertClipBox[0].start) * clWidth - runningX;
            const height = (horizClipBox[1].start) * clHeight - runningY;
            addDef(id, runningX, runningY, width, height);
          }
          else if (vertIndex == sortedHorizThresholds.length && horizIndex == sortedVertThresholds.length) {
            newX = runningX;
            newY = runningY;
            const width = clWidth - runningX;
            const height = clHeight - runningY;
            addDef(id, runningX, runningY, width, height);
          }
          else if (vertIndex == sortedHorizThresholds.length) {
            const vertThreshold = sortedVertThresholds[horizIndex];
            const vertClipBox = vertThreshold.highlightPoints()!;
            newX = vertClipBox[0].start * clWidth;
            newY = runningY;
            const width = (vertClipBox[0].start) * clWidth - runningX;
            const height = clHeight - runningY;
            addDef(id, runningX, runningY, width, height);
          }
          else if (horizIndex == sortedVertThresholds.length) {
            const horizThreshold = sortedHorizThresholds[vertIndex];
            const horizClipBox = horizThreshold.highlightPoints()!;
            newX = runningX;
            newY = horizClipBox[1].start * clHeight;
            const width = clWidth - runningX;
            const height = (horizClipBox[1].start) * clHeight - runningY;
            addDef(id, runningX, runningY, width, height);
          }
          runningX = newX;
        }
        runningY = newY;
      }
    }
    for (let i = 0; i < backgroundHighlights.length; i++) {
      const rect = backgroundHighlights[i]
      const config = SettingsManager.getGroupLinkForInstance<MarkerConfig>('marker', this.paraview.paraState.config, `threshold-${i}`);
      if (config.isChangeThresholdHighlightColor && !config.highlightUnderLine) {
        this.group('thresholds')!.append(rect);
        if (config.highlightColor !== '') {
          rect.fill = config.highlightColor;
        }
      }
    }
    if (this.paraview.paraState.type == 'line') {
      const chart = this.paraview.documentView!.chartLayers.dataLayer as LinePlotView;
      const points = chart.datapointViews;
      const getIntersect = (point1: LineSection, point2: LineSection, tHeight: number) => {
        const slope = (point2.y - point1.y) / (point2.x - point1.x);
        const intercept = point2.y - slope * point2.x;
        const y = tHeight;
        const x = (y - intercept) / slope;
        return [x, y];
      }
      if (sortedHorizThresholds.length !== 0) {
        for (let horizIndex = 0; horizIndex < this.paraview.paraState.thresholds.length + 1; horizIndex++) {
          let tHeight = 0;
          let isUnder = false
          if (horizIndex == sortedHorizThresholds.length) {
            isUnder = true
            tHeight = sortedHorizThresholds[horizIndex - 1].clipHeight;
          }
          else {
            tHeight = sortedHorizThresholds[horizIndex].clipHeight;
          }
          const config = SettingsManager.getGroupLinkForInstance<MarkerConfig>('marker', this.paraview.paraState.config, `threshold-${horizIndex}`);
          if (!(config.isChangeThresholdHighlightColor && config.highlightUnderLine)) {
            continue;
          }
          let above = false;
          const vecs = [];
          let currentVecs = [];
          if (isUnder) {
            for (let i = 0; i < points.length; i++) {
              const point = points[i];
              if (point.y <= tHeight && above) {
                continue;
              }
              else if (point.y >= tHeight && above) {
                if (i == 0) {
                  currentVecs.push(new Vec2(point.x, tHeight));
                  currentVecs.push(new Vec2(point.x, point.y));
                }
                else {
                  const intersect = getIntersect(points[i - 1], point, tHeight);
                  currentVecs.push(new Vec2(intersect[0], intersect[1]));
                  currentVecs.push(new Vec2(point.x, point.y));
                }
                above = false;
              }
              else if (point.y < tHeight && !above) {
                const intersect = getIntersect(points[i - 1], point, tHeight);
                currentVecs.push(new Vec2(intersect[0], intersect[1]));
                vecs.push(currentVecs);
                currentVecs = [];
                above = true;
              }
              else {
                if (i == 0) {
                  currentVecs.push(new Vec2(point.x, tHeight));
                  currentVecs.push(new Vec2(point.x, point.y));
                }
                if (i == points.length - 1) {
                  currentVecs.push(new Vec2(point.x, point.y));
                  currentVecs.push(new Vec2(point.x, tHeight));
                  vecs.push(currentVecs);
                }
                else {
                  currentVecs.push(new Vec2(point.x, point.y));
                }
              }
            }
          }
          else {
            for (let i = 0; i < points.length; i++) {
              const point = points[i];
              if (point.y >= tHeight && !above) {
                continue;
              }
              else if (point.y <= tHeight && !above) {
                if (i == 0) {
                  currentVecs.push(new Vec2(point.x, tHeight));
                  currentVecs.push(new Vec2(point.x, point.y));
                }
                else {
                  const intersect = getIntersect(points[i - 1], point, tHeight);
                  currentVecs.push(new Vec2(intersect[0], intersect[1]));
                  currentVecs.push(new Vec2(point.x, point.y));
                }
                above = true;
              }
              else if (point.y > tHeight && above) {
                const intersect = getIntersect(points[i - 1], point, tHeight);
                currentVecs.push(new Vec2(intersect[0], intersect[1]));
                vecs.push(currentVecs);
                currentVecs = [];
                above = false;
              }
              else {
                if (i == points.length - 1) {
                  currentVecs.push(new Vec2(point.x, point.y));
                  currentVecs.push(new Vec2(point.x, tHeight));
                  vecs.push(currentVecs);
                }
                else {
                  currentVecs.push(new Vec2(point.x, point.y));
                }
              }
            }
          }
          for (let pointGroupIndex = 0; pointGroupIndex < vecs.length; pointGroupIndex++) {
            const pointGroup = vecs[pointGroupIndex];
            const path = new PathShape(this.paraview, {
              points: pointGroup,
              fill: config.highlightColor == '' ? "red" : config.highlightColor,
              opacity: .15,
              strokeWidth: 5
            });
            path.options.click = (e) => {
              const paraview = this.paraview as DataLayerContext
              (paraview.paraChart as ParaChart).controlPanel.annotationPanel.markerDialogRef.value?.show(horizIndex).then(() => {
                (paraview.paraChart as ParaChart).controlPanel.annotationPanel.markerDialogRef.value!.tempMarkerIndex = undefined
              })
            }
            this.group('thresholds')!.append(path);
          }
        }
      }


    }
  }

  /** The thresholds' lines and labels, which go in front of the data, so that bars don't hide them */
  addThresholdLines() {
    for (const threshold of this.paraview.paraState.thresholds) {
      threshold.classInfo = { 'threshold': true };
      this.group('threshold-lines')!.append(threshold);
    }
  }

  addIntersections() {
    if (this.paraview.paraState.model!.allIntersectionAnnotations.length == 0) {
      return;
    }
    this.group('intersections')!.clearChildren();
    for (let intersection of (this.paraview.paraState.model!.allIntersectionAnnotations)) {
      const chartInfo = this.paraview.paraState.chartInfo as PlaneChartInfo;
      const yRange = chartInfo.yRangeInfo!.interval.end - chartInfo.yRangeInfo!.interval.start;
      const pxPerYUnit = this.parent.logicalHeight / yRange;

      const model = this.paraview.paraState.model as PlaneModel;
      const series1 = this.paraview.paraState.model!.series[intersection.series1Index];
      const series2 = this.paraview.paraState.model!.series[intersection.series2Index];

      const sym = DataSymbol.fromType(this.paraview, 'circle.empty', { colorIndex: -1 });
      const first = model.series[0].datapoints[0].facetValueAsNumber('x')!;
      const last = model.series[0].datapoints.at(-1)!.facetValueAsNumber('x')!;
      const xRange = last - first;
      const pxPerXUnit = this.parent.logicalWidth / xRange;
      const x = (intersection.intersection.independentValue - first) * pxPerXUnit;
      const y = this.parent.logicalHeight - (intersection.intersection.dependentValue - chartInfo.yRangeInfo!.interval.start) * pxPerYUnit;
      sym.x = x;
      sym.y = y
      sym.scale = 3;
      sym.opacity = 0.5;
      sym.colorIndex = 0;
      sym.fill = 'empty';
      const planeChart = this.paraview.documentView?.chartLayers.dataLayer as PlanePlotView;
      // Only intersections marked for a crosshair get one, and their circle.
      // In the crosshair store's 'annotation' group, which only this layer
      // writes (cleared before addIntersections() is called)
      if (intersection.crosshair) {
        planeChart.makeCrosshairsAtPixelsCoords(x, y, `intersection-${intersection.intersectionIndex}`, 'annotation');
        this.group('intersections')?.append(sym);
      }
      if (intersection.highlightAfter) {
        const betweenSeriesHighlight = this.highlightBetweenSeries(series1.key, series2.key, x, y);
        this.group('intersections')!.append(betweenSeriesHighlight);
      }

    }
    return;
  }

  highlightBetweenSeries(series1Key: string, series2Key: string, x: number, y: number): PathShape {
    const chart = this.paraview.documentView!.chartLayers.dataLayer as LinePlotView;
    const series1points = chart.chartLandingView.getSeriesView(series1Key)!.children.filter(dpView => dpView.x >= x);
    const series2points = chart.chartLandingView.getSeriesView(series2Key)!.children.filter(dpView => dpView.x >= x);
    const vecs = [];
    vecs.push(new Vec2(x, y));
    for (let point of series1points) {
      vecs.push(new Vec2(point.x, point.y));
    }
    for (let point of series2points.sort((a, b) => b.x - a.x)) {
      vecs.push(new Vec2(point.x, point.y));
    }
    vecs.push(new Vec2(x, y));
    const fillColor = this.paraview.paraState.colors.palettes[this.paraview.paraState.colors.indexOfPalette('semantic')].colors.find(c => c.name == 'positive');

    const path = new PathShape(this.paraview, {
      points: vecs,
      fill: fillColor?.value,
      pattern: 'northeast_arrows',
      opacity: .5,
      strokeWidth: 5
    });
    return path
  }

  arrowBetweenSeries(series1Key: string, series2Key: string, index: number): PathShape {
    const chart = this.paraview.documentView!.chartLayers.dataLayer as LinePlotView;
    const series1points = chart.chartLandingView.getSeriesView(series1Key)!.children;
    const series2points = chart.chartLandingView.getSeriesView(series2Key)!.children;
    const vecs = [];
    vecs.push(new Vec2(series1points[index]!.x, series1points[index]!.y));
    vecs.push(new Vec2(series2points[index]!.x, series2points[index]!.y));
    const path = new ArrowShape(this.paraview, {
      points: vecs,
      stroke: 'black',
      fill: "none",
      opacity: .75,
      strokeWidth: 3,
      doubleArrowed: true
    });
    return path
  }

  addSequences() {
    if (this.paraview.paraState.model!.allSequenceAnnotations.length == 0) {
      return;
    }
    // XXX Ultimately, we need to support pastry and other non-plane chart types here
    for (let sequence of this.paraview.paraState.model!.allSequenceAnnotations) {
      const underlayRects: RectShape[] = [];
      const overlays: (DataSymbol | Shape)[] = [];
      const overlayLines: PathShape[] = [];
      const chartInfo = this.paraview.paraState.chartInfo as PlaneChartInfo;
      const seriesKey = this.paraview.paraState.model!.seriesKeys[sequence.seriesIndex];
      const datapoints = [
        this.paraview.paraState.model!.atKeyAndIndex(seriesKey, sequence.startIndex)!,
        this.paraview.paraState.model!.atKeyAndIndex(seriesKey, sequence.endIndex - 1)!,
      ];
      let datapointViews: PlaneDatapointView[] = datapoints.map(datapoint =>
        this._parent.dataLayer.datapointView(datapoint.seriesKey, datapoint.datapointIndex)!) as PlaneDatapointView[];
      const lineStroke = this.paraview.paraState.colors.colorValueAt(this.paraview.paraState.model!.seriesKeys.indexOf(datapointViews[0].seriesKey));

      if (this.type === 'background') {
        const endpoints = datapointViews.map(dpView => {
          const overlay = (dpView.symbol ?? dpView.shapes[0]).clone();
          if (overlay instanceof DataSymbol) {
            overlay.colorIndex = dpView.symbolColorIndex;
          }
          return overlay;
        });
        overlays.push(...endpoints);
        let rect: RectShape;
        if (this.paraview.paraState.type == 'bar') {
          rect = new RectShape(this.paraview, {
            x: 0,
            y: overlays.at(-2)!.y,
            width: this._width,
            height: overlays.at(-1)!.y - overlays.at(-2)!.y + (chartInfo.isIntertick ? overlays.at(-2)!.height : 0),
            fill: lineStroke,
            opacity: 0.25
          });
          overlayLines.push(new PathShape(this.paraview, {
            x: 0,
            y: 0,
            points: [overlays.at(-2)!.loc.addX(overlays.at(-2)!.width), overlays.at(-1)!.loc.addX(overlays.at(-1)!.width)],
            stroke: lineStroke,
            opacity: 0.5,
            strokeWidth: 20
          }));
        }
        else {
          rect = new RectShape(this.paraview, {
            x: overlays.at(-2)!.x,
            y: 0,
            width: overlays.at(-1)!.x - overlays.at(-2)!.x + (chartInfo.isIntertick ? overlays.at(-2)!.width : 0),
            height: this._height,
            fill: lineStroke,
            opacity: 0.25
          });
          overlayLines.push(new PathShape(this.paraview, {
            x: 0,
            y: 0,
            points: [overlays.at(-2)!.loc, overlays.at(-1)!.loc],
            stroke: lineStroke,
            opacity: 0.5,
            strokeWidth: 20
          }));
        }

        underlayRects.push(rect);
        rect.classInfo = { 'underlay-rect': true };
        // (The sequence's popup is made by PopupLayer.addPopups() now, with
        // the other annotations' popups: this layer draws overlays, that
        // one popups.)
      }
      overlays.slice(-2).forEach(sym => {
        sym.scale = 3;
        sym.opacity = 0.5;
        sym.fill = 'empty';
      });
      [...overlays, ...overlayLines, ...underlayRects].forEach(view => this.group('sequences')!.append(view));
    }
  }

  renderChildren() {
    if (this.type === 'foreground') {
      if (this.paraview.paraState.thresholds.length) {
        this.addGroup('threshold-lines', true);
        this.group('threshold-lines')!.clearChildren();
        this.addThresholdLines();
      } else {
        this.removeGroup('threshold-lines', true);
      }
      if (this.paraview.paraState.modelTrendLines && this.paraview.paraState.chartInfo instanceof PlaneChartInfo) {
        this.addGroup('trend-lines', true);
        this.group('trend-lines')!.clearChildren();
        for (const tl of this.paraview.paraState.modelTrendLines) {
          const series = this.paraview.paraState.model!.series.filter(s => s[0].seriesKey == tl.seriesKey)[0];
          const range = this.paraview.paraState.chartInfo.yRangeInfo!;
          const minValue = range.interval.start;
          const maxValue = range.interval.end;
          const startHeight = this.height - (series.datapoints[tl.startIndex].facetValueNumericized("y")! - minValue) / (maxValue - minValue) * this.height;
          const endHeight = this.height - (series.datapoints[tl.endIndex - 1].facetValueNumericized("y")! - minValue) / (maxValue - minValue) * this.height;
          const startPx = this.width * tl.startPortion;
          const endPx = this.width * tl.endPortion;
          const colorValue = this.paraview.paraState.colors.colorValue('visit');
          const trendLine = new PathShape(this.paraview, {
            x: this._x,
            y: this._y,
            points: [new Vec2(startPx, startHeight), new Vec2(endPx, endHeight),],
            fill: colorValue,
            stroke: colorValue
          });
          trendLine.classInfo = { 'trend-line': true }
          this.group('trend-lines')!.append(trendLine);
        }
      }
      else {
        if (this._groups.has('trend-lines')) {
          this.removeGroup('trend-lines', true);
        }
      }

      if (this.paraview.paraState.userTrendLines && this.paraview.paraState.chartInfo instanceof PlaneChartInfo) {
        this.addGroup('user-trend-lines', true);
        this.group('user-trend-lines')!.clearChildren();
        let tls = structuredClone(this.paraview.paraState.userTrendLines);
        if (this.paraview.paraState.visitedDatapoints.size > 0) {
          const cursor = datapointIdToCursor(this.paraview.paraState.visitedDatapoints.values().next().value!);
          tls = tls.filter(a => a.seriesKey == cursor.seriesKey)
        }
        for (const tl of tls) {
          const series = this.paraview.paraState.model!.series.filter(s => s[0].seriesKey == tl.seriesKey)[0]
          const range = this.paraview.paraState.chartInfo.yRangeInfo!;
          const minValue = range.interval.start;
          const maxValue = range.interval.end;
          const startHeight = this.height - (series.datapoints[tl.startIndex].facetValueNumericized("y")! - minValue) / (maxValue - minValue) * this.height;
          const endHeight = this.height - (series.datapoints[tl.endIndex - 1].facetValueNumericized("y")! - minValue) / (maxValue - minValue) * this.height;
          const startPx = this.width * tl.startPortion;
          const endPx = this.width * tl.endPortion;
          const colorValue = this.paraview.paraState.colors.colorValueAt(-1);
          const trendLine = new PathShape(this.paraview, {
            x: this._x,
            y: this._y,
            points: [new Vec2(startPx, startHeight), new Vec2(endPx, endHeight),],
            fill: colorValue,
            stroke: colorValue
          });
          trendLine.classInfo = { 'user-trend-line': true }
          this.group('user-trend-lines')!.append(trendLine);
        }
      }
      else {
        if (this._groups.has('user-trend-lines')) {
          this.removeGroup('user-trend-lines', true);
        }
      }
      if (this.paraview.paraState.config.type.scatter.isShowTrendLine && this.paraview.paraState.chartInfo instanceof PlaneChartInfo) {
        this.removeGroup('overall-trend-line', true);
        this.addGroup('overall-trend-line', true);
        this.group('overall-trend-line')!.clearChildren();
        const chart = this.paraview.documentView!.chartLayers.dataLayer! as ScatterPlotView;
        if (chart._trendLine) {
          chart._trendLine.remove();
        }
        const trendLine = new TrendLineView(chart);
        chart._trendLine = trendLine;
        this.group('overall-trend-line')!.append(trendLine);
      }
      else {
        if (this._groups.has('overall-trend-line')) {
          this.removeGroup('overall-trend-line', true);
        }
      }
      if (this.paraview.paraState.clusterShellViews.length > 0) {
        this.removeGroup('cluster-shell', true);
        this.addGroup('cluster-shell', true);
        this.group('cluster-shell')!.clearChildren();
        for (let shell of this.paraview.paraState.clusterShellViews) {
          this.group('cluster-shell')!.append(shell);
        }
      }
      else {
        if (this._groups.has('cluster-shell')) {
          this.removeGroup('cluster-shell', true);
        }
      }

      if (this.paraview.paraState.model?.allDatapointAnnotations) {
        this.addGroup('datapoint-annotations', true);
        this.group('datapoint-annotations')!.clearChildren();
        const annots = structuredClone(this.paraview.paraState.model?.allDatapointAnnotations.filter(a =>
          this.paraview.paraState._selectedAnnotations.includes(a.id)));

        for (let dp of this.paraview.paraState.visitedDatapoints) {
          let cursor = datapointIdToCursor(dp)
          let dpView = this.paraview.documentView!.chartLayers.dataLayer.datapointView(cursor.seriesKey, cursor.index)
          for (let annot of this.paraview.paraState.model?.allDatapointAnnotations) {
            if (dpView!.seriesKey === this.paraview.paraState.model!.seriesKeys[annot.seriesIndex]
              && dpView!.index === annot.datapointIndex
              && !this.paraview.paraState._selectedAnnotations.includes(annot.id)) {
              annots.push(annot as DatapointAnnotation)
            }
          }
        }

        for (const annot of annots) {
          if (annot.relationship !== 'marker') {
            continue;
          }
          const overlays: (DataSymbol | Shape)[] = [];
          const seriesKey = this.paraview.paraState.model!.series[annot.seriesIndex].key;
          const dpView = this.paraview.documentView?.chartLayers.dataLayer.datapointViews.filter(d =>
            d.seriesKey == seriesKey && d.index == annot.datapointIndex)[0]!
          if (!dpView) {
            break;
          }
          overlays.push((dpView.symbol ?? dpView.shapes[0]).clone());
          // Is this datapoint's own popup up, from the pointer or the
          // keyboard? (This looked in the old hover list, which also held a
          // point reached by keyboard; that popup is in 'focus' now.)
          if (this.type === 'foreground'
            && !this.paraview.paraState.popupStore.has('hover', dpView.id)
            && !this.paraview.paraState.popupStore.has('focus', dpView.id)) {
            overlays.forEach(view => this.group('datapoint-annotations')!.append(view));
          }
          if (['pastry', 'pie', 'donut'].includes(this.paraview.paraState.type)) {
            overlays.at(-1)!.scale = 1.2;
            overlays.at(-1)!.fill = this.paraview.paraState.colors.colorValueAt(dpView.colorIndex);
          }
          else {
            overlays.at(-1)!.scale = 3;
            overlays.at(-1)!.fill = "empty"
          }
          overlays.at(-1)!.opacity = 0.5;
        }
      }
      else {
        if (this._groups.has('datapoint-annotations')) {
          this.removeGroup('datapoint-annotations', true);
        }
      }

      if (this.paraview.paraState.arrows) {
        this.addGroup('arrows', true);
        this.group('arrows')!.clearChildren();
        for (let arrow of this.paraview.paraState.arrows) {
          this.group('arrows')!.append(arrow)
        }
      }
      else {
        if (this._groups.has('datapoint-annotations')) {
          this.removeGroup('datapoint-annotations', true);
        }
      }


    }
    if (this.type === 'background') {
      if (this.paraview.paraState.rangeHighlights) {
        this.addGroup('range-highlights', true);
        this.group('range-highlights')!.clearChildren();
        for (const rhl of this.paraview.paraState.rangeHighlights) {
          const startPx = this.width * rhl.startPortion;
          const endPx = this.width * rhl.endPortion;
          const rect = new RectShape(this.paraview, {
            x: startPx,
            y: 0,
            width: endPx - startPx,
            height: this.height
          });
          rect.classInfo = { 'range-highlight': true };
          this.group('range-highlights')!.append(rect);
        }
      }
      else {
        if (this._groups.has('range-highlights')) {
          this.removeGroup('range-highlights', true);
        }
      }

      if (this.paraview.paraState.modelLineBreaks) {
        this.addGroup('linebreaker-markers', true);
        this.group('linebreaker-markers')!.clearChildren();
        for (const lb of this.paraview.paraState.modelLineBreaks) {
          const startPx = this.width * lb.startPortion;
          const linebreak = new RectShape(this.paraview, {
            x: startPx - 1.5,
            y: 0,
            width: 3,
            height: this.height
          })
          linebreak.classInfo = { 'linebreaker-marker': true }
          this.group('linebreaker-markers')!.append(linebreak);
        }
      }
      else {
        if (this._groups.has('linebreaker-markers')) {
          this.removeGroup('linebreaker-markers', true);
        }
      }
      if (this.paraview.paraState.userLineBreaks) {
        this.addGroup('user-linebreaker-markers', true);
        this.group('user-linebreaker-markers')!.clearChildren();
        let lbs = structuredClone(this.paraview.paraState.userLineBreaks);
        if (this.paraview.paraState.visitedDatapoints.size > 0) {
          const cursor = datapointIdToCursor(this.paraview.paraState.visitedDatapoints.values().next().value!);
          lbs = lbs.filter(a => a.seriesKey == cursor.seriesKey);
        }
        for (const lb of lbs) {
          const index = this.paraview.paraState.model!.series.findIndex(a => a.key == lb.seriesKey);
          const color = this.paraview.paraState.colors.colorValueAt(index)
          const startPx = this.width * lb.startPortion;
          const linebreak = new RectShape(this.paraview, {
            x: startPx - 1.5,
            y: 0,
            width: 3,
            height: this.height,
            fill: color
          })
          linebreak.classInfo = { 'user-linebreaker-marker': true }
          this.group('user-linebreaker-markers')!.append(linebreak);
        }
      }
      else {
        if (this._groups.has('user-linebreaks')) {
          this.removeGroup('userlinebreaks', true);
        }
      }
      if (this.paraview.paraState.thresholds) {
        this.addGroup('thresholds', true);
        this.group('thresholds')!.clearChildren();
        this.addThresholdRegions();
      }
      else {
        if (this._groups.has('thresholds')) {
          this.removeGroup('thresholds', true);
        }
      }
      // Intersection annotations' crosshairs are rebuilt on every render:
      // clear last render's first (outside the `if`, so they also go when
      // the last intersection annotation does), then addIntersections()
      // adds this render's
      this.paraview.paraState.crosshairStore.clear('annotation');
      if (this.paraview.paraState.model?.allIntersectionAnnotations) {
        this.addGroup('intersections', true);
        this.group('intersections')!.clearChildren();
        this.addIntersections();
      }
      else {
        if (this._groups.has('intersections')) {
          this.removeGroup('intersections', true);
        }
      }
    }
    if (this.paraview.paraState.model?.allSequenceAnnotations) {
      this.addGroup('sequences', true);
      this.group('sequences')!.clearChildren();
      this.addSequences();
    }
    return super.renderChildren();
  }
}

class DecorationGroup extends Container(View) {

  constructor(paraview: ViewContext, protected _name: string) {
    super(paraview);
  }

  get name() {
    return this._name;
  }

}

// THE CHART'S ANNOTATIONS, THRESHOLDS, AND ARROWS, SET UP FOR EACH DOCUMENT
// VIEW. Called by DocumentView, once each time it builds its chart layers,
// for its own chart only.
//
// This used to be a 'dataLayerSet' page-notice listener in each annotation
// layer's constructor, and the decisions below come from what that did
// (found in review, 2026-12-20; console-warnings-plan.md):
//
// - OWN CHART ONLY (Doug's decision: this cross-chart reaction is dropped).
//   It listened on `document`, so it ran whenever ANY chart on the page built
//   a document view, and redid this chart's set-up each time. Nothing passed
//   between the charts; each just redid its own work, and re-selected its
//   own annotations (below). Charts that should coordinate will do it on
//   purpose (_ignore/ai/claude/chart-coordination-plan.md), not through this.
// - ONCE PER CHART, NOT PER LAYER KIND. Both annotation layers (foreground
//   and background) had the listener, so all of this ran twice per notice.
// - SELECTING ITS ANNOTATIONS ONCE PER DATASET. It added every annotation's
//   ID to the selection on every document view build, and 'dataLayerSet' is
//   posted on every build, not just when data loads: a chart type change,
//   or adding an annotation (the Annotations tab calls refreshParaView()).
//   So an annotation the reader had deselected was selected again by the
//   next rebuild, of their chart or, on a dashboard, of any other chart; and
//   the IDs piled up as duplicates. Now a chart's annotations are selected
//   once per model (ParaState makes a model only when data loads), and
//   only IDs not already selected are added.
//   Annotations the reader adds later select themselves (the Annotations tab
//   does that), and a deselected one stays deselected.
// - THRESHOLDS AND ARROWS, ON EVERY BUILD: they're cleared and made again,
//   as before, since they're drawn from the plot's current size.
//
// Tests: src/tests/unit/view/model_annotations.test.ts.

// Models whose annotations have been selected once already (weakly held: a
// model is dropped when its chart loads new data)
const modelsWithSelectedAnnotations = new WeakSet<object>();

export function setUpModelAnnotations(paraview: ViewContext) {
  const model = paraview.paraState.model;
  if (!model) return;
  if (!modelsWithSelectedAnnotations.has(model)) {
    modelsWithSelectedAnnotations.add(model);
    const selected = paraview.paraState._selectedAnnotations;
    for (const annot of model.annotations) {
      if (!selected.includes(annot.id)) {
        selected.push(annot.id);
      }
    }
  }
  const thresholdAnnotations = paraview.paraState.model!.allThresholdAnnotations;
  paraview.paraState.clearThresholds();
  paraview.paraState.clearArrows();
  for (let i = 0; i < thresholdAnnotations.length; i++) {
    if (paraview.paraState.model!.annotations[i].type !== 'axis-annotation') {
      continue;
    }
    const threshold = thresholdAnnotations[i] as ThresholdAnnotation;
    const orientation = threshold.axis == 'x' ? 'vert' : 'horiz';
    paraview.paraState.thresholds.push(new Threshold(paraview, orientation, threshold.value, threshold.id, threshold.text));
    if (threshold.polarity == 'below-is-better') {
      paraview.paraState.updateConfig(draft => { draft.marker.isChangeThresholdHighlightColor = true; }, undefined, `threshold-${i}`);
    }
    else if (threshold.polarity == 'above-is-better') {
      paraview.paraState.updateConfig(draft => { draft.marker.isChangeThresholdHighlightColor = true; }, undefined, `threshold-${i + 1}`);
    }
  }

  const arrowAnnotations = paraview.paraState.model!.allArrowAnnotations;
  for (let i = 0; i < arrowAnnotations.length; i++) {
    const arrow = arrowAnnotations[i] as ArrowAnnotation;
    const dataLayer = paraview.documentView!.chartLayers.dataLayer!;
    const width = dataLayer.width;
    const height = dataLayer.height;
    let points: Vec2[] = [];
    if (arrow.from.space == 'plot') {
      points.push(new Vec2(arrow.from.x * width, (1 - arrow.from.y) * height))
    }
    else if (arrow.from.space == 'data') {
      //TODO: These should be scaled against any transformations applied to the chart
      points.push(new Vec2(arrow.from.x * width, (1 - arrow.from.y) * height))
    }
    else if (arrow.from.space == 'datapoint') {
      const dpView = paraview.documentView!.chartLayers.dataLayer.datapointView(arrow.from.seriesKey, arrow.from.index)!
      points.push(new Vec2(dpView.x, dpView.y))
    }
    if (arrow.to.space == 'plot') {
      points.push(new Vec2(arrow.to.x * width, (1 - arrow.to.y) * height))
    }
    else if (arrow.to.space == 'data') {
      //TODO: These should be scaled against any transformations applied to the chart
      points.push(new Vec2(arrow.to.x * width, (1 - arrow.to.y) * height))
    }
    else if (arrow.to.space == 'datapoint') {
      const dpView = paraview.documentView!.chartLayers.dataLayer.datapointView(arrow.to.seriesKey, arrow.to.index)!
      points.push(new Vec2(dpView.x, dpView.y))
    }
    const dist = ((points[0].x - points[1].x) ** 2 + (points[0].y- points[1].y) ** 2) ** .5;
    if (dist < 50){
      //Too small to render properly, will need a more robust system for this later
      continue;
    }
    paraview.paraState.arrows.push(new ArrowShape(paraview, {
      points,
      stroke: 'black',
      fill: "none",
      opacity: .50,
      strokeWidth: 3,
      doubleArrowed: true,
      endCap: true
    }));
  }
}
