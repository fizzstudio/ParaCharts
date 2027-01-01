/* ParaCharts: The Document View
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

import { svg } from 'lit';
import { Facet } from '@fizz/chartsignal-internal';
import { type ChartType } from '../chart_types/chart_type';
import { Logger, getLogger } from '@fizz/logger';
import { PlaneChartInfo } from '../chart_types';
import { View, Container, Padding } from './base_view';
import { Label } from './label';
import { ParaState, SettingsManager } from '../state';
import {
  CardinalDirection, ConfigSetting, DeepReadonly, LegendConfig, type TypeBarConfig,
} from '../config/config_types';
import { PlotLayerManager } from './layers';
import { HorizAxis, LabelOverlapError, VertAxis, type AxisCoord } from './axis';
import { Legend } from './legend';
import { DirectLabelStrip } from './direct_label_strip';
import { type ParaView } from '../paraview';
import { CloseXView } from './close_x';
import { BANA_MARGIN_PX, CSS_DPI, MM_PER_INCH, PAPER_INFO } from '../common/paper';
import { rectsIntersect } from '../common';
import { bboxOfBboxes } from '../common';
import { setUpModelAnnotations } from './layers/annotation/annotation_layer';

export type Legends = Partial<{ [dir in CardinalDirection]: Legend[] }>;

/**
 * Root of the view hierarchy.
 */
export class DocumentView extends Container(View) {
  declare public readonly paraview: ParaView;

  readonly type: ChartType;
  protected _titleLabel?: Label;
  protected _subtitleLabel?: Label;
  protected _chartLayers!: PlotLayerManager;
  protected _directLabelStrip: DirectLabelStrip | null = null;
  protected _horizAxis?: HorizAxis;
  protected _vertAxis?: VertAxis;
  protected _secondaryVertAxis?: VertAxis;
  protected _titleText!: string;
  protected _totalsRoom = { right: 0, top: 0 };
  protected _legends: Legends = { east: [], west: [], north: [], south: [] };
  protected _closeX: CloseXView;

  protected _paraState: ParaState;

  constructor(paraview: ParaView) {
    super(paraview);
    this.log = getLogger('DocumentView');
    this._paraState = paraview.paraState;
    this.observeNotices();
    this.type = this._paraState.type;
    this._closeX = new CloseXView(paraview, () => {
      paraview.paraChart.api.doAction('openExplainer');
    });
    this._closeX.updateSize();
  }

  init() {
    this.setTitleText(this._paraState.title);

    const expandedPadding = this._parsePadding(this._paraState.config.chart.padding);
    // XXX temp hack for cpanel icon
    const leftPad = Math.max(8 + 1.1 * 16, expandedPadding.left);
    this.padding = {
      left: leftPad,
      right: expandedPadding.right,
      top: expandedPadding.top,
      bottom: expandedPadding.bottom
    };
    this.updateSize();
    this._populate();
    this._closeX.right = this.paddedRight;
    this._closeX.top = this.paddedTop;
  }

  computeSize(): [number, number] {
    const paddingHoriz = this._padding.left + this._padding.right;
    const paddingVert = this._padding.top + this._padding.bottom;
    // ParaState.pageSize is the size in effect: chart.tactilePageSize in
    // tactile mode, chart.pageSize otherwise ('auto' uses the chart's own
    // width and height)
    if (this._paraState.pageSize === 'auto') {
      this._x = 0;
      this._y = 0;
      const docWidth = this._paraState.config.chart.width - paddingHoriz;
      const docHeight = this._paraState.config.chart.height - paddingVert;
      return [docWidth, docHeight];
    } else {
      const paperInfo = PAPER_INFO[this._paraState.pageSize];
      const pageWidth = (paperInfo.widthMm / MM_PER_INCH) * CSS_DPI;
      const pageHeight = (paperInfo.heightMm / MM_PER_INCH) * CSS_DPI;
      const marginLeft = this._paraState.config.chart.pageMarginLeft * CSS_DPI;
      const marginRight = this._paraState.config.chart.pageMarginRight * CSS_DPI;
      const marginTop = this._paraState.config.chart.pageMarginTop * CSS_DPI;
      const marginBottom = this._paraState.config.chart.pageMarginBottom * CSS_DPI;
      this._x = marginLeft / 2;
      this._y = marginTop / 2;
      const docWidth = pageWidth - paddingHoriz - marginLeft - marginRight;
      const docHeight = pageHeight - paddingVert - marginTop - marginBottom;
      return [docWidth, docHeight];
    }
  }

