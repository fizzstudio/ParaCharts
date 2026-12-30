/* ParaCharts: Data Layers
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

import { ref } from 'lit/directives/ref.js';
import { StyleInfo } from 'lit/directives/style-map.js';
import { ConfigSetting, DeepReadonly } from '../../../config/config_types';
import { type DataLayerContext } from '../../view_context';
import { SettingsManager } from '../../../state/settings_manager';
import { type DataView } from '../../data/data';
import { SeriesView } from '../../data/series';
import { DatapointView } from '../../data/datapoint';
import { ChartLandingView } from '../../data/chart_landing';
import { bboxOfBboxes } from '../../../common/utils';
import { BaseChartInfo } from '../../../chart_types/base_chart';
import { Bezier, loopParaviewRefresh } from '../../../common';
import { makeDatapointId } from '../../../state/parastate';
// Who a popup or crosshair belongs to (popup_store.ts)
import { type PopupOwner } from '../../../state/popup_store';
import { ConfigGroup } from '../../../config/config_types';
import { PlotLayer } from '../layer';
import { PlotLayerManager } from '../layer_manager';

/**
 * @public
 */
export type LandingView = ChartLandingView | DataView;


/**
 * Abstract base class for a data layer view where chart datapoints are rendered.
 * @public
 */
export abstract class DataLayer extends PlotLayer {
  declare public readonly paraview: DataLayerContext;

  declare protected _parent: PlotLayerManager;

  protected visibleSeries!: string[];
  protected _chartLandingView!: ChartLandingView;
  //protected _playInterval: ReturnType<typeof setTimeout> | null = null;
  //protected _speedRateIndex = 1;
  //protected _soniRiffSpeedRateIndex = 1;
  /** DatapointId to DOM ID */
  protected _datapointDomIds = new Map<string, string>();
  protected _currentAnimationFrame: number | null = null;
  protected _animateRevealComplete = false;

  constructor(
    paraview: DataLayerContext,
    width: number,
    height: number,
    public readonly dataLayerIndex: number,
    protected _chartInfo: BaseChartInfo
  ) {
    super(paraview, width, height);
  }

  protected _createId() {
    return super._createId('data');
  }

  protected _addedToParent() {
    super._addedToParent();
    //this.visibleSeries = Array.from(this._model.depVars);
    this._chartLandingView = new ChartLandingView(this.paraview);
    this.append(this._chartLandingView);
  }

  get managedSettingKeys() {
    return [`type.${this._parent.parent.type}`];
  }

  get config(): DeepReadonly<ConfigGroup> {
    return SettingsManager.getGroupLink(this.managedSettingKeys[0], this.paraview.paraState.config);
  }

  get chartInfo(): BaseChartInfo {
    return this._chartInfo;
  }

  // Overridden by LinePlotView for combo charts
  get model() {
    return this.paraview.paraState.model!;
  }

  resize(width: number, height: number) {
    super.resize(width, height);
    this._layoutDatapoints();
  }

  // get sonifier() {
  //   return this._sonifier;
  // }

  get chartLandingView() {
    return this._chartLandingView;
  }

  get datapointViews() {
    return this._chartLandingView.datapointViews;
  }

  get visitedDatapointViews() {
    return this.datapointViews.filter(v =>
      this.paraview.paraState.isVisited(v.seriesKey, v.index)
    );
  }

  get selectedDatapointViews() {
    return this.datapointViews.filter(v =>
      this.paraview.paraState.isSelected(v.seriesKey, v.index)
    );
  }

  registerDatapoint(datapointView: DatapointView) {
    const key = makeDatapointId(datapointView.seriesKey, datapointView.index);
    this._datapointDomIds.set(key, datapointView.id);
  }

  unregisterDatapoint(datapointView: DatapointView) {
    this._datapointDomIds.delete(makeDatapointId(datapointView.seriesKey, datapointView.index));
  }

  get datapointDomIds(): ReadonlyMap<string, string> {
    return this._datapointDomIds;
  }

  get dataset() {
    return this.paraview.ref<SVGGElement>(`dataset${this.index}`).value!;
  }

  get role() {
    return 'dataset';
  }

  get ref() {
    return ref(this.paraview.ref<SVGGElement>(`dataset${this.index}`));
  }

  get animateRevealComplete(): boolean {
    return this._animateRevealComplete;
  }

  /**
   * Whether the chart's title was to go inside the plot, and doesn't fit
   * there. Asked before init(). Only pies and donuts have one there.
   */
  isCenterTitleTooBig(): boolean {
    return false;
  }

