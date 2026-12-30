import { svg, TemplateResult } from 'lit';
import { type ClassInfo, classMap } from 'lit/directives/class-map.js';
import { type StyleInfo } from 'lit/directives/style-map.js';
import { Datapoint } from '@fizz/chartsignal-internal';
import { DataSymbol } from '../symbol';
import { pointStatus, projectionStep, type PointStatus } from '../../common/point_status';
import { symbolTypeWithFill, symbolScaleForRadius } from '../symbol_style';
// How the visited point is marked: the color change, or a halo
import { usesVisitedHalo, showsVisitedHalo, HALO_SCALE } from '../visited_style';
import { makeDatapointId } from '../../state';
import { type MessageValues } from '../../l10n/l10n';
import { Kept, type SketchPaths } from '../sketch/sketch_paths';
import { sketchStyle, type SymbolSketch } from '../sketch/sketch_style';
import { Shape } from '../shape/shape';
import { RectShape } from '../shape/rect';
import { Label } from '../label';
import { Popup, ShapeTypes } from '../popup';
import { type PastryPlotView, type RadialDatapointParams } from '../layers';
import { SeriesView } from './series';
import { DataView } from './data';
import { ref } from 'lit/directives/ref.js';
// The one check of popup.activation (see popup_activation.ts)
import { thresholdInPopup } from '../../chart_types/threshold_sentences';
import { popupsOn, coveredBySelection } from '../popup_activation';
// Who a popup belongs to (popup_store.ts)
import { type PopupOwner } from '../../state/popup_store';
// What a popup shows, so it can be made persistent
import { type PopupSource } from '../../state/persistent_popups';
// Which side of its point a popup opens toward (Popup's arrowPosition)
import { CardinalDirection } from '../../config/config_types';

export const SELECTION_MARKER_SIZE = 40;

/**
 * Mapping of datapoint properties to values.
 */
export type AnimState = Record<string, any>;

export interface DatapointPopupOptions {
  text?: string;
  xInput?: number;
  yInput?: number;
  /**
   * Whose popup this is: which group of the popup store it goes in. Hover,
   * if left out. (Replaces two flags, `focus` and `select`, which could both
   * be set at once.)
   */
  owner?: PopupOwner;
  /**
   * The popup's id, if not this datapoint's. Persistent popups need their
   * own: a datapoint can have several, each with different text.
   */
  id?: string;
  /**
   * A line added after the popup's text: an annotation's text, so an
   * annotation popup shows the value and then the annotation
   */
  note?: string;
  /**
   * Where the popup's arrow points: 'south' (the popup above its point, the
   * default), 'north' (below), 'east' (to the left), or 'west' (to the
   * right). Left out, Popup chooses, as before.
   */
  arrowPosition?: CardinalDirection;
  /**
   * The popup's text is an annotation's (a selected annotation's popup),
   * so it gets the dashed outline. A popup with a `note` gets it anyway,
   * since a note is an annotation's text.
   */
  hasAnnotation?: boolean;
}

/**
 * Abstract base class for views representing datapoint values
 * (e.g., bar chart bars, pie slices, etc.).
 * @public
 */
export class DatapointView extends DataView {

  declare protected _parent: SeriesView;

  protected _shapes: Shape[] = [];
  protected _symbol: DataSymbol | null = null;
  // VISITED HALO: a hollow, larger copy of the symbol, drawn around it while
  // the point is visited and highlight.visitedStyle is 'halo' (see
  // _contentUpdateHalo()). Not a child view: drawn by content() inside the
  // point's group, so the children (and the id a lone child gets in
  // completeLayout()) stay as they were.
  protected _halo: DataSymbol | null = null;
  protected _symbolPaths = new Kept<SketchPaths>();
  protected _labels: Label[] = [];
  protected _baseSymbolScale: number = 1;
  protected _animStartState: AnimState = {};
  protected _animEndState: AnimState = {};
  alwaysClip: boolean = false;

  constructor(seriesView: SeriesView) {
    super(seriesView.chart, seriesView.series.key);
  }