  /**
   * Parse `padding` like CSS padding (1-4 numbers, same order as CSS)
   */
  protected _parsePadding(padding: string | number): Padding {
    const vals = String(padding).trim().split(' ');
    if (vals.length === 0) {
      throw new Error(`must supply between 1 and 4 values for chart padding`);
    }
    if (vals.length === 1) {
      return this._expandPadding(Math.max(BANA_MARGIN_PX, parseFloat(vals[0])));
    } else if (vals.length === 2) {
      return this._expandPadding({
        vert: Math.max(BANA_MARGIN_PX, parseFloat(vals[0])),
        horiz: Math.max(BANA_MARGIN_PX, parseFloat(vals[1]))
      });
    } else if (vals.length === 3) {
      return this._expandPadding({
        top: Math.max(BANA_MARGIN_PX, parseFloat(vals[0])),
        horiz: Math.max(BANA_MARGIN_PX, parseFloat(vals[1])),
        bottom: Math.max(BANA_MARGIN_PX, parseFloat(vals[2]))
      });
    } else {
      return this._expandPadding({
        top: Math.max(BANA_MARGIN_PX, parseFloat(vals[0])),
        right: Math.max(BANA_MARGIN_PX, parseFloat(vals[1])),
        bottom: Math.max(BANA_MARGIN_PX, parseFloat(vals[2])),
        left: Math.max(BANA_MARGIN_PX, parseFloat(vals[3]))
      });
    }
  }

  /**
   * Room beside the plot for the chart's total labels, in pixels: at the
   * right for horizontal bars, or else at the top. Only 100% bars need it,
   * since they always reach the end of the axis.
   */
  protected _measureTotalsRoom() {
    const { totalLabels, config } = this._paraState.chartInfo;
    const type = this._paraState.type;
    const labels = totalLabels.map(text =>
      new Label(this.paraview, { text, classList: [`${type}-total-label`] }));
    const gap = labels.length ? (config as DeepReadonly<TypeBarConfig>).totalLabelGap : 0;
    return type === 'bar'
      ? { right: Math.max(0, ...labels.map(label => label.width)) + gap, top: 0 }
      : { right: 0, top: Math.max(0, ...labels.map(label => label.height)) + gap };
  }