  init() {
    this._layoutDatapoints();
    if (this.paraview.paraState.config.animation.isAnimationEnabled) {
      this._animateReveal();
    }
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting): void {
    if (['ui.isLowVisionModeEnabled'].includes(path)) {
      if (!oldValue) {
        this.paraview.paraState.updateConfig(draft => {
          draft.popup.activation = 'onSelect'
        });
      }
    }
    if (['popup.activation'].includes(path)) {
      this.paraview.paraState.clearPopups();
      this.paraview.paraState.userLineBreaks.splice(0, this.paraview.paraState.userLineBreaks.length);
    }
    if (['chart.isShowPopups'].includes(path)) {
      this.paraview.paraState.clearPopups();
    }
    // The pattern palette is drawn differently, so a change to or from it
    // rebuilds the chart: by the palette, dark mode's own palette, or the
    // color vision mode, or by dark mode switching to or from a dark
    // palette that is or isn't the pattern one
    const color = this.paraview.paraState.config.color;
    if (path === 'color.isDarkModeEnabled' && color.darkPalette
      && (color.colorPalette === 'pattern') !== (color.darkPalette === 'pattern')) {
      this.paraview.createDocumentView();
      this.paraview.requestUpdate();
    }
    if (['color.colorPalette', 'color.darkPalette', 'color.colorVisionMode'].includes(path)) {
      if (newValue === 'pattern' || (newValue !== 'pattern' && oldValue === 'pattern')
        || this.paraview.paraState.colors.paletteKey === 'pattern') {
        this.paraview.createDocumentView();
        this.paraview.requestUpdate();
      }
    }
    // Any legend setting, including the master switch, rebuilds the legend
    if (['legend.isDrawLegend', 'legend.isDrawStatusLegend', 'legend.isAlwaysDrawLegend', 'legend.useDirectLegends', 'legend.itemOrder', 'legend.position'].includes(path)) {
      this.paraview.paraState.createChartInfo();
      this.paraview.paraState.resetLegendID();
      this.paraview.paraState.resetMarkerID();
      this.paraview.paraState.chartInfo.setup().then(() => {
        this.paraview.createDocumentView();
        this.paraview.requestUpdate();
      })
    }
    if (['marker.isChangeThresholdHighlightColor', 'marker.highlightColor', 'marker.isMakeThresholdHighlightDashed',
      "marker.highlightUnderLine"].includes(path)) {
      this.paraview.requestUpdate();
    }
    if (path === 'marker.linePattern') {
      this.paraview.paraState.thresholds.forEach(threshold => threshold.redrawLine());
      this.paraview.requestUpdate();
    }
    super.settingDidChange(path, oldValue, newValue);
  }

  /**
   * Stroke width for visited datapoints. Can be overridden.
   */
  get visitedStrokeWidth(): number {
    const visitedScale = this.paraview.paraState.config.chart.strokeHighlightScale;
    return this.paraview.paraState.config.chart.strokeWidth * visitedScale;
  }

  /**
   * Mutate `styleInfo` with any custom series styles.
   * @param styleInfo - The style object to mutate with series-specific styles
   */
  updateSeriesStyle(_styleInfo: StyleInfo) {
  }

  protected abstract _createDatapoints(): void;

  protected _beginDatapointLayout() {
    this._createDatapoints();
    for (const datapointView of this.datapointViews) {
      datapointView.computeLocation();
    }
  }

  protected _completeDatapointLayout() {
    for (const datapointView of this.datapointViews) {
      datapointView.completeLayout();
    }
  }

  protected _layoutDatapoints() {
    this._chartLandingView.clearChildren();
    this._beginDatapointLayout();
    if (this.paraview.paraState.config.animation.isAnimationEnabled
      && this.paraview.paraState.config.animation.animationType === 'xAxis') {
      this.datapointViews.map(d => d.baseSymbolScale = 0)
    }
    this._completeDatapointLayout();
  }

  // protected _layoutComponents() {
  //   for (const datapointView of this.datapointViews) {
  //     datapointView.computeLocation();
  //   }
  //   for (const datapointView of this.datapointViews) {
  //     datapointView.completeLayout();
  //   }
  //   //this._layoutSymbols();
  // }

