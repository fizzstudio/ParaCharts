import { PlaneChartInfo } from "../../../chart_types";
import { Vec2 } from "../../../common";
import { betterSide } from "../../../common/threshold_side";
import { type PlayWhen } from "../../../audio/threshold_names";
import { ParaView } from "../../../paraview";
import { HorizAxis, HorizTickStrip } from "../../axis";
import { View } from "../../base_view";
import { Label } from "../../label";
import { CircleShape, PathShape } from "../../shape";
import { patternStroke } from "../../line_pattern";
import { SettingsManager } from "../../../state/settings_manager";
import { type MarkerConfig } from "../../../config/config_types";
import { ViewContext } from "../../view_context";
import { PlanePlotView } from "../data";

const LINE_WIDTH = 3;
// How far the edge around the line goes past it, on each side
const EDGE = 2;
// How close to the line the pointer has to be for its handle to show
const NEAR = 10;

// Where the thresholds that have been moved were at first, by their model and
// then their annotation, for "Reset to Defaults". They're kept here because a
// threshold is made again each time the chart is rebuilt, and moving one
// changes the model's own value. A model that's gone takes its values with it.
const firstValues = new WeakMap<object, Map<string, number>>();

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export class Threshold extends View {
    clipHeight = -1;
    clipWidth = -1;
    protected label?: Label;
    protected line?: PathShape;
    protected edge?: PathShape;
    protected slider?: CircleShape;
    constructor(paraview: ViewContext, public orientation: 'horiz' | 'vert', public align: number, public annotID: string, public text?: string) {
        super(paraview);
        this.id = `threshold-${this.paraview.paraState.nextMarkerID()}`;
        this._createShapes(orientation, align);
        this._createLabel();
    }

    get chartInfo() {
        return this.paraview.documentView!.chartLayers.dataLayer.chartInfo as PlaneChartInfo
    }

    get dataLayer() {
        return this.paraview.documentView!.chartLayers.dataLayer as PlanePlotView;
    }

    /**
     * Its handle: shown while the pointer is near the line, and dragged to
     * move it. Called for every move of the pointer in the chart.
     *
     * HELD, IT FOLLOWS THE POINTER, however far that is from the line. The
     * check for being near is only for showing and hiding it. It used to
     * apply while held too, so a quick move, which can be more than 10 pixels
     * from one event to the next, removed the handle and dropped the line.
     */
    pointerMove(): void {
        if (this.slider?.isHeld) {
            this._followPointer();
            return;
        }
        this.slider?.remove();
        this.slider = undefined;
        const coords = this.paraview.paraState.pointerCoords;
        const isHoriz = this.orientation === 'horiz';
        const distance = isHoriz ? coords.y - this.clipHeight : coords.x - this.clipWidth;
        if (Math.abs(distance) >= NEAR) {
            this.paraview.requestUpdate();
            return;
        }
        this.slider = new CircleShape(this.paraview, {
            r: 10,
            x: isHoriz ? this.dataLayer.width + 15 : this.clipWidth,
            y: isHoriz ? this.clipHeight : 10,
            stroke: 'blue',
            fill: 'white',
            strokeWidth: 3,
        });
        this.slider.classInfo = { 'threshold-handle': true };
        this.slider.isDraggable = true;
        this.slider.dragSettings = {
            ...(isHoriz
                ? { lockX: true, yBounds: { start: 0, end: this.dataLayer.height } }
                : { lockY: true, xBounds: { start: 0, end: this.dataLayer.width } }),
            afterDragFunction: () => {
                (this.paraview as ParaView).paraChart.controlPanel.annotationPanel.markerDialogRef.value?.createDialogContent();
                this._describe();
            },
        };
        this.append(this.slider);
    }

    /**
     * Move the handle and the line to the pointer, no farther than the plot's
     * edges. This goes by where the pointer is now, not by the handle's own
     * position: the handle hears of a move before the chart has worked out
     * the pointer's new coordinates, so by itself it's always a move behind.
     */
    protected _followPointer() {
        const coords = this.paraview.paraState.pointerCoords;
        const { width, height } = this.dataLayer;
        if (this.orientation === 'horiz') {
            const y = clamp(coords.y, 0, height);
            this.slider!.centerY = y;
            this._moveToFraction(1 - y / height);
        } else {
            const x = clamp(coords.x, 0, width);
            this.slider!.centerX = x;
            this._moveToFraction(x / width);
        }
    }

    /** Move it to a place on its axis, from 0 (the start) to 1 (the end) */
    protected _moveToFraction(fraction: number) {
        const interval = this._interval;
        if (interval) {
            const value = interval.start + fraction * (interval.end - interval.start);
            // To a tenth of the number field's step, which fits the axis. It
            // was always to hundredths, so from 0 to 0.005 it could only be 0.
            const precision = this.valueRange!.step / 10;
            // toPrecision(): 0.3, not 0.30000000000000004
            this.moveTo(Number((Math.round(value / precision) * precision).toPrecision(15)));
        } else if (this.orientation === 'vert') {
            // An axis of categories: the one whose tick is nearest
            const xAxis = this.paraview.documentView!.xAxis as HorizAxis;
            // One tick position per category, category k at position k
            // (horizTickIndices(), tick_indices.ts). This once added its own
            // 0 when the origin had no tick, and with the origin's tick
            // drawn, snapped one category off.
            const categories = this._categories;
            const distances = (xAxis.tickStrip as HorizTickStrip).ruleXs.slice(0, categories.length)
                .map(x => Math.abs(x - fraction * this.dataLayer.width));
            this.moveTo(categories[distances.indexOf(Math.min(...distances))]);
        }
    }

    /** The range of its axis, if that's numeric */
    protected get _interval() {
        const { yRangeInfo, xRangeInfo } = this.chartInfo;
        return (this.orientation === 'horiz' ? yRangeInfo : xRangeInfo)?.interval;
    }

    /**
     * For a vertical one on an axis of categories, such as years: their
     * values, in order. A threshold's value is a number, so it can only be at
     * a category that's one too; the others are NaN here.
     */
    protected get _categories(): number[] {
        const model = this.paraview.paraState.model!;
        return model.allFacetValues(model.independentFacetKeys[0])!.map(box => Number(box.raw));
    }

    /**
     * The values it can have on a numeric axis, for the number field in Marker
     * Options: the axis's range, in steps of about a hundredth of it (1 for 0
     * to 100). None on an axis of categories, which has valueChoices.
     */
    get valueRange(): { min: number, max: number, step: number } | undefined {
        const interval = this._interval;
        if (!interval) return undefined;
        const step = Number(`1e${Math.floor(Math.log10((interval.end - interval.start) / 100))}`);
        return { min: interval.start, max: interval.end, step };
    }

    /**
     * The values it can have on an axis of categories, such as years, in
     * order, for the list in Marker Options. None if there's nowhere to move it.
     *
     * A list, not a number field: categories can be uneven, and a field's
     * steps can't be. From 2001, with 2010 next, a step up was to 2002, whose
     * nearest category is 2001 again.
     */
    get valueChoices(): number[] {
        if (this._interval || this.orientation === 'horiz') return [];
        const values = [...new Set(this._categories.filter(Number.isFinite))].sort((a, b) => a - b);
        return values.length > 1 ? values : [];
    }

    /**
     * Move it to this value, or the nearest it can have: for dragging, and
     * its value in Marker Options.
     */
    moveTo(value: number) {
        const range = this.valueRange;
        const choices = this.valueChoices;
        if (!Number.isFinite(value) || (!range && !choices.length)) return;
        const align = range ? clamp(value, range.min, range.max)
            : choices.reduce((best, each) => Math.abs(each - value) < Math.abs(best - value) ? each : best);
        const model = this.paraview.paraState.model!;
        const values = firstValues.get(model) ?? new Map<string, number>();
        firstValues.set(model, values);
        // Only the first time: after that, it's where the reader put it
        if (!values.has(this.annotID)) values.set(this.annotID, this.align);
        this._setValue(align);
    }

    /**
     * Put it back where it was before it was first moved. Not with moveTo():
     * an author's value can be outside the axis's range, and has to come back
     * as it was, not at the end of the axis.
     */
    resetValue() {
        const value = firstValues.get(this.paraview.paraState.model!)?.get(this.annotID);
        if (value !== undefined) this._setValue(value);
    }

    /**
     * Save its value and draw it there. Every way to change it comes through
     * here, so that each does all of it.
     *
     * IT'S SAVED IN THE MODEL TOO: thresholds are made again from the model's
     * annotations each time the chart is rebuilt, such as for a new size.
     * Dragging a vertical one didn't save it, so it went back to where it was.
     */
    protected _setValue(value: number) {
        this.align = value;
        this.paraview.paraState.model!.editAnnotationValue(this.annotID, value);
        this._createShapes(this.orientation, value);
        this._createLabel();
        this.paraview.requestUpdate();
        // While it's dragged, only once, at the end
        if (!this.slider?.isHeld) this._describe();
    }

    /** Update the caption and description, which say which values are above or below it */
    protected _describe() {
        void this.paraview.paraState.chartInfo.refreshDescriptions();
    }

    /** What it's called: its text, or its value if it has none */
    get name(): string {
        return this.text ?? String(this.align);
    }

    /** Its own settings (Marker Options) */
    protected get _settings() {
        return SettingsManager.getGroupLinkForInstance<MarkerConfig>('marker', this.paraview.paraState.config, this.annotID);
    }

    /** Its line's pattern */
    get linePattern() {
        return this._settings.linePattern;
    }

    /** When it plays its name, if its line is in Morse code */
    get playName() {
        return this._settings.playName;
    }

    /** The same, with the better side worked out from its author's `polarity` */
    get playWhen(): PlayWhen {
        const { playName } = this;
        if (playName !== 'better') return playName;
        const annotation = this.paraview.paraState.model?.allThresholdAnnotations.find(({ id }) => id === this.annotID);
        return betterSide(annotation?.polarity);
    }

    protected _lineStroke(length: number) {
        return patternStroke(this.linePattern, length, LINE_WIDTH, this.name);
    }

    /**
     * The line, with an edge around each of its dashes, so that it shows on
     * bars of any color. The edge is the same line, wider, in the background's
     * color. Both colors are the chart's, so they swap in dark mode.
     */
    protected _drawLine(points: Vec2[], length: number) {
        const lineStroke = this._lineStroke(length);
        const path = (stroke: string, strokeWidth: number) => {
            const shape = new PathShape(this.paraview, { points, stroke, strokeWidth, lineStroke });
            shape.classInfo = { 'threshold-line': true };
            return shape;
        };
        this.line = path('var(--label-color)', LINE_WIDTH);
        this.edge = path('var(--background-color)', LINE_WIDTH + 2 * EDGE);
        this.prepend(this.line);
        this.prepend(this.edge);
    }

    /** Draw its line again, with the pattern it has now */
    redrawLine() {
        this._createShapes(this.orientation, this.align);
    }

    _createShapes(type: 'horiz' | 'vert', align: number) {
        let height = 0;
        let width = 0;
        this.line?.remove();
        this.edge?.remove();
        this.line = this.edge = undefined;
        if (type == 'horiz') {
            if (this.chartInfo.yRangeInfo) {
                let int = this.chartInfo.yRangeInfo.interval;
                height = (1 - ((align - int.start) / (int.end - int.start))) * this.dataLayer.height
            }
            else {
                return;
            }
            this._drawLine([new Vec2(0, height), new Vec2(this.dataLayer.width, height)], this.dataLayer.width);
            this.clipHeight = height
        }
        else if (type == 'vert') {
            const xValues = this.paraview.paraState.model!.allFacetValues("x")!.map(box => box.raw);
            if (this.chartInfo.xRangeInfo) {
                const int = this.chartInfo.xRangeInfo.interval;
                if (!isNaN(Number(this.align))) {
                    width = ((Number(this.align) - int.start) / (int.end - int.start)) * this.dataLayer.width
                }
            }
            else if (xValues.includes(String(align))) {
                const index = xValues.indexOf(String(align))
                const tier = this.paraview.documentView?.xAxis?.tickLabelTiers[0]!
                const regFactor = (tier.options.content.labels.length % tier.children.length == 0)
                    ? tier.children.length / tier.options.content.labels.length
                    : (tier.children.length) / (tier.options.content.labels.length + 1)
                width = tier._tickLabelX(index) * regFactor
            }
            else {
                return;
            }
            this._drawLine([new Vec2(width, 0), new Vec2(width, this.dataLayer.height)], this.dataLayer.height);
            this.clipWidth = width;
        }
    }

    _createLabel() {
        const text = this.name;
        this.label?.remove();
        const checkIntersect = (label: Label) => {
            const dpViews = this.paraview.documentView!.chartLayers.dataLayer.datapointViews;
            if (dpViews.map(dp => dp.shapes.map(s => s.intersects(label))).flat().some(a => a !== null)) {
                return true;
            }
            else if (dpViews.map(dp => dp.symbol?.intersects(label)).some(a => a !== null)) {
                return true;
            }
            else return false;
        }
        if (this.orientation == 'horiz') {
            if (this.clipHeight < 0) {
                return;
            }
            const label = new Label(this.paraview, {
                text: text,
                x: this.dataLayer.width,
                y: this.clipHeight - 7,
            })
            label.classInfo = { "popup-text": true };
            label.x -= (label.width / 2);
            this._addLabel(label);
            if (checkIntersect(label)) {
                label.x = 5 + (label.width / 2);
            }
            if (checkIntersect(label)) {
                label.y += (label.height + 14);
            }
            if (checkIntersect(label)) {
                label.x = this.dataLayer.width - (label.width / 2);
            }
            const startX = this.dataLayer.width
            if (checkIntersect(label)) {
                label.y = this.clipHeight - 7;
                for (let x = startX; x > label.width; x -= 1) {
                    label.x -= 1;
                    if (!checkIntersect(label)) {
                        break;
                    }
                }
            }
        }
        else if (this.orientation == 'vert') {
            if (this.clipWidth < 0) {
                return;
            }
            const label = new Label(this.paraview, {
                text: text,
                x: this.clipWidth,
                y: 0 - 5
            })
            label.classInfo = { "popup-text": true };
            this._addLabel(label);
        }
    }

    /**
     * Add its label BEFORE the handle, never after. Its shapes are matched up
     * with the page's elements by position, so with the two swapped, the
     * handle would get a new element in the middle of a drag, and the browser
     * would release the pointer that the old one had captured.
     */
    protected _addLabel(label: Label) {
        this.insert(label, this.slider?.index ?? this.children.length);
        this.label = label;
    }

    highlightPoints() {
        if (this.orientation == 'horiz') {
            if (!this.chartInfo.yRangeInfo) {
                return [{ start: 0, end: 1 }, { start: 0, end: 1 }];
            }
            let int = this.chartInfo.yRangeInfo!.interval;
            if (this.align < int.start || this.align > int.end) {
                return [{ start: 0, end: 1 }, { start: 0, end: 1 }];
            }
            const start = this.clipHeight / this.dataLayer.height;
            return [{ start: 0, end: 1 }, { start: start, end: 1 }]
        }
        else if (this.orientation == 'vert') {
            const xValues = this.paraview.paraState.model!.allFacetValues("x")!.map(box => box.raw);
            if (!this.chartInfo.xRangeInfo && !xValues.includes(String(this.align))) {
                return [{ start: 0, end: 1 }, { start: 0, end: 1 }];
            }
            const start = this.clipWidth / this.dataLayer.width;
            return [{ start: start, end: 1 }, { start: 0, end: 1 }]
        }
        return [{ start: 0, end: 1 }, { start: 0, end: 1 }]
    }

}