  protected _populate() {
    this._totalsRoom = this._measureTotalsRoom();
    if (this._paraState.chartInfo.shouldDrawTitle()) {
      this.createTitle();
    }
    if (this._paraState.config.chart.subtitle.isDrawSubtitle
      && this._paraState.chartInfo.conciseSummary
    ) {
      this._createSubtitle();
    }
    this._positionTitles();

    this.createLegends()
    // const horizAxisPos = this._paraState.settings.axis.horiz.position;

    const horizFacet = this.paraview.paraState.chartInfo.getFacetForOrientation('horiz');
    const vertFacet = this.paraview.paraState.chartInfo.getFacetForOrientation('vert');
    const comboFacet = this.paraview.paraState.chartInfo.secondaryVertFacet;

    // Initially create axes to compute the size of each axis
    // along the shorter dimension

    if (this._paraState.config.axis.horiz.isDrawAxis && horizFacet) {
      this._createHorizAxis(horizFacet, this.paraview.paraState.chartInfo as PlaneChartInfo, this._width
        - this._totalsRoom.right
        - (this._legends.east?.reduce((accum, lgnd) => accum + lgnd.paddedWidth, 0) ?? 0)
        - (this._legends.west?.reduce((accum, lgnd) => accum + lgnd.paddedWidth, 0) ?? 0)
      );
    }
    if (this._paraState.config.axis.vert.isDrawAxis && vertFacet) {
      this._createVertAxis(vertFacet, this.paraview.paraState.chartInfo as PlaneChartInfo, this._height
        - this._totalsRoom.top
        - (this._titleLabel?.paddedHeight ?? 0)
        - (this._subtitleLabel?.paddedHeight ?? 0)
        - (this._legends.north?.reduce((accum, lgnd) => accum + lgnd.paddedHeight, 0) ?? 0)
        - (this._legends.south?.reduce((accum, lgnd) => accum + lgnd.paddedHeight, 0) ?? 0)
        - (this._horizAxis?.height ?? 0)
      );
    }
    if (comboFacet) {
      this._createSecondaryVertAxis(comboFacet, this.paraview.paraState.comboChartInfo as PlaneChartInfo, this._height
        - (this._titleLabel?.paddedHeight ?? 0)
        - (this._subtitleLabel?.paddedHeight ?? 0)
        - (this._legends.north?.reduce((accum, lgnd) => accum + lgnd.paddedHeight, 0) ?? 0)
        - (this._legends.south?.reduce((accum, lgnd) => accum + lgnd.paddedHeight, 0) ?? 0)
        - (this._horizAxis?.height ?? 0)
      );
    }

    // Initially create the direct label strip so the horiz axis can use its size
    if (this._shouldAddDirectLabelStrip) {
      this._directLabelStrip?.remove();
      this._directLabelStrip = new DirectLabelStrip(
        this.paraview, this._vertAxis?.height ?? this._height);
      this._directLabelStrip.updateSize();
    }

    // Recreate the axes using the size info computed above

    // Do the horiz axis first in case it needs to stagger and change its height
    if (this._paraState.config.axis.horiz.isDrawAxis && horizFacet) {
      this._createHorizAxis(horizFacet, this.paraview.paraState.chartInfo as PlaneChartInfo, this._width
        - this._totalsRoom.right
        - (this._vertAxis?.width ?? 0)
        - (this._secondaryVertAxis?.width ?? 0)
        - (this._directLabelStrip?.width ?? 0)
        - (this._legends.east?.reduce((accum, lgnd) => accum + lgnd.paddedWidth, 0) ?? 0)
        - (this._legends.west?.reduce((accum, lgnd) => accum + lgnd.paddedWidth, 0) ?? 0)
      );
      this.append(this._horizAxis!);
    }

    if (this._paraState.config.axis.vert.isDrawAxis && vertFacet) {
      this._createVertAxis(vertFacet, this.paraview.paraState.chartInfo as PlaneChartInfo, this._height
        - this._totalsRoom.top
        - (this._titleLabel?.paddedHeight ?? 0)
        - (this._subtitleLabel?.paddedHeight ?? 0)
        - (this._legends.north?.map(l => l.paddedHeight).reduce((acc, curr) => acc + curr, 0) ?? 0)
        - (this._legends.south?.map(l => l.paddedHeight).reduce((acc, curr) => acc + curr, 0) ?? 0)
        - (this._horizAxis?.height ?? 0)
      );
      this.append(this._vertAxis!);
    }

    // Create the direct label strip again here so it can take its height from
    // the vertical axis
    if (this._shouldAddDirectLabelStrip) {
      this._directLabelStrip?.remove();
      this._directLabelStrip = new DirectLabelStrip(
        this.paraview, this._vertAxis?.height ?? this._height);
      this._directLabelStrip.updateSize();
    }

    const plotWidth = this._width
      - this._totalsRoom.right
      - (this._vertAxis?.width ?? 0)
      - (this._secondaryVertAxis?.width ?? 0)
      - (this._directLabelStrip?.width ?? 0)
      - (this._legends.east?.map(l => l.paddedWidth).reduce((acc, curr) => acc + curr, 0) ?? 0)
      - (this._legends.west?.map(l => l.paddedWidth).reduce((acc, curr) => acc + curr, 0) ?? 0)
    const plotHeight = this._height
      - this._totalsRoom.top
      - (this._titleLabel?.paddedHeight ?? 0)
      - (this._subtitleLabel?.paddedHeight ?? 0)
      - (this._horizAxis?.height ?? 0)
      - (this._legends.north?.map(l => l.paddedHeight).reduce((acc, curr) => acc + curr, 0) ?? 0)
      - (this._legends.south?.map(l => l.paddedHeight).reduce((acc, curr) => acc + curr, 0) ?? 0);
    if (plotWidth <= 0 || plotHeight <= 0) {
      console.warn('chart layout error');
    }

    // if (this._paraState.config.axis.horiz.isDrawAxis && horizFacet) {
    //   this._createHorizAxis(horizFacet, this.paraview.paraState.chartInfo as PlaneChartInfo, plotWidth);
    //   this.append(this._horizAxis!);
    // }

    if (comboFacet) {
      this._createSecondaryVertAxis(comboFacet, this.paraview.paraState.comboChartInfo as PlaneChartInfo, plotHeight);
      this.append(this._secondaryVertAxis!);
    }

    ////////////////////////////////////////////
    // FIXME (@simonvarey): This is a temporary fix until we guarantee that plane charts
    //   have two axes
    // const horizAxisFacet = this._paraState.model!.getAxisFacet('horiz') ?? this._paraState.model!.facetMap['x']!;
    // const vertAxisFacet = this._paraState.model!.getAxisFacet('vert') ?? this._paraState.model!.facetMap['y']!;
    ////////////////////////////////////////////

    // Update tick label IDs now that JIM selectors have been created
    //this._horizAxis.updateTickLabelIds();
    // this._vertAxis.updateTickLabelIds();

    // XXX Change this method to set axis.titleText
    this._titleText = this._paraState.title
      ?? this._paraState.config.chart.title.text;
    //?? `${this._vertAxis.titleText} by ${this._horizAxis.titleText}`;

    this._chartLayers?.remove();
    this._chartLayers = new PlotLayerManager(this.paraview, plotWidth, plotHeight);
    this.append(this._chartLayers);
    this._chartLayers.createLayers();
    this._chartLayers.dataLayer.init();
    // This chart's annotations, thresholds, and arrows: set up here, once
    // per build, for this chart only (setUpModelAnnotations() explains why
    // this is no longer a page-notice listener in each annotation layer)
    setUpModelAnnotations(this.paraview);
    // Still posted, for anything else that wants to know (sites included)
    this.paraview.paraState.postNotice('dataLayerSet', {});

    // At this point, we're fully connected to the root of the view tree,
    // so we can safely observe
    this._chartLayers.dataLayer.observeStore();
    this._chartLayers.dataLayer.observeNotices();

    if (this._directLabelStrip) {
      this.insert(this._directLabelStrip, -1);
    }

    this._positionLegends();
    this._positionAxes();
    this._positionLayers();
    this._positionDirectLabelStrip();

    if (this._horizAxis) {
      this._horizAxis.addGridRules(this._chartLayers.height);
    }
    if (this._vertAxis) {
      this._vertAxis.addGridRules(this._chartLayers.width);
    }

    if (this._legends.east?.length) {
      for (let legend of this._legends.east) {
        const config = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, legend.id);
        if (config.useDirectLegends) {
          legend.makeDirect("east");
        }
      }
    }
    if (this._legends.west?.length) {
      for (let legend of this._legends.west) {
        const config = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, legend.id);
        if (config.useDirectLegends) {
          legend.makeDirect("west");
        }
      }
    }
    if (this._legends.north?.length) {
      for (let legend of this._legends.north) {
        const config = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, legend.id);
        if (config.useDirectLegends) {
          legend.makeDirect("north");
        }
      }
    }
    if (this._legends.south?.length) {
      for (let legend of this._legends.south) {
        const config = SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this._paraState.config, legend.id);
        if (config.useDirectLegends) {
          legend.makeDirect("south");
        }
      }
    }

    // this._checkForLabelOverlap();
    this._createSVGViews();
  }

  protected _checkForLabelOverlap() {
    const views = Array.from(this.paraview.views.values()).filter(v => v instanceof Label);
    console.log('NUM VIEWS', views.length);
    for (let i = 0; i < views.length; i++) {
      for (let j = i + 1; j < views.length; j++) {
        const iAbsBbox = views[i].absoluteBbox;
        const jAbsBbox = views[j].absoluteBbox;
        const collis = rectsIntersect(iAbsBbox, jAbsBbox);
        if (collis) {
          console.log('chart contains overlapping views', views[i].id, views[j].id, collis, iAbsBbox, jAbsBbox, collis.escapeVector());
          break;
        }
      }
    }
  }

  protected _createSVGViews() {
    if (!this._paraState.config.chart.isTactileEnabled) return;
    const paperInfo = PAPER_INFO[this._paraState.pageSize];
    const pageWidth = (paperInfo.widthMm / MM_PER_INCH) * CSS_DPI;
    const pageHeight = (paperInfo.heightMm / MM_PER_INCH) * CSS_DPI;
    if (this._legends.south?.length && this._legends.south[0].height > pageHeight * 0.1) {
      const marginTop = this._paraState.config.chart.pageMarginTop * CSS_DPI;
      const marginBottom = this._paraState.config.chart.pageMarginBottom * CSS_DPI;
      const southLegendsBbox = bboxOfBboxes(...this._legends.south.map(legend => legend.bbox));
      const legendViewHeight = southLegendsBbox.height + marginBottom + this._padding.bottom;
      const legendViewY = pageHeight - legendViewHeight;
      this.paraview.addSVGView('legend', {
        x: 0,
        y: legendViewY,
        width: pageWidth,
        height: legendViewHeight
      });
      this.paraview.addSVGView('chart', {
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight - legendViewHeight
      });
    } else {
      this.paraview.addSVGView('chart', {
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight
      });
      this.paraview.removeSVGView('legend');
    }
  }

  protected _positionLegends() {
    if (this._legends.north?.length) {
      const firstLegend = this._legends.north[0]
      firstLegend.top = this._subtitleLabel?.paddedBottom ?? this._titleLabel?.paddedBottom ?? this.top;
      firstLegend.centerX = this.centerX;
      for (let i = 1; i < this._legends.north?.length; i++) {
        const l = this._legends.north[i];
        l.top = this._legends.north[i - 1].paddedBottom;
        l.centerX = this.centerX;
      }
    }
    if (this._legends.east?.length) {
      const firstLegend = this._legends.east[0]
      firstLegend.right = this.right;
      firstLegend.top = this._legends.north?.at(-1)?.paddedBottom ?? this._subtitleLabel?.paddedBottom ?? this._titleLabel?.paddedBottom ?? this.top;
      for (let i = 1; i < this._legends.east?.length; i++) {
        const l = this._legends.east[i];
        l.right = this._legends.east[i - 1].paddedLeft;
        l.top = this._subtitleLabel?.paddedBottom ?? this._titleLabel?.paddedBottom ?? this.top;
      }
    }
    if (this._legends.west?.length) {
      const firstLegend = this._legends.west[0]
      firstLegend.left = this.left;
      firstLegend.top = this._legends.north?.at(-1)?.paddedBottom ?? this._subtitleLabel?.paddedBottom ?? this._titleLabel?.paddedBottom ?? this.top;
      for (let i = 1; i < this._legends.west?.length; i++) {
        const l = this._legends.west[i];
        l.left = this._legends.west[i - 1].paddedRight;
        l.top = this._subtitleLabel?.paddedBottom ?? this._titleLabel?.paddedBottom ?? this.top;
      }
    }
    if (this._legends.south?.length) {
      const firstLegend = this._legends.south[0];
      firstLegend.bottom = this.bottom;
      firstLegend.centerX = this.centerX;
      for (let i = 1; i < this._legends.south?.length; i++) {
        const l = this._legends.south[i];
        l.bottom = this._legends.south[i - 1].top;
        l.centerX = this.centerX;
      }
    }
  }

  protected _positionAxes() {
    if (this._vertAxis) {
      this._vertAxis.left = this._legends.west?.at(-1)?.paddedRight ?? this.left;
      if (this._legends.north?.length) {
        this._vertAxis.paddedTop = this._legends.north.at(-1)?.paddedBottom ?? 0;
      } else if (this._subtitleLabel && this._paraState.config.chart.title.position === 'top') {
        this._vertAxis.top = this._subtitleLabel!.paddedBottom;
      } else if (this._titleLabel && this._paraState.config.chart.title.position === 'top') {
        this._vertAxis.top = this._titleLabel!.paddedBottom;
      } else {
        this._vertAxis.top = this.top;
      }
      this._vertAxis.y += this._totalsRoom.top;
    }
    if (this._secondaryVertAxis) {
      this._secondaryVertAxis.right = this._legends.east?.at(-1)?.left ?? this.right;
      if (this._legends.north?.length) {
        this._secondaryVertAxis.paddedTop = this._legends.north.at(-1)?.paddedBottom ?? 0;
      } else if (this._subtitleLabel && this._paraState.config.chart.title.position === 'top') {
        this._secondaryVertAxis.top = this._subtitleLabel!.paddedBottom;
      } else if (this._titleLabel && this._paraState.config.chart.title.position === 'top') {
        this._secondaryVertAxis.top = this._titleLabel!.paddedBottom;
      } else {
        this._secondaryVertAxis.top = this.top;
      }
    }
    if (this._horizAxis) {
      if (this._titleLabel && this._paraState.config.chart.title.position === 'bottom') {
        this._horizAxis.bottom = this._titleLabel.paddedTop;
      } else if (this._subtitleLabel && this._paraState.config.chart.title.position === 'bottom') {
        this._horizAxis.bottom = this._subtitleLabel.paddedTop;
      } else if (this._legends.south?.length) {
        this._horizAxis.bottom = this._legends.south.at(-1)?.paddedTop ?? this.bottom;
      } else {
        this._horizAxis.bottom = this.bottom;
      }
      this._horizAxis.left = this._vertAxis?.right ?? 0;
    }
  }

  protected _positionLayers() {
    if (this._vertAxis) {
      this._chartLayers.left = this._vertAxis.right;
    } else if (this._horizAxis) {
      this._chartLayers.centerX = this._horizAxis?.centerX;
    } else if (this._legends.west?.length) {
      this._chartLayers.left = this._legends.west.at(-1)?.right ?? 0;
    } else {
      this._chartLayers.left = 0;
    }
    this._chartLayers.bottom = this._horizAxis?.top ?? this._height;
  }

  protected _positionDirectLabelStrip() {
    if (this._directLabelStrip) {
      this._directLabelStrip.left = this._chartLayers.right;
      this._directLabelStrip.top = this._chartLayers.top;
    }
  }

  protected _createHorizAxis(facet: Facet, chartInfo: PlaneChartInfo, length: number) {
    if (length <= 0) {
      console.warn('invalid horiz axis length');
      length = 0;
    }
    while (true) {
      try {
        this._horizAxis?.remove();
        this._horizAxis = new HorizAxis(this.paraview, facet, chartInfo, length);
        const horizAxisFacet = this.paraview.paraState.chartInfo.horizFacet!;
        this._horizAxis.setAxisLabelText(horizAxisFacet.label);
        this._horizAxis.createComponents();
        this._horizAxis.layoutComponents();
        this._horizAxis.updateSize();
        break;
      } catch (e) {
        if (e instanceof LabelOverlapError) {
          this._paraState.updateConfig(draft => {
            draft.axis.horiz.isStaggerLabels = true;
          }, true);
        } else {
          throw e;
        }
      }
    }
  }

  protected _createVertAxis(facet: Facet, chartInfo: PlaneChartInfo, length: number) {
    if (length <= 0) {
      console.warn('invalid vert axis length');
      length = 0;
    }
    this._vertAxis?.remove();
    this._vertAxis = new VertAxis(this.paraview, facet, chartInfo, length);
    const vertAxisFacet = this.paraview.paraState.chartInfo.vertFacet!;
    this._vertAxis.setAxisLabelText(vertAxisFacet.label);
    this._vertAxis.createComponents();
    this._vertAxis.layoutComponents();
    this._vertAxis.updateSize();
  }

  protected _createSecondaryVertAxis(facet: Facet, chartInfo: PlaneChartInfo, length: number) {
    this._secondaryVertAxis?.remove();
    this._secondaryVertAxis = new VertAxis(this.paraview, facet, chartInfo, length, false);
    this._secondaryVertAxis.setAxisLabelText(facet.label);
    this._secondaryVertAxis.createComponents();
    this._secondaryVertAxis.layoutComponents();
    this._secondaryVertAxis.updateSize();
  }

  // The chart info decides, so the Legend dialog's direct labels checkbox
  // reports exactly what is drawn
  protected get _shouldAddDirectLabelStrip(): boolean {
    return this._paraState.chartInfo.isDirectLabelsDrawn();
  }

  protected get _shouldAddLegend(): boolean {
    //NB: Deprecated, use individual legend() functions in chartInfo files instead
    return this._paraState.config.legend.isAlwaysDrawLegend;
    /*
    return this._paraState.config.legend.isDrawLegend &&
      (this._paraState.config.legend.isAlwaysDrawLegend
        // XXX direct label strip won't exist when this is called
        || (this._shouldAddDirectLabelStrip && this._paraState.config.chart.hasLegendWithDirectLabels)
        || (!this._shouldAddDirectLabelStrip && this._paraState.model!.multi));
        */
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting) {
    this.paraview.paraState.chartInfo.settingDidChange(path, oldValue, newValue);
    // FONT UNIFICATION (Plan A): 'chart.fontFamily' added. Label sizes are
    // measured in JS, so a new family needs the same rebuild as a new scale.
    // 'chart.fontWeight' too (Text Options): heavier text is wider.
    // 'chart.letterSpacing' and 'chart.wordSpacing' too (Text Options):
    // spaced-out text is wider; and the line spacing of wrapped titles
    // ('chart.lineHeight'). Low-vision mode, and its scale, too: they
    // multiply the chart's text size (--chart-font-scale, ParaChart).
    if (['chart.width', 'chart.height', 'chart.fontSize', 'chart.fontFamily', 'chart.fontWeight',
      'chart.letterSpacing', 'chart.wordSpacing', 'chart.lineHeight', 'ui.isLowVisionModeEnabled', 'ui.lowVisionFontScale',
      'chart.isTactileEnabled',
      'chart.tactileBrailleGrade', 'chart.tactileLabelMode', 'chart.pageSize', 'chart.tactilePageSize',
      'chart.pageMarginLeft', 'chart.pageMarginRight', 'chart.pageMarginTop', 'chart.pageMarginBottom'
    ].includes(path)) {
      this.updateSize();
      this.clearChildren();
      this._populate();
    }
    super.settingDidChange(path, oldValue, newValue);
  }

  async storeDidChange(key: string, value: any): Promise<void> {
    await super.storeDidChange(key, value);
  }

  // noticePosted(key: string, value: any): void {
  //   this.log.info('NOTICE', key);
  //   if (key === 'animRevealEnd') {
  //     const shouldAddDirectLabelStrip = this._paraState.settings.chart.hasDirectLabels
  //       && this.type === 'line'
  //       && /*this._chartLayers.dataLayer.settings.isAlwaysShowSeriesLabel || */
  //         this._paraState.model!.multi;
  //     if (shouldAddDirectLabelStrip) {
  //       const horizAxisPos = this._paraState.settings.axis.horiz.position;
  //       const plotRow = (this._chartInfo.axisInfo && horizAxisPos === 'north'
  //         ? 1
  //         : 0) + (this._titleLabel ? 1 : 0);
  //       this.log.info('PLOT ROW', plotRow);
  //       // this._directLabelStrip = new DirectLabelStrip(this._chartLayers.dataLayer as LinePlotView);
  //       // this._grid.append(this._directLabelStrip, {
  //       //   x: 2,
  //       //   y: plotRow,
  //       //   height: 1
  //       // });
  //     }
  //   }
  // }

  protected _createId() {
    return 'doc-view';
  }

  get role() {
    return 'graphics-document';
  }

  get roleDescription() {
    return `${this.type} chart`;
  }

  get chartLayers() {
    return this._chartLayers;
  }

  get titleText() {
    return this._titleText;
  }

  setTitleText(text?: string) {
    this._titleText = text
      ?? this._paraState.config.chart.title.text
      ?? '[TITLE]';
    if (this._titleLabel) {
      this._titleLabel.text = this._titleText;
    }
  }

  get horizAxis() {
    return this._horizAxis;
  }

  get vertAxis() {
    return this._vertAxis;
  }

  /** A combo chart's second vertical axis */
  get secondaryVertAxis() {
    return this._secondaryVertAxis;
  }

  get xAxis() {
    return this.getAxisForCoord('x');
  }

  get yAxis() {
    return this.getAxisForCoord('y');
  }

  getAxisForCoord(coord: AxisCoord) {
    if (this._horizAxis?.coord === coord) {
      return this.paraview.paraState.type == 'bar' ? this._vertAxis : this._horizAxis;
    } else if (this._vertAxis?.coord === coord) {
      return this.paraview.paraState.type == 'bar' ? this._horizAxis : this._vertAxis;
    }
    this.log.info('no axis!', this._horizAxis, this._vertAxis, coord)
    return undefined;
  }

  /*protected get _hotkeyActions() {
    return hotkeyActions.global;
  }

  get keymap() {
    return keymaps.global;
  }*/

  private createTitle() {
    this._titleLabel?.remove();
    this._titleLabel = new Label(this.paraview, {
      id: 'chart-title',
      role: 'heading',
      classList: ['chart-title'],
      text: this._titleText,
      wrapWidth: this._width,
      justify: this._paraState.config.chart.title.align
    });
    const isTop = this._paraState.config.chart.title.position === 'top';
    this._titleLabel.padding = {
      top: isTop ? 0 : this._paraState.config.chart.title.margin,
      right: 0,
      bottom: isTop ? this._paraState.config.chart.title.margin : 0,
      left: 0
    };
    this._titleLabel.canHeightFlex = false;
    this.append(this._titleLabel);
  }

  removeTitle() {
    this._titleLabel?.remove();
  }

  protected _createSubtitle() {
    this._subtitleLabel?.remove();
    this._subtitleLabel = new Label(this.paraview, {
      id: 'chart-subtitle',
      role: 'heading',
      classList: ['chart-subtitle'],
      text: this._paraState.chartInfo.conciseSummary.text,
      wrapWidth: this._width,
      justify: this._paraState.config.chart.subtitle.align
    });
    const isTop = this._paraState.config.chart.title.position === 'top';
    this._subtitleLabel.padding = {
      top: isTop ? 0 : this._paraState.config.chart.subtitle.margin,
      right: 0,
      bottom: isTop ? this._paraState.config.chart.subtitle.margin : 0,
      left: 0
    };
    this._subtitleLabel.canHeightFlex = false;
    this.append(this._subtitleLabel);
  }

  protected _positionTitles() {
    if (this._paraState.config.chart.title.position === 'top') {
      if (this._titleLabel) {
        this._titleLabel.top = this.top;
        if (this._subtitleLabel) {
          this._subtitleLabel.top = this._titleLabel.paddedBottom;
        }
      } else if (this._subtitleLabel) {
        this._subtitleLabel.top = this.top;
      }
    } else {
      if (this._subtitleLabel) {
        this._subtitleLabel.bottom = this.bottom;
        if (this._titleLabel) {
          this._titleLabel.bottom = this._subtitleLabel.paddedTop;
        }
      } else if (this._titleLabel) {
        this._titleLabel.bottom = this.bottom;
      }
    }
    if (this._titleLabel) {
      if (this._paraState.config.chart.title.align === 'start') {
        this._titleLabel.left = this.left;
      } else if (this._paraState.config.chart.title.align === 'end') {
        this._titleLabel.right = this.right;
      } else {
        this._titleLabel.centerX = this.centerX;
      }
    }
    if (this._subtitleLabel) {
      if (this._paraState.config.chart.subtitle.align === 'start') {
        this._subtitleLabel.left = this.left;
      } else if (this._paraState.config.chart.subtitle.align === 'end') {
        this._subtitleLabel.right = this.right;
      } else {
        this._subtitleLabel.centerX = this.centerX;
      }
    }
  }

  protected _childDidResize(_kid: View) {
    this.updateSize(false);
  }

  protected _boundingSizeDidChange() {
    this.paraview.computeViewBox();
  }

  /*updateAllKeymaps() {
    const update = (v: View) => {
      v.updateKeymap();
      v.children.forEach(update);
    };
    update(this);
  }*/

  createLegends() {
    const margin = this._paraState.config.legend.margin;
    this._legends.east?.forEach(l => l.remove());
    this._legends.west?.forEach(l => l.remove());
    this._legends.north?.forEach(l => l.remove());
    this._legends.south?.forEach(l => l.remove());
    this._legends.east = [];
    this._legends.west = [];
    this._legends.north = [];
    this._legends.south = [];
    this._paraState._legends = [];
    // Number the legends from 0 on every build, so a legend keeps its ID
    // (legend-0, legend-1, …) and the per-legend settings saved under it.
    // Only some rebuild paths reset the counter, so the first legend could be
    // legend-1 on one build and legend-0 on the next, losing its settings
    // (e.g. "Use direct legend" from the Legend dialog).
    this._paraState.resetLegendID();
    const tactile = this._paraState.config.chart.isTactileEnabled;
    for (const item of this.paraview.paraState.chartInfo.legend()) {
      const position = (tactile && 'south') || item.position;
      const items = item.items;
      if (position === 'east') {
        const eastLegend = new Legend(this.paraview, items,
          {
            orientation: 'vert',
            rowGap: 10,
            position: 'east'
          });
        eastLegend.padding = {
          top: 0,
          right: 0,
          bottom: 0,
          left: margin,
        };
        this._legends.east?.push(eastLegend);
        this.append(eastLegend);
        this._paraState._legends.push(eastLegend);
        // this._legends.east.updateSize();
        // this._grid.setColGap(this._directLabelStrip ? 2 : 1, margin);
      } else if (position === 'west') {
        const westLegend = new Legend(this.paraview, items,
          {
            orientation: 'vert',
            rowGap: 10,
            position: 'west'
          });
        westLegend.padding = {
          top: 0,
          right: margin,
          bottom: 0,
          left: 0
        };
        this._legends.west?.push(westLegend);
        this.append(westLegend);
        this._paraState._legends.push(westLegend);
        // this._grid.addColumnLeft();
      } else if (position === 'south') {
        const southLegend = new Legend(this.paraview, items, {
          orientation: 'horiz',
          wrapWidth: this._width,
          rowGap: 10,
          position: 'south'
        });
        southLegend.padding = {
          top: margin / 2,
          right: 0,
          bottom: 0,
          left: 0
        };
        this._legends.south?.push(southLegend);
        this.append(southLegend);
        this._paraState._legends.push(southLegend);
      } else if (position === 'north') {
        const northLegend = new Legend(this.paraview, items, {
          orientation: 'horiz',
          wrapWidth: this._width,
          rowGap: 10,
          position: 'north'
        });
        northLegend.padding = {
          top: 0,
          right: 0,
          bottom: margin,
          left: 0
        };
        // this._grid.insertRow(this._paraState.settings.chart.title.isDrawTitle && this._paraState.title ? 1 : 0);
        // this._grid.append(this._legends.north, {
        //   x: 1,
        //   y: 0,
        //   width: 1,
        //   colAlign: 'center',
        //   //margin: {bottom: margin}
        // });
        this._legends.north?.push(northLegend);
        this.append(northLegend);
        this._paraState._legends.push(northLegend);
      }
    }
  }

  content() {
    const isTitleHighlighted = this._paraState.model!.allTitleAnnotations.length > 0;
    const isVerticalAxisHighlighted = this._paraState.model!.allAxisAnnotations.filter(a => a.axis == 'y' && a.kind == 'highlight').length > 0;
    const isHorizontallAxisHighlighted = this._paraState.model!.allAxisAnnotations.filter(a => a.axis == 'x' && a.kind == 'highlight').length > 0;
    return svg`
      ${this._titleLabel && isTitleHighlighted
        ? this._titleLabel.renderHighlight('bg') : ''}
      ${this._horizAxis && isHorizontallAxisHighlighted
        ? this._horizAxis.renderHighlight('bg') : ''}
      ${this._vertAxis && isVerticalAxisHighlighted
        ? this._vertAxis.renderHighlight('bg') : ''}
      ${this._legends.east?.length && this._paraState.isEastLegendHighlighted
        ? this._legends.east.forEach(l => l.renderHighlight('bg')) : ''}
      ${this._legends.west?.length && this._paraState.isWestLegendHighlighted
        ? this._legends.west.forEach(l => l.renderHighlight('bg')) : ''}
      ${this._legends.north?.length && this._paraState.isNorthLegendHighlighted
        ? this._legends.north.forEach(l => l.renderHighlight('bg')) : ''}
      ${this._legends.south?.length && this._paraState.isSouthLegendHighlighted
        ? this._legends.south.forEach(l => l.renderHighlight('bg')) : ''}
      ${this._paraState.index === 0 ? this._closeX.render() : ''}
      ${super.content()}
      ${this._titleLabel && isTitleHighlighted
        ? this._titleLabel.renderHighlight('fg') : ''}
      ${this._horizAxis && isHorizontallAxisHighlighted
        ? this._horizAxis.renderHighlight('fg') : ''}
      ${this._vertAxis && isVerticalAxisHighlighted
        ? this._vertAxis.renderHighlight('fg') : ''}
      ${this._legends.east?.length && this._paraState.isEastLegendHighlighted
        ? this._legends.east.forEach(l => l.renderHighlight('fg')) : ''}
      ${this._legends.west?.length && this._paraState.isWestLegendHighlighted
        ? this._legends.west.forEach(l => l.renderHighlight('fg')) : ''}
      ${this._legends.north?.length && this._paraState.isNorthLegendHighlighted
        ? this._legends.north.forEach(l => l.renderHighlight('fg')) : ''}
      ${this._legends.south?.length && this._paraState.isSouthLegendHighlighted
        ? this._legends.south.forEach(l => l.renderHighlight('fg')) : ''}
    `;
  }

}
