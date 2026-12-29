import { ClassInfo } from 'lit/directives/class-map.js';
import { TemplateResult, svg } from 'lit';
import { View, Container } from './base_view';
import { SimpleGridLayout, type Layout } from './layout';
import { type DataSymbolType, DataSymbol, DataSymbolOptions } from './symbol';
import { symbolTypeWithFill } from './symbol_style';
import { Kept } from './sketch/sketch_paths';
import type { SketchStyle } from './sketch/sketch';
import { sketchStyle, type SymbolSketch } from './sketch/sketch_style';
import { Label } from './label';
import { SettingsManager } from '../state';
import { RectShape } from './shape/rect';
import { type ViewContext } from './view_context';
import { HIGHLIGHT_PADDING } from '../common';
import { type CardinalDirection, type LegendConfig } from '../config/config_types';
import { BubblePlotView } from './layers/data/chart_type/bubble_plot_view';
import { ScatterPlotView } from './layers';
import { clearOfItems, StatusSwatch, type StatusLegendItem } from './status_legend';

const DEFAULT_WRAP_WIDTH = 100;
const DEFAULT_SYMBOL_SCALE = 1;
const TACTILE_SYMBOL_SCALE = 8;
const DEFAULT_SYMBOL_LABEL_GAP_MULTIPLIER = 1;
const TACTILE_SYMBOL_LABEL_GAP_MULTIPLIER = 3;

export type SeriesAttrs = {
  color: string;
  symbol: DataSymbolType;
};

export interface LegendItem {
  label: string;
  seriesKey: string;
  symbol?: DataSymbolType;
  symbolOptions?: Partial<DataSymbolOptions>;
  colorIndex: number;
  datapointIndex?: number;
  clusterIndex?: number;
  bubbleSize?: "small" | "medium" | "large"
  /** Whether the chart hatches what this stands for (a bar, slice, or bubble) when it's sketched, so its swatch is too */
  isHatched?: boolean;
}

/** How to sketch an item's symbol, as the chart does: hatched if what it stands for is, in the same direction */
export function legendSketch(item: LegendItem, style: SketchStyle | null, key: string, numColors: number): SymbolSketch | undefined {
  return style
    ? { style, key, color: item.colorIndex % numColors, isHatched: item.isHatched, kept: new Kept() }
    : undefined;
}

export interface LegendItemsWithPosition {
  items: LegendItem[];
  position: CardinalDirection;
  /** Shown after the items, as a group of their own */
  statuses?: StatusLegendItem[];
}

export type LegendOrientation = 'horiz' | 'vert';

export interface LegendOptions {
  orientation: LegendOrientation;
  wrapWidth: number;
  rowGap: number;
  position?: CardinalDirection;
  statuses: StatusLegendItem[];
}

const intersperse = (...arrays: any[][]) => {
  const out: any[] = [];
  for (let i = 0; i < Math.max(...arrays.map(a => a.length)); i++) {
    arrays.forEach(array => {
      if (array[i] !== undefined) {
        out.push(array[i]);
      }
    });
  }
  return out;
};

export class Legend extends Container(View) {

  declare protected _parent: Layout;

  protected _grid!: SimpleGridLayout;
  protected symbols: View[] = [];
  protected labels: View[] = []
  // The statuses' swatches and labels: in the grid's last rows, or if it goes
  // across, in a grid of their own under it, unless there are no other items
  protected _statusViews: View[] = [];
  protected _statusGrid?: SimpleGridLayout;

  constructor(paraview: ViewContext,
    protected _items: LegendItem[],
    protected _options: Partial<LegendOptions> = { orientation: 'vert' }
  ) {
    super(paraview);
  }

  get config() {
    return SettingsManager.getGroupLinkForInstance<LegendConfig>('legend', this.paraview.paraState.config, this.id);
  }

  get options() {
    return this._options;
  }


  get classInfo() {
    return { legend: true };
  }

  get numRows(): number {
    return this._grid.numRows;
  }

