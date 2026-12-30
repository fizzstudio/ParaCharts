import { PlaneChartInfo } from "../../../chart_types";
import { Vec2 } from "../../../common";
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

    pointerMove(): void {
        const coords = this.paraview.paraState.pointerCoords
        if (!this.slider?.isHeld) {
            this.slider?.remove();
            this.slider = undefined;
        }
        if (this.orientation == 'horiz') {
            if (coords.y > (this.clipHeight - 10) && coords.y < (this.clipHeight + 10)) {
                if (this.slider?.isHeld) {
                    const interval = (this.chartInfo as PlaneChartInfo).yRangeInfo?.interval;
                    if (!interval) {
                        return;
                    }
                    let newPos = (1 - (this.slider.centerY / this.dataLayer.height)) * (interval.end - interval.start) + interval.start;
                    newPos = Math.floor(newPos * 100) / 100
                    this.align = newPos;
                    this.paraview.paraState.model!.editAnnotationValue(this.annotID, newPos);
                    this._createShapes(this.orientation, this.align);
                    this._createLabel()
                    return;
                }
                const sliderShape = new CircleShape(this.paraview, {
                    r: 10,
                    x: this.dataLayer.width + 15,
                    y: this.clipHeight,
                    stroke: 'blue',
                    fill: 'white',
                    strokeWidth: 3,
                })
                sliderShape.isDraggable = true;
                sliderShape.dragSettings = {
                    lockX: true, yBounds: { start: 0, end: this.dataLayer.height },
                    afterDragFunction: () => (this.paraview as ParaView).paraChart.controlPanel.annotationPanel.markerDialogRef.value?.createDialogContent()
                }
                this.slider = sliderShape
                this.append(this.slider)
            }
            else {
                if (this.slider) {
                    this.slider?.remove();
                    this.slider = undefined
                }
                this.paraview.requestUpdate();
            }
        }
        else if (this.orientation == 'vert') {
            if (coords.x > (this.clipWidth - 10) && coords.x < (this.clipWidth + 10)) {
                if (this.slider?.isHeld) {
                    const interval = (this.chartInfo as PlaneChartInfo).xRangeInfo?.interval;
                    if (!interval) {
                        let xAxis = (this.paraview.documentView?.xAxis! as HorizAxis);
                        // One tick position per label, label k at position
                        // k (horizTickIndices(), tick_indices.ts). This added
                        // its own 0 when the origin had no tick, and with the
                        // origin's tick drawn, snapped one label off.
                        const labelCount = xAxis.tickLabelTierValues[0].labels.length;
                        const xVals = (xAxis.tickStrip as HorizTickStrip).ruleXs.slice(0, labelCount);
                        const xDiff = xVals.map(x => Math.abs(x - this.paraview.paraState.pointerCoords.x));
                        const nearest = xAxis.tickLabelTierValues[0].labels[xDiff.indexOf(Math.min(...xDiff))];
                        this.align = Number(nearest);
                        this._createShapes(this.orientation, this.align);
                        this._createLabel();
                        return;
                    }
                    let newPos = ((this.slider.centerX / this.dataLayer.width)) * (interval.end - interval.start) + interval.start;
                    newPos = Math.floor(newPos * 100) / 100
                    this.align = newPos;
                    this._createShapes(this.orientation, this.align);
                    this._createLabel()
                    return;
                }
                const sliderShape = new CircleShape(this.paraview, {
                    r: 10,
                    x: this.clipWidth,
                    y: 10,
                    stroke: 'blue',
                    fill: 'white',
                    strokeWidth: 3,
                })
                sliderShape.isDraggable = true;
                sliderShape.dragSettings = {
                    lockY: true, xBounds: { start: 0, end: this.dataLayer.width },
                    afterDragFunction: () => (this.paraview as ParaView).paraChart.controlPanel.annotationPanel.markerDialogRef.value?.createDialogContent()
                }
                this.slider = sliderShape
                this.append(this.slider)
            }
            else {
                if (this.slider) {
                    this.slider?.remove();
                    this.slider = undefined
                }
                this.paraview.requestUpdate();
            }
        }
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
            this.append(label);
            this.label = label;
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
            this.append(label)
            this.label = label;
        }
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