  protected _addedToParent() {
    super._addedToParent();
  }

  protected _removedFromParent() {
    super._removedFromParent();
    this._parent.chart.unregisterDatapoint(this);
  }

  get parent() {
    return this._parent;
  }

  set parent(parent: SeriesView) {
    super.parent = parent;
  }

  get cousins() {
    return super.cousins as this[];
  }

  get withCousins() {
    return super.withCousins as this[];
  }

  get nextSeriesLanding() {
    return this._parent.next;
  }

  get prevSeriesLanding() {
    return this._parent.prev;
  }

  get datapoint(): Datapoint {
    return this.series.datapoints[this.index];
  }

  /**
   * Identifier of the form: `${seriesKey}@${index}`
   * NB: *NOT* the same as the `id` property (the DOM ID)
   */
  get datapointId(): string {
    return makeDatapointId(this.seriesKey, this.index);
  }

  get selectedMarker(): Shape {
    const w = SELECTION_MARKER_SIZE;
    return new RectShape(this.paraview, {
      width: w / 2,
      height: w / 2,
      x: this._x - w / 4,
      y: this._y - w / 4,
      fill: 'none',
      stroke: 'black',
      strokeWidth: 2,
      isClip: this.shouldClip
    });
  }

  get shapes() {
    return [...this._shapes];
  }

  get symbol() {
    return this._symbol;
  }

  get labels() {
    return [...this._labels];
  }

  set baseSymbolScale(scale: number) {
    this._baseSymbolScale = scale;
  }

  get baseSymbolScale() {
    return this._baseSymbolScale;
  }

  get classInfo(): ClassInfo {
    const index = this.index;
    const numColors = this.paraview.paraState.colors.numSeriesColors;
    return {
      datapoint: true,
      [`series-${this.colorIndex % numColors}`]: true,
      visited: this.paraview.paraState.isVisited(this.seriesKey, index),
      // Marked with the halo instead of the visit color: ParaView's styles
      // leave the color change off for these (the class keeps 'visited', which
      // chart.isShowVisitedDatapointsOnly relies on)
      'visited-halo': this.paraview.paraState.isVisited(this.seriesKey, index) && this._usesVisitedHalo,
      selected: this.paraview.paraState.isSelected(this.seriesKey, index),
      highlighted: this.paraview.paraState.isDatapointHighlighted(this.seriesKey, index),
      lowlighted: this.paraview.paraState.isDatapointLowlighted(this.seriesKey, index),
      hidden: this.paraview.paraState.isDatapointHidden(this.seriesKey, index)
    };
  }

  get colorIndex(): number {
    return this._isStyleEnabled ? this.index : this._parent.colorIndex;
  }

  /**
   * May be overridden to apply shape-specific style info
   * (e.g., if only a particular shape should be highlighted on visitation)
   * @param shapeIndex - Index of the shape in `_shapes`.
   * @returns Style info
   */
  protected _shapeStyleInfo(_shapeIndex: number): StyleInfo {
    return this.styleInfo;
  }

  get ref() {
    return ref(this.chart.paraview.ref<SVGElement>(this._id));
  }

  get el() {
    return this.chart.paraview.ref<SVGElement>(this._id).value!;
  }

  get x() {
    return super.x;
  }

  set x(x: number) {
    this._shapes.forEach(shape => {
      shape.x += x - this._x;
    });
    if (this._symbol) {
      this._symbol.x += x - this._x;
    }
    this._labels.forEach(label => {
      label.x += x - this._x;
    });
    super.x = x;
  }

  get y() {
    return super.y;
  }

  set y(y: number) {
    this._shapes.forEach(shape => {
      shape.y += y - this._y;
    });
    if (this._symbol) {
      this._symbol.y += y - this._y;
    }
    this._labels.forEach(label => {
      label.y += y - this._y;
    });
    super.y = y;
  }

