import { DatapointAnnotation, formatBox } from "@fizz/chartsignal-internal";
import { type ViewContext } from '../view_context';
import { datapointIdToCursor, makeSequenceId } from "../../state";
import { Container, View } from "../base_view";
import { Popup } from "../popup";
import { trendTranslation } from "../../common";
import { PlanePlotView, PlaneDatapointView } from "./data/chart_type/plane_plot_view";
import { PlotLayer } from "./layer";
// The one check of popup.activation (see popup_activation.ts)
import { popupsOn } from '../popup_activation';

export type AnnotationType = 'foreground' | 'background';


export class PopupLayer extends PlotLayer {
    protected _groups = new Map<string, DecorationGroup>();

    constructor(paraview: ViewContext, width: number, height: number, public readonly type: AnnotationType) {
        super(paraview, width, height);
    }

    protected _createId() {
        return super._createId(`${this.type}-popup`);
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
            this._groups.delete(name);
        } else if (okIfNotExist) {
            return;
        }
        else {
            throw new Error(`group '${name}' does not exist`);
        }
    }

    addPopups() {
        this.addGroup('datapoint-popups', true);
        this.group('datapoint-popups')!.clearChildren();
        // Popups on focus? (one shared check: popup_activation.ts)
        if (this.paraview.paraState.config.chart.isShowPopups && popupsOn(this.paraview.paraState.config, 'onFocus')) {
            this.paraview.paraState.clearPopups();
            this.paraview.paraState.userLineBreaks.splice(0, this.paraview.paraState.userLineBreaks.length)
            const cursor = this.paraview.documentView!.chartLayers!.dataLayer.chartInfo.navMap!.cursor!;
            const datapoints = cursor.datapoints;
            const datapointViews = datapoints.map(datapoint =>
                this._parent.dataLayer.datapointView(datapoint.seriesKey, datapoint.datapointIndex)!) as PlaneDatapointView[];
            let popups: Popup[] = []
            if (cursor.type === 'chord') {
                popups.push(...this.addChordPopups(datapointViews));
            }
            else if (cursor.type === 'sequence') {
                popups.push(...this.addSequencePopups(datapointViews));
            }
            else if (cursor.type === 'series') {
                popups.push(...this.addSeriesPopups(datapointViews));
            }
            else {
                for (let dp of this.paraview.paraState.visitedDatapoints) {
                    const { seriesKey, index } = datapointIdToCursor(dp);
                    const datapointView = this.paraview.documentView!.chartLayers.dataLayer.datapointView(seriesKey, index)!;
                    // With the crosshair on, a datapoint reached by keyboard
                    // gets a crosshair locked to it (whatever its target,
                    // since there's no pointer to follow) instead of a popup
                    if (datapointViews[0].chart instanceof PlanePlotView && this.paraview.paraState.config.crosshair.isShown) {
                        datapointViews[0].chart.makeCrosshairsLocked([datapointView as PlaneDatapointView], true, false)
                    }
                    else {
                        datapointView.addDatapointPopup()
                    }
                }
            }

            for (let popup of popups) {
                // 'focus' is the group the old focusPopups array became
                this.paraview.paraState.popupStore.add('focus', popup);
            }
        }
        // Popups on selection? (one shared check: popup_activation.ts)
        else if (this.paraview.paraState.config.chart.isShowPopups && popupsOn(this.paraview.paraState.config, 'onSelect')) {
            // Start the selection popups afresh each render (the group the
            // old selectPopups array became)
            this.paraview.paraState.popupStore.clear('select');
            for (let dp of this.paraview.paraState.selectedDatapoints) {
                const { seriesKey, index } = datapointIdToCursor(dp);
                const datapointView = this.paraview.documentView!.chartLayers.dataLayer.datapointView(seriesKey, index)!;
                datapointView.addDatapointPopup({ select: true });
            }
        }
        if (this.paraview.paraState.model?.allDatapointAnnotations) {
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
                const seriesKey = this.paraview.paraState.model!.series[annot.seriesIndex].key;
                const dpView = this.paraview.documentView?.chartLayers.dataLayer.datapointViews.filter(d =>
                    d.seriesKey == seriesKey && d.index == annot.datapointIndex)[0]!
                if (!dpView) {
                    break;
                }
                dpView.addDatapointPopup({ focus: true })
            }
        }
        if (this.paraview.paraState.crosshairedDatapoints.size > 0) {
            const crosshairedPoints = Array.from(this.paraview.paraState.crosshairedDatapoints).map(s => this.paraview.paraState.getDatapoint(s));
            const planeChart = this.paraview.documentView?.chartLayers.dataLayer as PlanePlotView;
            planeChart.makeCrosshairsLocked(crosshairedPoints.map(datapoint => planeChart.datapointView(datapoint.seriesKey, datapoint.datapointIndex)! as PlaneDatapointView), true, undefined, false);
        }
        // Each crosshair holds its lines and labels; draw them all
        let crosshairElements = this.paraview.paraState.crosshairStore.all().map(ch => ch.popups).flat()
        // Crosshairs first, then every popup group, in the store's fixed
        // order (hover, focus, select): the order the arrays were drawn in
        for (const popup of [...crosshairElements,
        ...this.paraview.paraState.popupStore.all(),
        ]) {
            if (this.type === 'foreground') {
                if (!popup.parent) {
                    this.group('datapoint-popups')!.append(popup);
                }
            }
            else {
                if (this._groups.has('datapoint-popups')) {
                    this.removeGroup('datapoint-popups', true);
                }
            }
        }
    }

    addChordPopups(datapointViews: PlaneDatapointView[]): Popup[] {
        let text = '';
        for (let dpView of datapointViews) {
            text = text.concat(`${dpView.series.label}: ${this.paraview.documentView!.chartLayers!.dataLayer.chartInfo.summarizer.getDatapointSummary(dpView.datapoint, 'statusBar')}\n`);
        }
        const dpView = datapointViews[0];
        const items = this.paraview.documentView?.chartLayers.dataLayer.chartInfo.popuplegend()!;
        datapointViews[0].popup?.remove();

        if (datapointViews[0].chart instanceof PlanePlotView) {
            const planeChart = datapointViews[0].chart as PlanePlotView;
            // As above: with the crosshair on, the focused datapoint (and, in
            // chord mode, its cousins) gets a locked crosshair, which draws
            // the popup itself
            if (this.paraview.paraState.config.crosshair.isShown) {
                planeChart.makeCrosshairsLocked([datapointViews[0] as PlaneDatapointView], true, true)
                this.paraview.documentView?.chartLayers.backgroundAnnotationLayer.render()!;
                return [];
            }
            else {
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
                popup.classInfo = { 'popup': true };
                this.paraview.documentView?.chartLayers.backgroundAnnotationLayer.render()!;
                return [popup];
            }
        }
        else {
            return [];
        }
    }

    addSequencePopups(datapointViews: PlaneDatapointView[]): Popup[] {
        const firstDPView = datapointViews[0];
        const lastDPView = datapointViews[datapointViews.length - 1];
        let x = (lastDPView.x + firstDPView.x) / 2;
        let y = 0;
        if (datapointViews.length % 2 == 0) {
            const leftDPView = datapointViews[(datapointViews.length / 2) - 1];
            const rightDPView = datapointViews[(datapointViews.length / 2)];
            y = (leftDPView.y + rightDPView.y) / 2;
        }
        else {
            const leftDPView = datapointViews[(datapointViews.length - 1) / 2];
            y = leftDPView.y;
        }
        const seriesAnalysis = this.paraview.paraState.seriesAnalyses[firstDPView.seriesKey]!;
        const index = seriesAnalysis.sequences.findIndex(s => s.start === firstDPView.index && s.end - 1 === lastDPView.index);
        const labels = this.paraview.paraState.model!.series[0].datapoints.map(
            (p) => formatBox(p.facetBox('x')!, this.paraview.paraState.getFormatType('horizTick'))
        );
        const points = this.paraview.paraState.model!.series.find(s => s.key === datapointViews[0].seriesKey)!.datapoints;
        let text = '';
        text = text.concat(`${trendTranslation[seriesAnalysis.sequences[index].slopeInfo.classes[0]]} trend`)
        const changeVal = parseFloat((points[seriesAnalysis.sequences[index].end - 1].facetValueAsNumber("y")!
            - points[seriesAnalysis.sequences[index].start].facetValueAsNumber("y")!).toFixed(4));
        text = text.concat(`\n${changeVal > 0 ? '+' : ''}${changeVal}`);
        text = text.concat(`\n${labels[seriesAnalysis.sequences[index].start]}-${labels[seriesAnalysis.sequences[index].end - 1]}`);
        text = text.concat(`\n${seriesAnalysis.sequences[index].end - seriesAnalysis.sequences[index].start} records`);

        const popup = new Popup(this.paraview,
            {
                text: text,
                x: x,
                y: y,
                id: makeSequenceId(firstDPView.seriesKey, firstDPView.index, lastDPView.index + 1),
                colorIndex: firstDPView.colorIndex,
                margin: 60,
                type: "sequence",
                points: datapointViews
            },
            {});
        popup.classInfo = { 'popup': true };
        return [popup];
    }

    addSeriesPopups(datapointViews: PlaneDatapointView[]): Popup[] {
        const firstDPView = datapointViews[0];
        const lastDPView = datapointViews[datapointViews.length - 1];
        let x = (lastDPView.x + firstDPView.x) / 2;
        let y = 0;
        if (datapointViews.length % 2 == 0) {
            const leftDPView = datapointViews[(datapointViews.length / 2) - 1];
            const rightDPView = datapointViews[(datapointViews.length / 2)];
            y = (leftDPView.y + rightDPView.y) / 2;
        }
        else {
            const leftDPView = datapointViews[(datapointViews.length - 1) / 2];
            y = leftDPView.y;
        }
        const seriesAnalysis = this.paraview.paraState.seriesAnalyses[firstDPView.seriesKey]!;
        const labels = this.paraview.paraState.model!.series[0].datapoints.map(
            (p) => formatBox(p.facetBox('x')!, this.paraview.paraState.getFormatType('horizTick'))
        );
        const points = this.paraview.paraState.model!.series.find(s => s.key === datapointViews[0].seriesKey)!.datapoints;
        let text = '';

        text = text.concat(`${(datapointViews[0].series.getLabel())}`);
        //if (seriesAnalysis?.message == null) {
        //    text = text.concat(`\nNo trend detected`);
        // }
        //else {
        //text = text.concat(`\n${trendTranslation[seriesAnalysis?.message!]} trend`);
        // }
        let changeVal = parseFloat((points[points.length - 1].facetValueAsNumber("y")!
            - points[0].facetValueAsNumber("y")!).toFixed(4));
        text = text.concat(`\n${changeVal > 0 ? '+' : ''}${changeVal}`);
        text = text.concat(`\n${labels[0]}-${labels[points.length - 1]}`);
        text = text.concat(`\n${points.length} records`);

        const popup = new Popup(this.paraview,
            {
                text: text,
                x: x,
                y: y,
                id: this.id,
                colorIndex: firstDPView.colorIndex,
                margin: 60,
                points: datapointViews
            },
            {});
        popup.classInfo = { 'popup': true };
        return [popup];
    }

    renderChildren() {
        this.addPopups();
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