  protected _animateReveal() {
    let start = -1;
    const bez = new Bezier(0.2, 0.9, 0.5, 1, 10);
    const linear = new Bezier(0, 0, 1, 1, 10);
    const step = (timestamp: number) => {
      if (start === -1) {
        start = timestamp;
      }
      const elapsed = timestamp - start;
      // We can't really disable the animation, but setting the reveal time to 0
      // will result in an imperceptibly short animation duration
      const revealTime = Math.max(1, this.paraview.paraState.config.animation.animateRevealTimeMs);
      const t = Math.min(elapsed / revealTime, 1);
      const bezT = bez.eval(t)!;
      const linearT = linear.eval(t)!;
      this._animStep(bezT, linearT);
      this.paraview.paraChart.postNotice('animRevealStep', bezT);
      this.paraview.requestUpdate();
      if (elapsed < revealTime) {
        this._currentAnimationFrame = requestAnimationFrame(step);
      } else {
        this._animEnd();
      }
    };
    this._currentAnimationFrame = requestAnimationFrame(step);
    if (this.paraview.paraState.config.animation.animationType === 'xAxis') {
      loopParaviewRefresh(this.paraview, 500 + this.paraview.paraState.config.animation.popInAnimateRevealTimeMs
        + this.paraview.paraState.config.animation.animateRevealTimeMs, 50);
    }
  }

  protected _animStep(bezT: number, linearT: number) {
    if (this.paraview.paraState.config.animation.animationType === 'xAxis') {
      this.paraview.clipWidth = linearT
    }
    for (const datapointView of this.datapointViews) {
      datapointView.beginAnimStep(bezT, linearT);
    }
    for (const datapointView of this.datapointViews) {
      datapointView.endAnimStep(bezT, linearT);
    }
  }

  protected _animEnd() {
    this.paraview.paraChart.postNotice('animRevealEnd', null);
    this._currentAnimationFrame = null;
    this._animateRevealComplete = true;
  }

  stopAnimation() {
    if (this._currentAnimationFrame !== null) {
      cancelAnimationFrame(this._currentAnimationFrame);
      this._animStep(1, 1);
      this.paraview.paraChart.postNotice('animRevealStep', 1);
      this.paraview.requestUpdate();
      this._animEnd();
    }
  }

  protected _newDatapointView(seriesView: SeriesView, ..._rest: any[]): DatapointView {
    return new DatapointView(seriesView);
  }

  protected _newSeriesView(seriesKey: string, isStyleEnabled?: boolean, ..._rest: any[]): SeriesView {
    return new SeriesView(this, seriesKey, isStyleEnabled);
  }

  datapointView(seriesKey: string, index: number): DatapointView | undefined {
    return this.datapointViews.find(view =>
      view.seriesKey === seriesKey && view.index === index);
  }

  datapointViewForId(id: string) {
    return this.datapointViews.find(dp => dp.id === id);
  }

  // protected _layoutSymbols() {
  //   for (const datapointView of this.datapointViews) {
  //     datapointView.layoutSymbol();
  //   }
  // }

  focusRingBbox() {
    const chartInfo = this.paraview.paraState.chartInfo;
    const cursor = chartInfo.navMap!.cursor!;
    if (['series', 'chord', 'datapoint', 'sequence'].includes(cursor.type)) {
      return bboxOfBboxes(...cursor.datapoints.map(dp =>
        this.datapointView(dp.seriesKey, dp.datapointIndex)!.outerBbox));
    }
    return null;
  }

  handlePan(startX: number, startY: number, endX: number, endY: number) { }

  handleZoom(x: number, y: number) { }

  removeDatapointPopup(dpView: DatapointView) {
    // Only the hover popup: this is called only on hover (pointer leave, a
    // popup following the pointer, the crosshair's hover). It removed the
    // point's popup from every group before, but the keyboard's, the
    // selection's and annotations' popups belong to their own owners and
    // aren't hover's to remove.
    this.paraview.paraState.popupStore.remove('hover', dpView.id);
    dpView.popup?.remove();
    this.paraview.requestUpdate()
  }

  // Crosshairs are drawn only by plane charts (PlanePlotView); these empty
  // versions let other code call them on any chart. `owner` says whose
  // crosshair (and popup) it is; see PlanePlotView.
  // `note`: a line after the popup's value (an annotation's text); new, so
  // the keyboard's crosshair popup can carry its point's annotations
  makeCrosshairsLocked(datapointViews: DatapointView[], owner: PopupOwner, chord?: boolean, popup: boolean = true, note?: string) { }
  makeCrosshairsAtPointer(nearestPoint: DatapointView) { }
  makeCrosshairsAtPixelsCoords(x: number, y: number, id: string, owner: PopupOwner) { }
  addTrendLine() { }
  removeTrendLine() { }
}