  get shouldClip() {
    if (this.paraview.paraState.thresholds.length > 0) {
      return true;
    }
    if (this.alwaysClip) {
      return true;
    }
    const obb = this.outerBbox;
    if (this.paraview.paraState.config.animation.isAnimationEnabled
      && this.paraview.paraState.config.animation.animationType === 'xAxis'
    ) {
      return true;
    }
    return (obb.right < this.chart.x || obb.bottom < this.chart.y
      || obb.left > this.chart.right || obb.top > this.chart.bottom);
  }

  protected _createId(..._args: any[]): string {
    let jimIndex = 1;
    for (let i = this._parent.modelIndex - 1; i >= 0; i--) {
      jimIndex += this.chart.model.series[i].datapoints.length;
    }
    jimIndex += this.index;
    const datasetIndex = this.datasetIndex;
    let sel = `datapoint${jimIndex}`;
    if (this.paraview.paraState.comboModel) {
      sel = `dataset${datasetIndex}_` + sel;
    }
    const id = (this.paraview.paraState.jimerator!.manifest.jim as any).bindings[sel].dom as string;
    // don't include the '#' from JIM
    return id.slice(1);
  }

  get datasetIndex(): number {
    return 0;
  }

  get id(): string {
    return super.id;
  }

  set id(id: string) {
    super.id = id;
    this._parent.chart.registerDatapoint(this);
  }

  /** Compute and set `x` and `y` */
  computeLocation() { }

  /** Do any other layout (which may depend on the location being set) */
  completeLayout() {
    this._createShapes();
    this._createSymbol();
    this._createLabels();
    if (this._children.length === 1) {
      // We won't be using a group
      const kid = this._children[0] as (Shape | DataSymbol);
      //this._shape!.ref = this.ref;
      kid.id = this._id;
      kid.role = 'datapoint';
    } else {
      this._children.forEach((kid, i) => {
        const sfx = kid instanceof Shape
          ? `${i}`
          : 'sym';
        kid.id = `${this._id}-${sfx}`;
      });
    }
    this.layoutSymbol();
  }

  /**
   *
   * @param t - Value between 0 and 1
   */
  beginAnimStep(bezT: number, linearT: number) {
  }

  /**
   *
   * @param t - Value between 0 and 1
   */
  endAnimStep(bezT: number, linearT: number) {
    this.completeLayout();
  }

  popInAnimation() { }

  /**
   * Subclasses should override this;
   * If there will be shapes, add them to `this._shapes` first,
   * THEN call `super._createShapes()`.
   * Otherwise, override with an empty method.
   */
  protected _createShapes() {
    this._shapes.forEach(shape => {
      this.append(shape);
    })
  }

  /** Which of the palette's colors this point is in, visited or not */
  protected get _paletteIndex(): number {
    return this.colorIndex % this.paraview.paraState.colors.numSeriesColors;
  }

  protected get _status(): PointStatus {
    return pointStatus(this.datapoint);
  }

  /** How many projections in a row come right before this one: later ones are sketchier (projected_style.ts) */
  protected get _projectionStep(): number {
    return projectionStep(this.series.datapoints, this.index);
  }

  /** Whether this point's value is estimated or projected (point_status.ts) */
  protected get _isUncertain(): boolean {
    return this._status !== 'observed';
  }

  /** How to sketch this point's symbol: if the chart is sketched, or the point is projected, where shapes can be */
  protected get _symbolSketch(): SymbolSketch | undefined {
    const config = this.paraview.paraState.config;
    const canSketch = !config.ui.isLowVisionModeEnabled && !config.chart.isTactileEnabled;
    const style = this._status === 'projected' && canSketch ? config.sketching : sketchStyle(config);
    return style ? { style, key: `${this._id}/symbol`, color: this._paletteIndex, kept: this._symbolPaths } : undefined;
  }