  protected _addedToParent() {
    this.id = `legend-${this.paraview.paraState.nextLegendID()}`
    const symbols: View[] = [];
    const labels: View[] = [];
    const hasLegendBox = this.config.boxStyle.outline !== 'none' || this.config.boxStyle.fill !== 'none';
    // Sketched like the chart's symbols
    const style = sketchStyle(this.paraview.paraState.config);
    this._items.forEach((item, i) => {
      symbols.push(DataSymbol.fromType(
        this.paraview,
        // An item's own symbol takes chart.symbolFill's fill, like the
        // chart's symbols (symbol_style.ts); its size stays the legend's
        this.paraview.paraState.config.chart.isDrawSymbols
          ? (item.symbol ? symbolTypeWithFill(item.symbol, this.paraview.paraState.config.chart.symbolFill) : 'square.solid')
          : 'square.solid',
        {
          colorIndex: item.colorIndex,
          lighten: item.symbolOptions?.lighten ?? false,
          baseSize: item.symbolOptions?.baseSize ??
            (this.paraview.paraState.config.chart.isTactileEnabled
              ? TACTILE_SYMBOL_SCALE
              : DEFAULT_SYMBOL_SCALE),
          dashed: item.symbolOptions?.dashed ?? false,
          sketch: legendSketch(item, style, `${this.id}/${i}`, this.paraview.paraState.colors.numSeriesColors),
          pointerEnter: (e) => {
            this.pointerEnterActions(item);
          },
          pointerLeave: (e) => {
            this.pointerLeaveAction(item);
          },
          click: (e) => {
            this.clickAction(item);
          }
        }
      ));
      if (item.bubbleSize) {
        symbols.at(-1)!.styleInfo = { fill: "hsl(0, 0%, 90%)", ...symbols.at(-1)!.styleInfo };
      }
      labels.push(new Label(this.paraview, {
        text: item.label,
        x: 0,
        y: 0,
        // textAnchor: 'start',
        wrapWidth: this._options.wrapWidth ?? DEFAULT_WRAP_WIDTH,
        classList: ['legend-label'],
        pointerEnter: (e) => {
          this.pointerEnterActions(item);
        },
        pointerLeave: (e) => {
          this.pointerLeaveAction(item);
        },
        click: (e) => {
          this.clickAction(item);
        }
      }));
    });
    this.symbols = symbols;
    this.labels = labels;
    const symLabelGap = this.paraview.paraState.config.legend.symbolLabelGap *
      (this.paraview.paraState.config.chart.isTactileEnabled
        ? TACTILE_SYMBOL_LABEL_GAP_MULTIPLIER
        : DEFAULT_SYMBOL_LABEL_GAP_MULTIPLIER);
    const pairGap = this.paraview.paraState.config.legend.pairGap;
    const padding = hasLegendBox ? this.paraview.paraState.config.legend.padding : 0;
    const statuses = this._options.statuses ?? [];
    const statusSymbols = statuses.map(status => new StatusSwatch(this.paraview, status));
    const statusLabels = statuses.map(({ label }) => new Label(this.paraview, {
      text: label,
      x: 0,
      y: 0,
      wrapWidth: this._options.wrapWidth ?? DEFAULT_WRAP_WIDTH,
      classList: ['legend-label'],
    }));
    this._statusViews = intersperse(statusSymbols, statusLabels);
    if (this._options.orientation === 'vert') {
      const rowGaps = this._options.rowGap
        ? new Array<number>(labels.length + statuses.length + 1).fill(this._options.rowGap) : undefined;
      if (rowGaps && labels.length && statuses.length) rowGaps[labels.length - 1] = this._groupGap;
      this._grid = new SimpleGridLayout(this.paraview, {
        numCols: 2,
        colGaps: symLabelGap,
        colAligns: ['center', 'start'],
        rowGaps
      }, 'legend-grid');
      this._grid.padding = padding;
      [...intersperse(symbols, labels), ...this._statusViews].forEach(view => this._grid.append(view));
    } else {
      this._grid = this._rowsAcross(symbols.length ? symbols : statusSymbols, labels.length ? labels : statusLabels, symLabelGap, pairGap, padding);
      if (symbols.length && statuses.length) {
        this._statusGrid = this._rowsAcross(statusSymbols, statusLabels, symLabelGap, pairGap, padding);
      }
    }
    this._grid.layoutViews();
    this.append(this._grid);
    if (this._statusGrid) {
      this._statusGrid.layoutViews();
      this.append(this._statusGrid);
      // Each centered, one above the other
      const grids = [this._grid, this._statusGrid];
      const width = Math.max(...grids.map(grid => grid.paddedWidth));
      for (const grid of grids) grid.x = (width - grid.paddedWidth) / 2;
      this._statusGrid.y = this._grid.paddedHeight - 2 * padding + this._groupGap;
    }
    // this.prepend(new Rect(this._width, this._height, 'white'));

    if (hasLegendBox) {
      this.prepend(new RectShape(this.paraview, {
        width: Math.max(this._grid.width, this._statusGrid?.width ?? 0),
        height: this._statusGrid ? this._statusGrid.y + this._statusGrid.height : this._grid.height,
        fill: this.config.boxStyle.fill,
        stroke: this.config.boxStyle.outline,
        strokeWidth: this.config.boxStyle.outlineWidth
      }));
    }
    this.updateSize();
  }

