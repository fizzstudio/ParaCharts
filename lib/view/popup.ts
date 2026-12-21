import { html, css, svg, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { Logger, getLogger } from '@fizz/logger';
// paddingCrossStyles: the paddings' layout around the popup box, shared with
// Spacing Options (lib/ui/padding_cross.ts)
import { Dialog, dialogLayoutStyles, paddingCrossStyles, resetButton } from '../ui';
import '../ui';
import { resetViews } from '../control_panel/dialogs/dialog_reset';
import { Vec2 } from "../common/vector";
import { type ViewContext } from './view_context';
import { View } from "./base_view";
import { Label, LabelOptions } from "./label";
import { type PathOptions, PathShape, ShapeOptions } from "./shape";
import { ParaComponent } from "../components/paracomponent";
import { fixed } from "../common";
import { GridLayout } from "./layout";
import { DataSymbol } from "./symbol";
import { type LegendItem } from "./legend";
import { type DatapointView } from "./data/datapoint";
import { type WaterfallBarView } from "./layers";
import { type PopupSource } from "../state/persistent_popups";
import { type ParaState } from "../state";
import { type PopupSide } from "./popup_sides";
import { CardinalDirection } from '../config/config_types';
import { type ClassInfo, classMap } from 'lit/directives/class-map.js';

export interface PopupLabelOptions extends LabelOptions {
    colorIndex?: number;
    margin?: number;
    type?: string;
    items?: LegendItem[];
    points?: DatapointView[];
    inbounds?: boolean;
    arrowPosition?: CardinalDirection
    fill?: string;
    pointerControlled?: boolean
    /**
     * The popup is, or shows, an annotation: drawn with a dashed outline
     * (the has-annotation class; see hasAnnotation below)
     */
    hasAnnotation?: boolean
}

// "text": the text alone, on a faint backing (see Popup.isTextShape)
export type ShapeTypes = "box" | "boxWithArrow" | "text";


export interface PopupShapeOptions extends ShapeOptions {
    shape?: ShapeTypes
}

export interface PopupPathOptions extends PathOptions {
    shape: ShapeTypes;
    arrowPosition?: CardinalDirection;
}

//NB: this refers to how far the arrow sticks out of the box
//even when it's on the side and width might be a more accurate word
const BOX_ARROW_HEIGHT = 10
//Similarly, this always refers to the distance between the point of the arrow and where it
//meets the box along whatever primary axis is being used
const BOX_ARROW_WIDTH = 15
const DEFAULT_CHORD_POPUP_LINE_WIDTH = 6

export class Popup extends View {
    protected _label: Label;
    protected _box!: PathShape;
    protected _grid: GridLayout;
    protected leftPadding = this.paraview.paraState.config.popup.leftPadding;
    protected rightPadding = this.paraview.paraState.config.popup.rightPadding;
    protected downPadding = this.paraview.paraState.config.popup.downPadding;
    protected upPadding = this.paraview.paraState.config.popup.upPadding;
    protected _horizShift = 0;
    protected _vertShift = 0;
    protected arrowPosition: CardinalDirection = 'south';
    protected _wrapWidth: number = this.paraview.paraState.config.popup.maxWidth;
    protected pointerControlled = false;
    // Filled with the chart's background color, by CSS (applyDefaults())
    protected _isBackgroundFill = false;
    /**
     * What this popup shows (its datapoint or sequence, and its text if not
     * the usual one), set by the code that builds it, so it can be made
     * persistent (ParaState.persist()) and built again later. Left
     * undefined on popups that can't be (tick labels, tooltips, chords).
     */
    // A public field, not a constructor option: the constructor's options
    // are also handed to the popup's Label, which has no use for it
    source?: PopupSource;
    /**
     * Whether the popup is, or shows, an annotation: an annotation's own
     * popup, or a datapoint's popup with an annotation's text after its
     * value. Adds the has-annotation class, which gives the box a dashed
     * outline (paraview.ts styles).
     */
    hasAnnotation = false;
    // Where the popup points to (its datapoint, usually), as given to the
    // constructor, before applyDefaults() takes the margin off y (or x):
    // what placeAt() and positionSidePopup() place it around. (develop
    // had _arrowTargetX for the same x; this replaces it.)
    protected _anchorX: number;
    protected _anchorY: number;
    // Where it was built, saved so a popup moved to another side
    // (placeAt()) can go back (resetPlacement()); null until it's moved.
    // `Popup['arrowPosition']` is an indexed access type: "the type of
    // Popup's arrowPosition", so this follows it if it changes (it went
    // from "up" | "bottom" | "left" | "right" to CardinalDirection in the
    // develop merge without this line changing). vertShift is your
    // _vertShift, saved and restored with the rest.
    protected _built: {
        x: number; y: number; arrow: Popup['arrowPosition']; horizShift: number; vertShift: number;
    } | null = null;

    get grid() {
        return this._grid;
    }

    /**
     * Whether this popup has the 'text' shape (popup.shape): the text alone,
     * with no outline, shadow or arrow (CSS: .popup-box-text), on a backing
     * of its fill (popup.backgroundColor); smaller and closer if
     * popup.fontSize, popup.margin and the paddings say so
     */
    get isTextShape() {
        return this.popupShapeOptions.shape === "text";
    }

    get label() {
        return this._label;
    }

    get box() {
        return this._box;
    }

    set box(box: PathShape) {
        this._box = box;
    }

    get margin() {
        return this.popupLabelOptions.margin ?? this.paraview.paraState.config.popup.margin;
    }

    get wrapWidth() {
        return this._wrapWidth;
    }

    set wrapWidth(num: number) {
        this._wrapWidth = num;
    }

    get text() {
        return this.popupLabelOptions.text;
    }

    get horizShift() {
        return this._horizShift;
    }

    set horizShift(n: number) {
        this._horizShift = n;
    }

    get vertShift() {
        return this._vertShift;
    }

    set vertShift(n: number) {
        this._vertShift = n;
    }

    // content() below draws the classes on the popup's <g>. (A Popup is a
    // View, not a Container, so nothing drew them before: the 'popup'
    // class its builders set never reached the page. No CSS uses it.)
    // The class goes in through this getter, not by setting classInfo once:
    // the code that builds a popup sets `popup.classInfo = { popup: true }`
    // afterward, which would replace it. classMap() leaves out a class
    // whose value is false.
    get classInfo(): ClassInfo {
        return { ...super.classInfo, 'has-annotation': this.hasAnnotation };
    }

    // A getter overriding the base class's needs its setter too, or
    // TypeScript treats classInfo as read-only here; this one just passes
    // the value on. (`super.classInfo` inside a getter or setter calls the
    // base class's accessor, View's, which keeps the real _classInfo.)
    set classInfo(classInfo: ClassInfo) {
        super.classInfo = classInfo;
    }

    get _popupShapeOptions() {
        return this.popupShapeOptions;
    }

    constructor(paraview: ViewContext, private popupLabelOptions: PopupLabelOptions, private popupShapeOptions: PopupShapeOptions) {
        super(paraview);
        // Before applyDefaults(), which takes the margin off y (or, for a
        // popup to the left of its point, off x)
        this._anchorX = popupLabelOptions.x ?? 0;
        this._anchorY = popupLabelOptions.y ?? 0;
        this.applyDefaults();
        // popup-text from the start, not only after (below), so the label
        // is measured at the popup's font size (popup.fontSize)
        this.popupLabelOptions.classList = [...(this.popupLabelOptions.classList ?? []), 'popup-text'];
        this.hasAnnotation = popupLabelOptions.hasAnnotation ?? false;
        this._label = new Label(this.paraview, this.popupLabelOptions)
        // On the series color ('dark'), the text contrasts with it; the other
        // fills, and the 'text' shape's backing, keep the chart's own label
        // color
        if (this.paraview.paraState.config.popup.backgroundColor === "dark" && !this.isTextShape) {
            this._label.styleInfo = {
                stroke: 'none',
                fill: this.popupLabelOptions.fill ? this.popupLabelOptions.fill
                    : this.popupLabelOptions.type == "chord" ? "black"
                        : this.paraview.paraState.colors.contrastValueAt(this.popupLabelOptions.colorIndex!)
            };
        }
        if (this.paraview.paraState.config.ui.isLowVisionModeEnabled) {
            this._label.styleInfo = {
                stroke: 'none',
                fill: "black"
            };
        }

        this._grid = this.generateGrid();
        if (this.popupLabelOptions.type == 'vertTick' || this.popupLabelOptions.type == 'vertAxis') {
            this.arrowPosition = "west";
        }
        if (this.popupLabelOptions.inbounds) {
            this.shiftGrid();
        }

        this.append(this._grid);
        this.generateBox(popupShapeOptions);

        const chartWidth = parseFloat(this.paraview.documentView!.chartLayers.width.toFixed(5));
        const chartHeight = parseFloat(this.paraview.documentView!.chartLayers.height.toFixed(5));
        if (this.popupLabelOptions.type === "sequence") {
            const points = this.popupLabelOptions.points!
            if (points.map(p => p.shapes.map(c => c.intersects(this.box))).flat().some(Boolean)) {
                if (this.paraview.paraState.type == 'bar') {
                    if (points[0].y > this.grid.height) {
                        this.arrowPosition = "south";
                        this.grid.y = points[0].y - this.grid.height - this.upPadding - BOX_ARROW_HEIGHT
                    }
                    else if (chartHeight - points[points.length - 1].y > this.grid.height) {
                        this.arrowPosition = "north";
                        this.grid.y = points[points.length - 1].y + this.grid.height + this.leftPadding + BOX_ARROW_HEIGHT
                    }
                }
                else {
                    if (chartWidth - points[points.length - 1].x > this.grid.width) {
                        this.arrowPosition = "west";
                        this.grid.x = points[points.length - 1].x + this.leftPadding + BOX_ARROW_HEIGHT
                    }
                    else if (points[0].x > this.grid.width) {
                        this.arrowPosition = "east";
                        this.grid.x = points[0].x - this.grid.width - this.leftPadding - BOX_ARROW_HEIGHT
                    }
                }
                this._children.pop();
                this.generateBox(popupShapeOptions)
            }
        }
        if (this.paraview.paraState.type == "waterfall") {
            if (this.popupLabelOptions.points!) {
                const dpView = this.popupLabelOptions.points![0] as WaterfallBarView;
                if (dpView.datapoint.facetValueAsNumber('y')! >= 0 && this.box.intersects(dpView.label!)) {
                    this.grid.y -= 10;
                    this.box.y -= 10;
                }
                else if (dpView.datapoint.facetValueAsNumber('y')! <= 0 && this.box.intersects(dpView.label!)) {
                    this.grid.y += dpView.height + 10;
                    this.box.y += dpView.height + 10;
                }
            }

        }
        this.label.addClass('popup-text');
        //The box generation relies on the grid having set dimensions, which happens during append()
        //but we also need the box to render behind the grid
        this._children[0] = this.box;
        this._children[1] = this.grid;
    }

    // PLACEMENT AROUND A POINT. Several popups on one datapoint are spread
    // around it (above, right, left, below) by PopupLayer; popup_sides.ts
    // decides which side each gets. These move one popup to a side and back.
    //
    // How this fits with your side popups (arrowPosition 'east' or 'west',
    // from develop): your code decides where a popup is *built*: above,
    // below, or beside its point, flipped or pushed to stay inside the
    // plot. That's the popup's own side (the `side` getter reads it from
    // the arrow). Only when a point has two or more popups does PopupLayer
    // step in: the most immediate one keeps the side it was built on, and
    // the others move to free sides with placeAt(). So a lone popup, or
    // the first of several, is placed exactly as your code places it.
    //
    // The two vocabularies: popup_sides.ts names where the popup is
    // (above, below, left, right); arrowPosition names where its arrow is,
    // which is the opposite side, facing the point. Above is 'south',
    // below 'north', right 'west', and left 'east'.

    /** The side of its point this popup is on now, from its arrow. */
    get side(): PopupSide {
        // The arrow is on the side facing the point, so the popup is on the
        // opposite side: an arrow on its south side means it's above
        switch (this.arrowPosition) {
            case 'north': return 'below';
            case 'west': return 'right';
            case 'east': return 'left';
            default: return 'above';
        }
    }

    /**
     * Where the grid (the text) would go on `side`. Above and below, as a
     * popup built above or below its point; left and right, as develop's
     * side popups (positionSidePopup(), which uses this): the arrow tip a
     * margin away from the point, the popup centered on it vertically.
     *
     * (Before the merge, left and right used a smaller gap, matching the
     * gap a popup above leaves. Now they use your spacing, so a popup
     * moved beside its point by placeAt() looks the same as one your code
     * builds there, and positionSidePopup() and placeAt() share one
     * formula instead of two that could drift apart.)
     */
    protected _gridPositionAt(side: PopupSide): { x: number; y: number } {
        const width = this.grid.width;
        const height = this.grid.height;
        switch (side) {
            case 'above':
                return { x: this._anchorX - width / 2, y: this._anchorY - this.margin - height };
            case 'below':
                return { x: this._anchorX - width / 2, y: this._anchorY + this.margin };
            case 'right':
                return { x: this._anchorX + this.margin + BOX_ARROW_HEIGHT + this.leftPadding, y: this._anchorY - height / 2 };
            case 'left':
                return { x: this._anchorX - this.margin - BOX_ARROW_HEIGHT - this.rightPadding - width, y: this._anchorY - height / 2 };
        }
    }

    /** Whether the popup's box would be inside the plot on `side`. */
    fitsAt(side: PopupSide): boolean {
        const { x, y } = this._gridPositionAt(side);
        const layers = this.paraview.documentView!.chartLayers;
        return x - this.leftPadding >= 0
            && x + this.grid.width + this.rightPadding <= layers.width
            && y - this.upPadding >= 0
            && y + this.grid.height + this.downPadding <= layers.height;
    }

    /**
     * Move the popup to `side` of its point, with its arrow pointing back
     * at the point. The first move saves where it was built, for
     * resetPlacement().
     */
    placeAt(side: PopupSide) {
        if (!this._built) {
            this._built = {
                x: this.grid.x, y: this.grid.y,
                arrow: this.arrowPosition, horizShift: this._horizShift,
                vertShift: this._vertShift,
            };
        }
        const { x, y } = this._gridPositionAt(side);
        this.grid.x = x;
        this.grid.y = y;
        // Centered on the point, so the arrow isn't shifted either way
        // (fitsAt() has checked that the whole box fits there, so neither
        // shiftGrid()'s sideways shift nor your _vertShift is needed)
        this._horizShift = 0;
        this._vertShift = 0;
        // The arrow on the side facing the point: the opposite of `side`
        // (see the mapping at the top of this section)
        this.arrowPosition = side === 'above' ? 'south'
            : side === 'below' ? 'north'
                : side === 'right' ? 'west'
                    : 'east';
        this._rebuildBox();
    }

    /** Put a popup moved by placeAt() back where it was built. */
    resetPlacement() {
        if (!this._built) {
            return;
        }
        this.grid.x = this._built.x;
        this.grid.y = this._built.y;
        this.arrowPosition = this._built.arrow;
        this._horizShift = this._built.horizShift;
        this._vertShift = this._built.vertShift;
        this._built = null;
        this._rebuildBox();
    }

    // The box is drawn around the grid when it's made, so moving the grid
    // means making a new box. remove() takes the old one out of the
    // popup's children; generateBox() puts the new one first, behind the
    // text.
    protected _rebuildBox() {
        this._box.remove();
        this.generateBox(this.popupShapeOptions);
    }

    applyDefaults() {
        if (this.popupLabelOptions.colorIndex == undefined) {
            this.popupLabelOptions.colorIndex = 0;
        }
        if (this.popupLabelOptions.arrowPosition !== undefined) {
            this.arrowPosition = this.popupLabelOptions.arrowPosition;
        }
        if (this.popupLabelOptions.wrapWidth == undefined) {
            this.popupLabelOptions.wrapWidth = this.wrapWidth;
        }
        if (this.popupLabelOptions.y !== undefined) {
            if (this.arrowPosition == 'south') {
                this.popupLabelOptions.y -= this.margin;
            }
        }
        if (this.popupLabelOptions.x !== undefined) {
            if (this.arrowPosition == 'east') {
                this.popupLabelOptions.x -= this.margin;
            }
        }
        if (this.popupLabelOptions.inbounds == undefined) {
            this.popupLabelOptions.inbounds = true;
        }
        if (this.popupLabelOptions.id) {
            this.id = this.popupLabelOptions.id;
        }
        if (this.popupLabelOptions.pointerControlled) {
            this.pointerControlled = this.popupLabelOptions.pointerControlled;
        }
        const config = this.paraview.paraState.config;
        const isLowVision = config.ui.isLowVisionModeEnabled;
        // The 'text' shape is every popup's, whatever its maker asked for (the
        // crosshair's labels ask for a box, the several-point popup for a
        // white one), so they all look alike; low vision keeps its own look.
        // It has no outline, and the background fill.
        if (config.popup.shape === "text" && !isLowVision) {
            this.popupShapeOptions.shape = "text";
            this.popupShapeOptions.fill = undefined;
            this.popupShapeOptions.stroke = undefined;
            this._isBackgroundFill = true;
        } else if (!this.popupShapeOptions.fill && config.popup.backgroundColor === "background" && !isLowVision) {
            this._isBackgroundFill = true;
        }
        // The background fill is left to CSS (.popup-box-background, with its
        // opacity), so no fill goes into the shape's inline style, which a
        // class couldn't override
        if (!this.popupShapeOptions.fill && !this._isBackgroundFill) {
            this.popupShapeOptions.fill = this.paraview.paraState.config.ui.isLowVisionModeEnabled ? "hsl(0, 0%, 100%)"
                : this.paraview.paraState.config.popup.backgroundColor === "light" ?
                    this.paraview.paraState.colors.lighten(this.paraview.paraState.colors.colorValueAt(this.popupLabelOptions.colorIndex), 6)
                    : this.paraview.paraState.colors.colorValueAt(this.popupLabelOptions.colorIndex);
        }
        // Outlined in the series color on the light tint and the chart
        // background ('background'), black on the series color; the 'text'
        // shape has none (.popup-box-text)
        if (!this.popupShapeOptions.stroke && !this.isTextShape) {
            this.popupShapeOptions.stroke = this.paraview.paraState.config.ui.isLowVisionModeEnabled ? "hsl(0, 0%, 0%)"
                : ["light", "background"].includes(this.paraview.paraState.config.popup.backgroundColor) ?
                    this.paraview.paraState.colors.colorValueAt(this.popupLabelOptions.colorIndex)
                    : "black";
        }
        // The opacity goes into an hsl() fill color; the background fill
        // takes it from CSS instead (--popup-opacity)
        if (!this.paraview.paraState.config.ui.isLowVisionModeEnabled && this.popupShapeOptions.fill) {
            this.popupShapeOptions.fill = `${this.popupShapeOptions.fill.slice(0, -1)}, ${this.paraview.paraState.config.popup.opacity})`;
        }
        if (!this.popupShapeOptions.shape) {
            this.popupShapeOptions.shape = this.paraview.paraState.config.popup.shape;
        }
    }

    shiftGrid() {
        const chartWidth = parseFloat(this.paraview.documentView!.chartLayers.width.toFixed(5));
        const chartHeight = parseFloat(this.paraview.documentView!.chartLayers.height.toFixed(5));
        let leftBorder = 0
        if (this.popupLabelOptions.type === 'vertAxis') {
            leftBorder = 0 - this.paraview.documentView!.vertAxis!.layout.width / 2;
        }
        else if (this.popupLabelOptions.type === 'controlPanelIcon') {
            leftBorder = 0 - this.paraview.documentView!.chartLayers.x
        }
        if (this.arrowPosition === 'east' || this.arrowPosition === 'west') {
            this.grid.y = this.popupLabelOptions.y! - this.grid.height / 2;
            this.positionSidePopup();

            if (this.arrowPosition === 'east' && this.grid.left - this.leftPadding < leftBorder) {
                this.arrowPosition = 'west';
                // (This passed _arrowTargetX, the x before applyDefaults()
                // took the margin off for 'east'. positionSidePopup() now
                // always measures from that original x, _anchorX, so it
                // needs no argument.)
                this.positionSidePopup();
            }
            else if (this.arrowPosition === 'west' && this.grid.right + this.rightPadding > chartWidth) {
                this.arrowPosition = 'east';
                this.positionSidePopup();
            }

            const popupTop = this.grid.y - this.upPadding;
            const popupBottom = this.grid.bottom + this.downPadding;
            let verticalDelta = 0;
            if (popupTop < 0) {
                verticalDelta = -popupTop;
            }
            else if (popupBottom > chartHeight) {
                verticalDelta = chartHeight - popupBottom;
            }
            this.grid.y += verticalDelta;
            // Keep the arrow tip aligned with its target as the popup body moves.
            this._vertShift -= verticalDelta;
        }
        if ((this.grid.right + this.rightPadding > chartWidth) && ['south', 'north'].includes(this.arrowPosition)) {
            if (this.popupLabelOptions.type === "chord") {
                this.arrowPosition = "east";
                this.grid.x -= this.grid.width + 2 * BOX_ARROW_HEIGHT + this.rightPadding + this.leftPadding;
            }
            else {
                this._horizShift = this.grid.right + this.rightPadding - chartWidth;
                this.grid.x -= this._horizShift;
            }
        }

        if (this.grid.left - this.leftPadding < leftBorder && ['south', 'north'].includes(this.arrowPosition)) {
            this._horizShift = - (this.leftPadding - this.grid.left + leftBorder);
            this.grid.x -= this._horizShift;
        }
        //Note shifting the label up away from the datapoint in the event of text wrap
        //has lower priority than shifting it down from the top of the screen
        if (['south', 'north'].includes(this.arrowPosition)
            && this.grid.y - this.grid.bottom < 0 && this.popupLabelOptions.type !== "chord") {
            this.grid.y += (this.grid.y - this.grid.bottom);
        }
        if (this.grid.top - this.upPadding < 0 && this.arrowPosition == 'south') {
            if (this.popupLabelOptions.type !== "chord") {
                this.arrowPosition = "north";
                this.grid.y += (2 * this.margin + this.grid.height);
            }
            else {
                if (this.grid.height > this.paraview.documentView?.chartLayers.dataLayer.height!
                    && this.wrapWidth! + 50 < this.paraview.documentView?.chartLayers.dataLayer.width!) {
                    this.wrapWidth! += 50;
                    this.generateGrid();
                    this.shiftGrid();
                }
            }
        }
    }

    // Put the grid beside the point, on the side away from the arrow. It
    // measures from the point itself (_anchorX), not from the x that
    // applyDefaults() took the margin off for 'east', so both sides are the
    // same distance away. (develop measured from that x, so a popup that
    // flipped from west to east sat a margin closer than one built east.)
    protected positionSidePopup() {
        this.grid.x = this._gridPositionAt(this.arrowPosition === 'east' ? 'left' : 'right').x;
    }

    generateGrid() {
        if (this.popupLabelOptions.type === "chord") {
            let views: (DataSymbol | Label)[] = [];
            this.leftPadding += 10;
            let rowGaps = [];
            for (let i = 0; i < this.popupLabelOptions.items!.length - 1; i++) {
                rowGaps.push(DEFAULT_CHORD_POPUP_LINE_WIDTH);
            }
            this._grid = new GridLayout(this.paraview, {
                numCols: 2,
                colGaps: [15],
                rowGaps: rowGaps,
                colAligns: ['center', "start"],
                isAutoWidth: true,
                isAutoHeight: true
            }, 'popup-grid');
            this.popupLabelOptions.items!.forEach((item, i) => {
                views.push(DataSymbol.fromType(
                    this.paraview,
                    this.paraview.paraState.config.chart.isDrawSymbols
                        ? (item.symbol ?? 'square.solid')
                        : 'square.solid',
                    {
                        colorIndex: item.colorIndex
                    }
                ));
                const text = this.popupLabelOptions.text;
                const lines = text.split(/\r?\n|\r/);
                views.push(new Label(this.paraview, {
                    text: lines[i],
                    x: 0,
                    y: 0,
                    wrapWidth: this.wrapWidth,
                    // textAnchor: 'start'
                }));
            });
            views.forEach(v => this._grid.append(v));
            this._grid.y = this.paraview.documentView!.chartLayers.height / 2 - this._grid.height / 2;
            this._grid.x = this.popupLabelOptions.x! + BOX_ARROW_HEIGHT + this.leftPadding + this._horizShift;
        }
        else {
            let views: (DataSymbol | Label)[] = [];
            this._grid = new GridLayout(this.paraview, {
                numCols: 1,
                colAligns: ['start'],
                isAutoWidth: true,
                isAutoHeight: true
            }, 'popup-grid');
            views.push(this._label);
            views.forEach(v => this._grid.append(v));
            this._grid.y = this.popupLabelOptions.y!;
            this._grid.x = this.popupLabelOptions.x! - this._grid.width / 2;
        }
        return this._grid;
    }

    generateBox(options: PopupShapeOptions) {
        const boxType = options.shape ?? "box";
        const arrowPosition = this.arrowPosition ?? this.popupLabelOptions.arrowPosition;
        const grid = this._grid;
        const y = 0;
        const x = 0;
        const width = grid.width, height = grid.height;
        const lPad = this.leftPadding, rPad = this.rightPadding, uPad = this.upPadding, dPad = this.downPadding;
        const rightBorder = x + width + rPad, leftBorder = x - lPad, upBorder = y - height - uPad, downBorder = y + dPad;
        const topLeft = new Vec2(leftBorder, upBorder), bottomLeft = new Vec2(leftBorder, downBorder), bottomRight = new Vec2(rightBorder, downBorder), topRight = new Vec2(rightBorder, upBorder);
        const horizMidpoint = x + width / 2;
        const vertMidpoint = y - height / 2;
        const hShift = this._horizShift;
        const vShift = this._vertShift;
        const vertArrowMidpoint = vertMidpoint + vShift;
        const vertArrowTip = Math.abs(vertArrowMidpoint - downBorder) < .5
            ? downBorder
            : Math.abs(vertArrowMidpoint - upBorder) < .5
                ? upBorder
                : vertArrowMidpoint;
        const vertArrowBaseOffset = Math.min(height / 4, BOX_ARROW_WIDTH);
        let box;
        let points;
        let shapeType: ShapeTypes;
        if (boxType === "boxWithArrow") {
            shapeType = "boxWithArrow";
            if (arrowPosition == "south") {
                points = [topLeft,
                    bottomLeft,
                    new Vec2(Math.max(horizMidpoint - Math.min(width / 2, BOX_ARROW_WIDTH) + hShift, leftBorder), downBorder),
                    //This is manually correcting for what I'm pretty sure are floating-point errors
                    new Vec2(Math.abs(horizMidpoint + hShift - (rightBorder)) < .5
                        ? rightBorder :
                        Math.abs(horizMidpoint + hShift - (leftBorder)) < .5 ? leftBorder
                            : horizMidpoint + hShift, downBorder + BOX_ARROW_HEIGHT),
                    new Vec2(Math.min(horizMidpoint + Math.min(width / 2, BOX_ARROW_WIDTH) + hShift, rightBorder), downBorder),
                    bottomRight,
                    topRight,
                    topLeft];
            }
            else if (arrowPosition == "north") {
                points = [topLeft,
                    bottomLeft,
                    bottomRight,
                    topRight,
                    new Vec2(Math.min(horizMidpoint + Math.min(width / 4, 15) + hShift, rightBorder), upBorder),
                    //This is manually correcting for what I'm pretty sure are floating-point errors
                    new Vec2(Math.abs(horizMidpoint + hShift - (rightBorder)) < .5
                        ? rightBorder :
                        Math.abs(horizMidpoint + hShift - (leftBorder)) < .5 ? leftBorder
                            : horizMidpoint + hShift, upBorder - BOX_ARROW_HEIGHT),
                    new Vec2(Math.max(horizMidpoint + - Math.min(width / 4, 15) + hShift, leftBorder), upBorder),
                    topLeft];
            }
            else if (arrowPosition == "west") {
                points = [topLeft,
                    new Vec2(leftBorder, Math.max(vertMidpoint - vertArrowBaseOffset + vShift, upBorder)),
                    new Vec2(leftBorder - BOX_ARROW_HEIGHT, vertArrowTip),
                    new Vec2(leftBorder, Math.min(vertMidpoint + vertArrowBaseOffset + vShift, downBorder)),
                    bottomLeft,
                    bottomRight,
                    topRight,
                    topLeft];
            }
            else {
                points = [topLeft,
                    bottomLeft,
                    bottomRight,
                    new Vec2(rightBorder, Math.min(vertMidpoint + vertArrowBaseOffset + vShift, downBorder)),
                    new Vec2(rightBorder + BOX_ARROW_HEIGHT, vertArrowTip),
                    new Vec2(rightBorder, Math.max(vertMidpoint - vertArrowBaseOffset + vShift, upBorder)),
                    topRight,
                    topLeft];
            }
        }
        else {
            // A plain box; for the 'text' shape too, which CSS draws as a
            // faint backing (.popup-box-text)
            points = [topLeft,
                bottomLeft,
                bottomRight,
                topRight,
                topLeft];
            shapeType = "box";
        }
        box = new PopupPathShape(this.paraview, {
            points: points,
            fill: options.fill,
            stroke: options.stroke,
            shape: shapeType,
            arrowPosition: arrowPosition
        });
        this._box = box;
        this.prepend(this._box);
        // CSS in ParaView's styles: popup-box-text, the 'text' shape, with no
        // outline or shadow; popup-box-background, the chart's background
        // color at popup.opacity (applyDefaults() leaves both out of the
        // inline style)
        this.box.classInfo = {
            'popup-box': true,
            'popup-box-text': this.isTextShape,
            'popup-box-background': this._isBackgroundFill,
        };
        this._box.x = this._grid.x;
        this._box.y = this._grid.bottom;
    }

    content() {
        let transform = fixed``;
        return svg`
              <g
                id=${this.id ?? "popup"}
                class=${Object.keys(this.classInfo).length ? classMap(this.classInfo) : nothing}
                transform=${transform}
              >
                ${super.content()}
              </g>
            `;
    }

}

export class PopupPathShape extends PathShape {
    shape: ShapeTypes;
    constructor(paraview: ViewContext, public options: PopupPathOptions) {
        super(paraview, options);
        this._points = options.points.map(p => p.clone());
        this.shape = this.options.shape;
    }

    //This defines which points on shapes are curved/border-radiused
    //0 === hard corner, 1 === curve, the first and last numbers should match because they apply to the same point
    protected curvePoints: {
        "boxWithArrow": number[],
        "boxWithDownArrow": number[],
        "boxWithUpArrow": number[],
        "boxWithRightArrow": number[],
        "boxWithLeftArrow": number[],
        "box": number[],
        "text": number[]
    } = {
            "boxWithArrow": [1, 1, 0, 0, 0, 1, 1, 1],
            "boxWithDownArrow": [1, 1, 0, 0, 0, 1, 1, 1],
            "boxWithUpArrow": [1, 1, 1, 1, 0, 0, 0, 1],
            "boxWithRightArrow": [1, 1, 1, 0, 0, 0, 1, 1],
            "boxWithLeftArrow": [1, 0, 0, 0, 1, 1, 1, 1],
            "box": [1, 1, 1, 1, 1],
            // Drawn as a plain box (Popup.generateBox()); here for the type
            "text": [1, 1, 1, 1, 1]
        }

    protected get _pathD() {
        const rad = this.paraview.paraState.config.popup.borderRadius;
        let addCurve;
        if (this.shape == "boxWithArrow" && this.options.arrowPosition === "north") {
            addCurve = this.curvePoints["boxWithUpArrow"];
        }
        else if (this.shape == "boxWithArrow" && this.options.arrowPosition === "south") {
            addCurve = this.curvePoints["boxWithDownArrow"];
        }
        else if (this.shape == "boxWithArrow" && this.options.arrowPosition === "east") {
            addCurve = this.curvePoints["boxWithRightArrow"];
        }
        else if (this.shape == "boxWithArrow" && this.options.arrowPosition === "west") {
            addCurve = this.curvePoints["boxWithLeftArrow"];
        }
        else {
            addCurve = this.curvePoints[this.shape];
        }
        const relPoints = this._points.map(p => p.add(this._loc));
        let d = fixed``;
        let length = relPoints.length;
        if (!addCurve[0]
            || ((Math.abs(relPoints[0].x - relPoints[length - 2].x) < rad / 2 && Math.abs(relPoints[0].y - relPoints[length - 2].y) < rad / 2))) {
            d += fixed`M${relPoints[0].x},${relPoints[0].y}`;
        }
        else {
            let p = relPoints[0];
            let nextP = relPoints[(0 + 1) % length];
            const diffX1 = Math.sign(p.x - nextP.x);
            const diffY1 = Math.sign(p.y - nextP.y);
            d += fixed`M${p.x - diffX1 * rad},${p.y - diffY1 * rad}`;
        }
        for (let i = 1; i < length; i++) {
            let p = relPoints[i % length];
            let prevP = relPoints[(i - 1 + length) % length];
            //NB: This line looks like it does because the first and last point of _points are the same
            //and this is the easiest way to correct for it
            let nextP = relPoints[(i + 1 + (i === length - 1 ? 1 : 0)) % length];
            if (!addCurve[i % length]
                || ((Math.abs(p.x - prevP.x) < rad / 2 && Math.abs(p.y - prevP.y) < rad / 2))
                || ((Math.abs(p.x - nextP.x) < rad / 2 && Math.abs(p.y - nextP.y) < rad / 2) && i !== length - 1)) {
                d += fixed`L${p.x},${p.y}`;
            }
            else {
                const diffX1 = Math.sign(p.x - prevP.x);
                const diffY1 = Math.sign(p.y - prevP.y);
                const diffX2 = Math.sign(nextP.x - p.x);
                const diffY2 = Math.sign(nextP.y - p.y);
                d += fixed`L${p.x - diffX1 * rad},${p.y - diffY1 * rad}`;
                d += fixed`A ${rad}, ${rad}, 0, 0, 0, ${p.x + diffX2 * rad}, ${p.y + diffY2 * rad}`
            }
        }
        return d;
    }
}

/**
 * @public
 */
@customElement('para-popup-settings-dialog')
export class PopupSettingsDialog extends ParaComponent {
    protected log: Logger = getLogger("PopupSettingsDialog");
    protected _dialogRef = createRef<Dialog>();

    // RENDER ONLY WHEN WHAT IT SHOWS CHANGES (Control Panel performance,
    // 2026-12-20). Every ParaComponent listens to the chart's whole state, so
    // by default it renders again whenever *anything* in that state changes:
    // each arrow key through the chart re-rendered this dialog (and its
    // <fizz-dialog>, which gets a new .buttons array every time), though
    // nothing it shows had changed.
    //
    // With this flag on, ParaComponent remembers which reactive state
    // properties this dialog's last render read, and renders it again only
    // when one of those changes (lib/state/state_reads.ts explains how).
    //
    // Why it's safe here: everything this dialog shows comes from the setting
    // controls (settingControls.info(key).render() reads the value from
    // config, which is reactive) and from l10n, which only changes along with
    // config. The thing to watch for when turning this on anywhere: a render
    // that shows a plain field (not an @property() on the state), which
    // nothing would tell the component about. This dialog has none.
    // _ignore/ai/claude/perf-scripts/stale_renders.mjs checks it in a browser.
    static rendersOnStateReads = true;

    /**
     * Close button text.
     */
    @property() btnText = 'OK';

    static styles = [dialogLayoutStyles, paddingCrossStyles, css`
    fizz-dialog {
        --item-gap: 1rem;
    }
    #controls {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    /* Two top-aligned columns, look and behavior, then size and spacing,
       with a faint border between them, as in the Low Vision dialog */
    .columns {
      display: flex;
      align-items: flex-start;
      gap: 1.5rem;
    }
    .columns > section {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .columns > section + section {
      border-inline-start: 1px solid color-mix(in srgb, currentColor 12%, transparent);
      padding-inline-start: 1.5rem;
      align-self: stretch;
    }
    /* The paddings as a cross: top above, left and right beside a box
       standing for the popup, bottom below. The cross itself is in
       paddingCrossStyles (lib/ui/padding_cross.ts), shared with Spacing
       Options, which lays out the chart's padding the same way; this
       dialog keeps only its group's own look. */
    fieldset.padding {
      border: none;
      padding: 0;
      margin: 0;
    }
    fieldset.padding legend {
      padding: 0;
      margin-bottom: 0.5rem;
    }
    fieldset.padding legend::first-letter {
      text-transform: capitalize;
    }
  `];

    // This dialog's controls (SettingControlContainer explains the pattern).
    // The Chart tab, which renders this dialog, calls this in its own
    // connectedCallback(), before either of them renders. The dialog used
    // to insert these itself, in its connectedCallback(); but it connects
    // while the Chart tab is rendering, and each insert() tells every tab
    // and dialog to render again, so they all rendered twice (Lit's
    // "scheduled an update after an update completed" warning).
    static registerControls(paraState: ParaState) {
        paraState.settingControls.insert('popup.shape');
        paraState.settingControls.insert('popup.activation');
        paraState.settingControls.insert('popup.opacity');
        paraState.settingControls.insert('popup.maxWidth');
        paraState.settingControls.insert('popup.leftPadding');
        paraState.settingControls.insert('popup.rightPadding');
        paraState.settingControls.insert('popup.upPadding');
        paraState.settingControls.insert('popup.downPadding');
        paraState.settingControls.insert('popup.margin');
        paraState.settingControls.insert('popup.borderRadius');
        paraState.settingControls.insert('popup.backgroundColor');
        // The popup's text size, as a percentage of the text around it
        // (popup.fontSize, a CSS size such as '0.8em'; a dropdown, so no one
        // has to type CSS). Shown in the first column, with the max width.
        paraState.settingControls.insert('popup.fontSize');
        // The crosshair settings are in Crosshair Settings (crosshair_dialog.ts)
    }

    render() {
        return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="Popup Options"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        <div class="columns">
          <section>
            <!-- The look, with the text's size and the popup's width; then
                 where it sits and its padding -->
            ${this._renderSettings(['popup.shape', 'popup.activation', 'popup.opacity',
              'popup.backgroundColor', 'popup.borderRadius', 'popup.fontSize', 'popup.maxWidth'])}
          </section>
          <section>
            ${this._renderSettings(['popup.margin'])}
            ${this._renderPadding()}
          </section>
        </div>
      </fizz-dialog>
    `;
    }

    // The controls for these settings, in order
    protected _renderSettings(keys: string[]) {
        return keys.map(key => this._paraState.settingControls.info(key)?.render());
    }

    // The four paddings laid out around a box standing for the popup (top
    // above, left and right beside, bottom below), in a "Padding" group, so
    // each needs only a one-word label. The one-word label sits above its
    // input; screen readers announce the full name ("top padding", the
    // setting's own label) from aria-label.
    protected _renderPadding() {
        const l10n = this._globalState.l10n;
        // One padding control: `key` is its setting, `labelKey` the one-word
        // visible label, `nameKey` the full accessible name, and `area` its
        // place in the .pad-cross grid
        const pad = (key: string, labelKey: string, nameKey: string, area: string) => html`
        <div class="pad-${area}">
          ${this._paraState.settingControls.info(key)?.render({
            labelKey: `cpanel.tabs.chart.popup_dialog.${labelKey}`,
            stacked: true,
            ariaLabel: l10n.localize(`cpanel.tabs.chart.popup_dialog.${nameKey}`),
        })}
        </div>`;
        return html`
        <fieldset class="padding">
          <legend>${l10n.localize('cpanel.tabs.chart.popup_dialog.padding')}</legend>
          <div class="pad-cross">
            ${pad('popup.upPadding', 'pad_top', 'up_padding', 'top')}
            ${pad('popup.leftPadding', 'pad_left', 'left_padding', 'left')}
            <div class="pad-box" aria-hidden="true">${l10n.localize('cpanel.tabs.chart.popup_dialog.pad_popup')}</div>
            ${pad('popup.rightPadding', 'pad_right', 'right_padding', 'right')}
            ${pad('popup.downPadding', 'pad_bottom', 'down_padding', 'bottom')}
          </div>
        </fieldset>
      `;
    }

    // Every popup setting in the dialog back to its default. They all share
    // one parent view, whichever column they're drawn in.
    protected _resetToDefaults() {
        resetViews(this._paraState, ['controlPanel.tabs.chart.dialog.popups']);
    }

    /**
     * Show the dialog
     */
    async show() {
        await this._dialogRef.value!.show();
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'para-popup-settings-dialog': PopupSettingsDialog;
    }
}