  protected _createSymbol() {
    const series = this.seriesProps;
    const chart = this.paraview.paraState.config.chart;
    // The series' symbol, with chart.symbolFill's fill if it sets one
    // (symbol_style.ts), at chart.symbolRadius's size (a radius in pixels,
    // as DataSymbol's baseSize, a multiple of its standard area)
    const ownType = symbolTypeWithFill(series.symbol, chart.symbolFill);
    // An uncertain point's is hollow
    const symbolType = this._isUncertain && ownType.endsWith('.solid') ? symbolTypeWithFill(ownType, 'outline') : ownType;
    // If datapoints are laid out again after the initial layout,
    // we need to replace the original shape and symbol
    this._symbol?.remove();
    // A halo copied from the old symbol is made again from the new one
    this._halo = null;
    this._symbol = DataSymbol.fromType(this.paraview, symbolType,
      { blackBorder: this.paraview.paraState.config.ui.isLowVisionModeEnabled, borderStrokeWidth: 3,
        datapoint: this.datapoint, baseSize: symbolScaleForRadius(chart.symbolRadius),
        sketch: this._symbolSketch });
    this.append(this._symbol);
  }

  protected _createLabels() {
    this.labels.forEach(label => {
      this.append(label);
    })
  }

  layoutSymbol() {
    if (this._symbol) {
      this._symbol.x = this._x;
      this._symbol.y = this._y;
    }
    // The halo stays centered on the point
    if (this._halo) {
      this._halo.x = this._x;
      this._halo.y = this._y;
    }
  }

  // Whether this chart marks visited points with the halo (visited_style.ts)
  protected get _usesVisitedHalo(): boolean {
    return usesVisitedHalo(this.paraview.paraState.config.highlight.visitedStyle, this.paraview.paraState.type);
  }

  protected get symbolScale() {
    // Larger while visited, unless the halo marks it instead
    if (this.paraview.paraState.isVisited(this.seriesKey, this.index) && !this._usesVisitedHalo) {
      return this.paraview.paraState.config.chart.symbolHighlightScale * this._baseSymbolScale;
    } else if (this.paraview.paraState.isDatapointHighlighted(this.seriesKey, this.index)) {
      return 1; //this.paraview.paraState.settings.chart.symbolHighlightScale;
    } else {
      return this._baseSymbolScale;
    }
  }

  protected get _symbolColorIndex() {
    //return this.chart.chartInfo.isHighlighted(this.seriesKey, this.index) ? -2 as number :
    // The visit color (-1) while visited, unless the halo marks it instead
    return this.paraview.paraState.isVisited(this.seriesKey, this.index) && !this._usesVisitedHalo ? -1 as number :
      this.colorIndex; //undefined; // set the color so the highlights layer can clone it
  }

  get symbolColorIndex() {
    return this._symbolColorIndex;
  }

  protected _contentUpdateShapes() {
    this._shapes.forEach((shape, i) => {
      shape.styleInfo = this._shapeStyleInfo(i);
      //shape.classInfo = this.classInfo;
    });
  }

  protected _contentUpdateSymbol() {
    if (this._symbol) {
      const symbolScale = this.symbolScale;
      const symbolColorIndex = this._symbolColorIndex;
      if (this._symbol.scale !== symbolScale) {
        this._symbol.scale = symbolScale;
      }
      if (this._symbol.colorIndex !== symbolColorIndex) {
        this._symbol.colorIndex = symbolColorIndex;
      }
      if (this._symbol.hidden !== !this.paraview.paraState.config.chart.isDrawSymbols) {
        this._symbol.hidden = !this.paraview.paraState.config.chart.isDrawSymbols;
      }
    }
  }

  // Make, update or drop the halo: shown while this point is visited, with
  // the halo style, on a chart type that draws it, and not during a whole
  // series' visit (showsVisitedHalo()). A hollow copy of the symbol,
  // HALO_SCALE times its size, in the series color, at
  // highlight.haloOpacity.
  protected _contentUpdateHalo() {
    const state = this.paraview.paraState;
    const shown = !!this._symbol
      && !this._symbol.hidden
      && state.isVisited(this.seriesKey, this.index)
      && showsVisitedHalo(state.config.highlight.visitedStyle, state.type, state.visitType);
    if (!shown) {
      this._halo = null;
      return;
    }
    this._halo ??= this._symbol!.clone();
    this._halo.x = this._x;
    this._halo.y = this._y;
    this._halo.fill = 'empty';
    this._halo.colorIndex = this.colorIndex;
    this._halo.scale = HALO_SCALE * this._baseSymbolScale;
    this._halo.opacity = state.config.highlight.haloOpacity;
  }