  /** The space between the series and the statuses */
  protected get _groupGap(): number {
    return 2 * (this._options.rowGap ?? 0);
  }

  /** Symbols and their labels in as few rows as fit */
  protected _rowsAcross(symbols: View[], labels: View[], symLabelGap: number, pairGap: number, padding: number): SimpleGridLayout {
    let labelsPerRow = labels.length;
    let grid: SimpleGridLayout;
    while (true) {
      const colGaps = intersperse(
        new Array(labelsPerRow).fill(symLabelGap),
        new Array(labelsPerRow - 1).fill(pairGap));
      const numRows = Math.ceil(labels.length / labelsPerRow);
      grid = new SimpleGridLayout(this.paraview, {
        numCols: labelsPerRow * 2,
        colGaps: colGaps,
        rowGaps: new Array(numRows - 1).fill(this._options.rowGap)
      }, 'legend-grid');
      grid.padding = padding;
      for (let i = 0; i < symbols.length; i++) {
        grid.append(symbols[i]);
        grid.append(labels[i]);
      }
      grid.updateSize();
      if (this._options.wrapWidth === undefined ||
        grid.paddedWidth <= this._options.wrapWidth ||
        labelsPerRow === 1) {
        break;
      }
      labelsPerRow--;
      // This is necessary to unset v.parent; it does have the side-effect
      // of resizing the grid, which isn't really necessary
      symbols.forEach(v => v.remove());
      labels.forEach(v => v.remove());
    }
    grid.colAligns = intersperse(
      new Array(labelsPerRow).fill('center'),
      new Array(labelsPerRow).fill('start'));
    return grid;
  }

  // Once the items are next to their data, move the statuses out of their way
  protected _clearStatuses(room: number) {
    if (!this._statusViews.length || !this._items.length) return;
    const extent = (views: View[]) => ({ top: Math.min(...views.map(v => v.top)), bottom: Math.max(...views.map(v => v.bottom)) });
    const items = extent([...this.symbols, ...this.labels]);
    if (this._statusGrid) {
      this._statusGrid.y = Math.max(this._statusGrid.y, items.bottom + this._groupGap);
      return;
    }
    const statuses = extent(this._statusViews);
    const move = clearOfItems(items, statuses.bottom - statuses.top, room, this._groupGap) - statuses.top;
    this._statusViews.forEach(view => { view.y += move; });
  }

  protected pointerEnterActions(item: LegendItem) {
    if (item.bubbleSize) {
      if (this.paraview.paraState.pinnedBubbleSize !== null) return;
      (this.paraview.documentView?.chartLayers.dataLayer as BubblePlotView).dimOtherSizes(item.bubbleSize);
      return;
    }
    if (item.clusterIndex !== undefined) {
      if (this.paraview.paraState.pinnedCluster !== null) return;
      (this.paraview.documentView?.chartLayers.dataLayer as ScatterPlotView).dimOtherClusters(item.seriesKey, item.colorIndex)
      return;
    }
    if (this.paraview.paraState.isSeriesHidden(item.seriesKey)) return;
    if (this.paraview.paraState.pinnedSeriesKey !== null) return;

    this.paraview.paraState.dimOtherSeries(item.seriesKey);
  }

  protected pointerLeaveAction(item: LegendItem) {
    if (item.bubbleSize) {
      if (this.paraview.paraState.pinnedBubbleSize !== null) return;
      this.paraview.paraState.clearAllPointsDimming();
    }
    if (item.clusterIndex !== undefined) {
      if (this.paraview.paraState.pinnedCluster !== null) return;
      this.paraview.paraState.clearAllPointsDimming();
      return;
    }
    if (this.paraview.paraState.pinnedSeriesKey !== null) return;
    this.paraview.paraState.clearAllSeriesDimming();

  }