  protected _contentUpdateLabels() {
  }

  content(): TemplateResult {
    // on g: aria-labelledby="${this.params.labelId}"
    // originally came from: xAxis.tickLabelIds[j]
    this._contentUpdateShapes();
    this._contentUpdateSymbol();
    // After the symbol, which the halo copies
    this._contentUpdateHalo();
    this._contentUpdateLabels();
    const classInfo = this.classInfo;
    if (this._children.length === 1) {
      // classInfo may change, so needs to get reassigned here
      const kid = this._children[0] as (Shape | DataSymbol);
      if (kid instanceof DataSymbol) {
        // Merge: preserve symbol-managed classes (symbol, fill-type, lighten) while
        // adding datapoint state classes (series-N, visited, selected, etc.)
        kid.classInfo = { ...kid.classInfo, ...classInfo };
      } else {
        kid.classInfo = classInfo;
      }
    }
    return svg`
        <g
          ${this.ref}
          id=${this._id}
          class=${classMap(classInfo)}
          role="datapoint"
        >
          ${super.content()}
          <!-- The visited halo, around the symbol (_contentUpdateHalo()) -->
          ${this._halo ? this._halo.render() : ''}
        </g>`;

  }

  public equals(other: DatapointView): boolean {
    return this.datapoint.seriesKey === other.datapoint.seriesKey && this.datapoint.datapointIndex === other.datapoint.datapointIndex;
  }