  protected clickAction(item: LegendItem) {
    if (item.bubbleSize) {
      if (this.paraview.paraState.pinnedBubbleSize === item.bubbleSize
        || this.paraview.paraState.isSizeHidden(item.bubbleSize)
      ) {
        if (this.paraview.paraState.isSizeHidden(item.bubbleSize)) {
          (this.paraview.documentView?.chartLayers.dataLayer as BubblePlotView).unhideSize(item.bubbleSize)
        }
        else {
          (this.paraview.documentView?.chartLayers.dataLayer as BubblePlotView).unpinBubbleSize();
          (this.paraview.documentView?.chartLayers.dataLayer as BubblePlotView).hideSize(item.bubbleSize);
        }
      }
      else {
        (this.paraview.documentView?.chartLayers.dataLayer as BubblePlotView).pinBubbleSize(item.bubbleSize);
      }
      return;
    }
    else if (item.clusterIndex !== undefined) {
      if (this.paraview.paraState.pinnedCluster === item.clusterIndex
        || this.paraview.paraState.isClusterHidden(item.clusterIndex)
      ) {
        if (this.paraview.paraState.isClusterHidden(item.clusterIndex)) {
          (this.paraview.documentView?.chartLayers.dataLayer as ScatterPlotView).unhideCluster(item.seriesKey, item.clusterIndex)
        }
        else {
          (this.paraview.documentView?.chartLayers.dataLayer as ScatterPlotView).unpinCluster();
          (this.paraview.documentView?.chartLayers.dataLayer as ScatterPlotView).hideCluster(item.seriesKey, item.clusterIndex);
        }
      }
      else {
        (this.paraview.documentView?.chartLayers.dataLayer as ScatterPlotView).pinCluster(item.seriesKey, item.clusterIndex);
      }
      return;
    }
    if (this.paraview.paraState.pinnedSeriesKey === item.seriesKey
      || this.paraview.paraState.isSeriesHidden(item.seriesKey)
    ) {
      if (this.paraview.paraState.isSeriesHidden(item.seriesKey)) {
        this.paraview.paraState.unhideSeries(item.seriesKey)
      }
      else {
        this.paraview.paraState.unpinSeries();
        this.paraview.paraState.hideSeries(item.seriesKey)
      }
    } else {
      this.paraview.paraState.pinSeries(item.seriesKey);
    }
  }

  computeSize(): [number, number] {
    const width = this._grid?.paddedWidth ?? 0;
    return this._statusGrid
      ? [Math.max(width, this._statusGrid.paddedWidth), this._statusGrid.y + this._statusGrid.paddedHeight]
      : [width, this._grid?.paddedHeight ?? 0];
  }