  addDatapointPopup(options: DatapointPopupOptions = {}) {
    // `owner = 'hover'` gives `owner` a default when options leaves it out
    const { text, xInput, yInput, owner = 'hover', id = this.id, note } = options;
    // What this popup shows, for persistent popups: this datapoint, and
    // its text only if the caller gave one (left out, it's the value
    // summary below, worked out again whenever it's built)
    const source: PopupSource = {
      target: { kind: 'datapoint', datapointId: makeDatapointId(this.seriesKey, this.index) },
      text,
      note,
    };
    // A persistent popup already showing the same thing here: leave this
    // one out, so the same content isn't drawn twice in one place. A
    // popup with different content still shows.
    if (owner !== 'persistent' && this.paraview.paraState.isShownPersistent(source)) {
      return;
    }
    // Likewise a hover or keyboard popup on a selected point whose
    // selection popup shows (only possible under 'all')
    if (coveredBySelection(this.paraview.paraState.config, owner,
      this.paraview.paraState.isSelected(this.seriesKey, this.index))) {
      return;
    }
    // The popup used to start with the point's position in its series
    // ("3/12: "). Left out (Doug, 2026-12-19): it adds too much
    // information. A popup should say what the point is; where it falls
    // in the list is rarely what the reader is after, and keyboard
    // navigation never announced it either. Kept here, commented out, in
    // case it's wanted back as an option:
    // let datapointText = `${this.index + 1}/${this.series.datapoints.length}: ${this.chart.chartInfo.summarizer.getDatapointSummary(this.datapoint, 'statusBar')}`;
    let datapointText = this.chart.chartInfo.datapointText(this.datapoint);
    if (this.paraview.paraState.model!.multi) {
      // A colon after the series name, now that the position no longer
      // separates the two ("Toyota: 2005, 41,000"), as the chord popup
      // writes each series
      datapointText = `${this.series.label}: ${datapointText}`;
    }
    if (this.paraview.paraState.thresholds.length > 0) {
      // Where the point is among the chart's thresholds: a sentence from the
      // language files.
      const name = (t: { text?: string; align: number }) => thresholdInPopup(t, this.paraview.paraState.globalState.l10n);
      const addMessage = (message: string, values: MessageValues) => {
        datapointText += ` ${this.paraview.paraState.globalState.l10n.message(`messages.threshold.${message}`, values)}`;
      };
      const horizTs = this.paraview.paraState.thresholds.filter(t => t.orientation == 'horiz');
      const vertTs = this.paraview.paraState.thresholds.filter(t => t.orientation == 'vert');
      // Not in a stacked chart, say, where the value isn't what's next to the line
      if (horizTs.length > 0 && this.chart.chartInfo.areValuesOnAxis) {
        const yVal = this.datapoint.facetValueAsNumber('y')!;
        const aboveT = horizTs.filter(t => t.align > yVal);
        const belowT = horizTs.filter(t => t.align < yVal);
        const onT = horizTs.filter(t => t.align == yVal);
        if (onT.length > 0) {
          addMessage('on', { threshold: name(onT[0]) });
        }
        else if (aboveT.length > 0 && belowT.length > 0) {
          const highestBelowT = belowT.sort((a, b) => b.align - a.align)[0]!;
          const lowestAboveT = aboveT.sort((a, b) => a.align - b.align)[0]!;
          addMessage('between', { lower: name(highestBelowT), upper: name(lowestAboveT) });
        }
        else if (aboveT.length > 0) {
          const lowestAboveT = aboveT.sort((a, b) => a.align - b.align)[0]!;
          addMessage('below', { threshold: name(lowestAboveT) });
        }
        else if (belowT.length > 0) {
          const highestBelowT = belowT.sort((a, b) => b.align - a.align)[0]!;
          addMessage('above', { threshold: name(highestBelowT) });
        }
      }
      if (vertTs.length > 0) {
        const xVal = this.x;
        const aboveT = vertTs.filter(t => t.clipWidth > xVal);
        const belowT = vertTs.filter(t => t.clipWidth < xVal);
        const onT = vertTs.filter(t => t.clipWidth == xVal);
        if (onT.length > 0) {
          addMessage('on', { threshold: name(onT[0]) });
        }
        else if (aboveT.length > 0 && belowT.length > 0) {
          const highestBelowT = belowT.sort((a, b) => b.align - a.align)[0]!;
          const lowestAboveT = aboveT.sort((a, b) => a.align - b.align)[0]!;
          addMessage('between_sides', { left: name(highestBelowT), right: name(lowestAboveT) });
        }
        else if (aboveT.length > 0) {
          const lowestAboveT = aboveT.sort((a, b) => a.align - b.align)[0]!;
          addMessage('left', { threshold: name(lowestAboveT) });
        }
        else if (belowT.length > 0) {
          const highestBelowT = belowT.sort((a, b) => b.align - a.align)[0]!;
          addMessage('right', { threshold: name(highestBelowT) });
        }
      }
    }

    let x = this.x;
    let y = this.y;
    let color = this.colorIndex;
    let fill = undefined;
    // The popup shape setting (default 'boxWithArrow'); this was always a
    // box with an arrow, so popup.shape did nothing for a point's popup
    let shape = this.paraview.paraState.config.popup.shape;
    let pointerControlled = false;
    if (['bar', 'column', 'waterfall', 'histogram', 'heatmap'].includes(this.paraview.paraState.type)) {
      x = this.x + this.width / 2
      if (this.paraview.paraState.type === 'bar') {
        y = this.y + this.height / 2;
      }
      // Popups on hover? (one shared check: popup_activation.ts)
      if (popupsOn(this.paraview.paraState.config, 'onHover')) {
        pointerControlled = true;
      }
    }
    if (['waterfall'].includes(this.paraview.paraState.type)) {
      const palIdx = this.paraview.paraState.colors.indexOfPalette('semantic');
      const pal = this.paraview.paraState.colors.palettes[palIdx];
      if (this.index && !this.isLast) {
        fill = this.datapoint.facetValueAsNumber('y')! >= 0
          ? pal.colors[0].value
          : pal.colors[1].value;
        y = this.datapoint.facetValueAsNumber('y')! >= 0
          ? y
          : y + this.height;
      } else {
        fill = pal.colors[2].value;
      }
      color = 0;
    }
    if (['pie', 'donut'].includes(this.paraview.paraState.type)) {
      const chart = this.chart as PastryPlotView;
      //@ts-ignore
      const params = this._params as RadialDatapointParams;
      const angle = 2 * Math.PI - ((params.accum * 2 * Math.PI) + (params.percentage * Math.PI) - (chart.config.orientationAngleOffset * 2 * Math.PI / 360))
      x = this.x + chart.radius * (1 - chart.config.annularThickness / 2) * Math.cos(angle)
      y = this.y - chart.radius * (1 - chart.config.annularThickness / 2) * Math.sin(angle)
      // Popups on hover? (one shared check: popup_activation.ts)
      if (popupsOn(this.paraview.paraState.config, 'onHover')) {
        pointerControlled = true;
      }
    }
    const popup = new Popup(this.paraview,
      {
        // The note (an annotation's text) on a line of its own after it
        text: (text ?? datapointText) + (note ? `\n${note}` : ''),
        x: xInput ?? x,
        y: yInput ?? y,
        // This datapoint's id, unless the caller gave one (options.id)
        id,
        colorIndex: color,
        points: [this],
        angle: 0,
        arrowPosition: options.arrowPosition,
        // Dashed outline: it is, or shows, an annotation. (`!!note` turns
        // the note into a boolean: true for any non-empty text.)
        hasAnnotation: options.hasAnnotation || !!note,
        pointerControlled
      },
      {
        shape: shape as ShapeTypes,
        fill: fill
      });
    // So it can be made persistent (ParaState.persist())
    popup.source = source;
    // Into its owner's group. A popup already there with this datapoint's
    // id is replaced, so a popup added again can't stack a copy.
    this.paraview.paraState.popupStore.add(owner, popup);
    // _popup is the hover popup that movePopupAction() moves with the
    // pointer; a persistent popup stays put, so it isn't recorded there
    if (owner !== 'persistent') {
      this._popup = popup;
    }
  }

  shouldAddHoverPopup(): boolean {
    // On these plane charts, hovering a datapoint shows its own popup only
    // when no crosshair is locked to datapoints. With crosshair.isShown and
    // a datapoint target, PlanePlotView.pointerMove() draws the crosshair
    // and, when popups are on, the datapoint's popup. A crosshair that
    // follows the pointer leaves the popups to hover, as with no crosshair.
    if (['bar', 'column', 'scatter', 'waterfall', 'histogram', 'heatmap', 'bubble'].includes(this.paraview.paraState.type)) {
      return (this.paraview.paraState.config.chart.isShowPopups
        // Popups on hover? (one shared check: popup_activation.ts)
        && popupsOn(this.paraview.paraState.config, 'onHover')
        && !(this.paraview.paraState.config.ui.isTourGuideEnabled || this.paraview.paraState.config.ui.isTourGuidePaused)
        && (!this.paraview.paraState.config.crosshair.isShown
          || this.paraview.paraState.config.crosshair.target === 'pointer'));
    }
    else if (['pie', 'donut'].includes(this.paraview.paraState.type)) {
      return (this.paraview.paraState.config.chart.isShowPopups
        // Popups on hover? (one shared check: popup_activation.ts)
        && popupsOn(this.paraview.paraState.config, 'onHover'));
    }
    else {
      return false;
    }
  }

  movePopupAction() {
    if (this._popup) {
      this._popup.remove()
      this.chart.removeDatapointPopup(this)
      if (['column', 'waterfall', 'pie', 'donut', 'histogram', 'heatmap'].includes(this.paraview.paraState.type)) {
        this.addDatapointPopup({ xInput: this.paraview.paraState.pointerCoords.x, yInput: this.paraview.paraState.pointerCoords.y })
        this._popup.horizShift = this.paraview.paraState.pointerCoords.x - (this._popup.grid.x + this._popup.grid.width / 2)
      }
      else if (this.paraview.paraState.type == 'bar') {
        this.addDatapointPopup({
          xInput: this.paraview.paraState.pointerCoords.x,
          yInput: this.paraview.paraState.pointerCoords.y
        })
      }
    }
  }

  stopAnimation() { }

}