  makeDirect(dir: CardinalDirection) {
    const bundledItems = [];
    const alreadyMoved: number[] = [];
    const dataLayer = this.paraview.documentView?.chartLayers.dataLayer!;
    const clv = dataLayer.chartLandingView!;
    if (dir == "east" || dir == "west") {
      if (['bar'].includes(this.paraview.paraState.type)) {
        return;
      }
      for (let i = 0; i < this._items.length; i++) {
        let newY = 0;
        if (dir == "east") {
          const lastDatapointView = clv.getSeriesView(this._items[i].seriesKey)!.children.at(-1)!;
          newY = lastDatapointView.centerY;
        }
        else if (dir == "west") {
          const firstDatapointView = clv.getSeriesView(this._items[i].seriesKey)!.children.at(0)!;
          newY = firstDatapointView.centerY;
        }
        this._grid.children[2 * i].centerY = newY;
        this._grid.children[2 * i + 1].centerY = newY;
        bundledItems.push([this._grid.children[2 * i], this._grid.children[2 * i + 1]])
      }
      const sortedItems = bundledItems.toSorted((a, b) => a[1].y - b[1].y);
      for (let i = 0; i < sortedItems.length; i++) {
        for (let j = i + 1; j < sortedItems.length; j++) {
          const child1 = sortedItems[i][1];
          const child2 = sortedItems[j][1];
          if (child1.intersects(child2)) {
            const midpoint = (child1.y + child2.y) / 2;
            if (!alreadyMoved.includes(i)) {
              sortedItems[i].forEach(c => c.y -= (child1.bottom - midpoint));
              sortedItems[j].forEach(c => c.y += (midpoint - child2.top));
            }
            else {
              sortedItems[j].forEach(c => c.y += (midpoint - child2.top) + (child1.bottom - midpoint));
            }
            alreadyMoved.push(i, j);
          }
        }
      }
    }
    else if (dir == "north" || dir == "south") {
      if (['column', 'line', 'scatter'].includes(this.paraview.paraState.type)) {
        return;
      }
      for (let i = 0; i < this._items.length; i++) {
        // Center each entry's symbol on the horizontal middle of its series'
        // last (south) or first (north) datapoint, e.g. a bar segment.
        // Positions are compared on the page (absolute coordinates), since
        // the legend and the data layer sit in different containers.
        // Horizontal bars used to be drawn as rotated columns, and this was
        // computed from the datapoint's vertical position with a hand-tuned
        // offset; that broke when bars became natively horizontal (#1461).
        const seriesView = clv.getSeriesView(this._items[i].seriesKey)!;
        const datapointView = dir == "south" ? seriesView.children.at(-1)! : seriesView.children.at(0)!;
        const targetX = datapointView.absoluteLeft + datapointView.width / 2;
        const symbol = this._grid.children[2 * i];
        const label = this._grid.children[2 * i + 1];
        const horizDiff = label.centerX - symbol.centerX;
        // How far the symbol's containers shift it on the page
        const containerShift = symbol.absoluteLeft - symbol.left;
        symbol.centerX = targetX - containerShift;
        label.centerX = symbol.centerX + horizDiff;
        bundledItems.push([symbol, label]);
      }
      const sortedItems = bundledItems.toSorted((a, b) => a[1].y - b[1].y);
      for (let i = 0; i < sortedItems.length; i++) {
        for (let j = i + 1; j < sortedItems.length; j++) {
          const child1 = sortedItems[i][1];
          const child2 = sortedItems[j][1];
          if (sortedItems[i][1].intersects(sortedItems[j][0])
            || sortedItems[i][1].intersects(sortedItems[j][1])) {
            const midpoint = (child1.y + child2.y) / 2;
            if (!alreadyMoved.includes(i)) {
              sortedItems[j].forEach(c => c.y += child1.height);
            }
            else {
              sortedItems[j].forEach(c => c.y += (midpoint - child2.top) + (child1.bottom - midpoint));
            }
            alreadyMoved.push(i, j);
          }
        }
      }
    }
    this._clearStatuses(dataLayer.height);
  }

  renderHighlight(type: 'fg' | 'bg') {
    return svg`
      <rect
        x=${this.x + this.padding.left - HIGHLIGHT_PADDING / 2}
        y=${this.y + this.padding.top - HIGHLIGHT_PADDING / 2}
        width=${this.width + HIGHLIGHT_PADDING}
        height=${this.height + HIGHLIGHT_PADDING}
        class="view-highlight-${type}"
      ></rect>
    `;
  }

  content() {
    this._items.forEach((item, i) => {
      let visited = item.datapointIndex !== undefined
        ? this.paraview.paraState.isVisited(
          this.paraview.paraState.model!.seriesKeys[0], item.datapointIndex)
        : this.paraview.paraState.isVisitedSeries(item.label);
      let hidden = this.paraview.paraState.isSeriesHidden(item.seriesKey) ? true : false;
      if (this.paraview.paraState.pinnedSeriesKey == item.seriesKey) {
        visited = true;
      }
      if (item.bubbleSize) {
        visited = false;
        hidden = false;
        if (this.paraview.paraState.isSizeHidden(item.bubbleSize)) {
          hidden = true
        }
        if (this.paraview.paraState.pinnedBubbleSize == item.bubbleSize) {
          visited = true;
        }
      }
      if (item.clusterIndex !== undefined) {
        visited = false;
        hidden = false;
        if (this.paraview.paraState.isClusterHidden(item.clusterIndex)) {
          hidden = true
        }
        if (this.paraview.paraState.pinnedCluster == item.clusterIndex) {
          visited = true;
        }
      }
      if (visited) {
        this._grid.highlightViews([this.symbols[i], this.labels[i]], 'red');
      }
      else if (hidden) {
        this._grid.removeRegionHighlight([this.symbols[i], this.labels[i]]);
        this._grid.highlightViews([this.symbols[i], this.labels[i]], 'black');
      }
      else {
        this._grid.removeRegionHighlight([this.symbols[i], this.labels[i]]);
      }
    });
    return super.content();
  }

}