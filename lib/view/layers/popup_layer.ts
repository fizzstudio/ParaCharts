import { ChartType, type Datapoint, DatapointAnnotation, formatBox } from "@fizz/chartsignal-internal";
import { type ViewContext } from '../view_context';
import { datapointIdToCursor, makeDatapointId, makeSequenceId } from "../../state";
import { Container, View } from "../base_view";
import { Popup } from "../popup";
import { trendTranslation } from "../../common";
import { PlanePlotView, PlaneDatapointView } from "./data/chart_type/plane_plot_view";
import { PlotLayer } from "./layer";
// For the type of _pointsKey()'s parameter
import { type DatapointView } from "../data/datapoint";
// The one check of popup.activation (see popup_activation.ts)
import { popupsOn, focusPopupsShown, focusPopupType, focusPopupCarriesAnnotations, navigationPopupNote } from '../popup_activation';
// Who owns a popup, and what a persistent popup is
import { type PopupOwner, POPUP_OWNERS } from '../../state/popup_store';
// Spreading several popups around one point
import { assignSides, byPriority, type PopupSide } from '../popup_sides';
import { type PersistentPopup, type PopupSource, annotationPopupId } from '../../state/persistent_popups';
// Which side of its point a popup opens toward (Popup's arrowPosition)
import { type CardinalDirection } from '../../config/config_types';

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
        const paraState = this.paraview.paraState;
        // Each step below writes only its own owner's group in the popup
        // store (and in the crosshair store), so no step can remove another
        // step's popups, or the pointer's. Which code owns which group, and
        // why each group has only one writer: popup_store.ts.

        // The keyboard's popups? Popups on, focus one of their triggers,
        // and, under 'all', the keyboard the input in use (the last input
        // wins: popup_activation.ts)
        if (focusPopupsShown(paraState.config, paraState.activeInput)) {
            // (This step used to empty the user's line breaks,
            // userLineBreaks, on every render under 'onFocus', so they
            // vanished on the next render. Sam: a bug; removed.)
            const cursor = this.paraview.documentView!.chartLayers!.dataLayer.chartInfo.navMap!.cursor!;
            const datapoints = cursor.datapoints;
            const datapointViews = datapoints.map(datapoint =>
                this._parent.dataLayer.datapointView(datapoint.seriesKey, datapoint.datapointIndex)!) as PlaneDatapointView[];
            const visitedViews = [...paraState.visitedDatapoints].map(dp => {
                const { seriesKey, index } = datapointIdToCursor(dp);
                return this._parent.dataLayer.datapointView(seriesKey, index)!;
            });
            // Popups for the cursor's chord, sequence, or series, or for each
            // visited point? (Not always the cursor's: focusPopupType()
            // explains.) Not part of the key below, which already has all
            // it's worked out from.
            const popupType = this._focusPopupType(cursor);
            // Built again only when something they show has changed (the
            // cursor, the visited points or where they are, a setting), not
            // on every render: chord popups are slow to build. See
            // PopupStore.rebuild() and _layoutKey() below.
            const key = [
                ...this._layoutKey(),
                cursor.type,
                ...this._pointsKey(datapointViews),
                // Where the cursor's points end and the visited ones begin,
                // so the same points split differently aren't the same key
                datapointViews.length,
                ...this._pointsKey(visitedViews),
                // Under 'all', a selected point's keyboard popup is left out
                // (its selection popup shows), so selecting or deselecting
                // a visited point builds them again
                [...paraState.selectedDatapoints].join(' '),
                // A visited point's popup carries its unselected
                // annotations' text, so adding, editing, selecting, or
                // deselecting one builds them again (undefined for a point
                // with none)
                ...visitedViews.map(view =>
                    navigationPopupNote(this._annotationsAt(view), paraState._selectedAnnotations)),
            ];
            paraState.popupStore.rebuild('focus', key, () => {
                // The keyboard's crosshair is built with its popups, so it's
                // cleared with them (and only it: the pointer's stays)
                paraState.crosshairStore.clear('focus');
                let popups: Popup[] = []
                if (popupType === 'chord') {
                    popups.push(...this.addChordPopups(datapointViews));
                }
                else if (popupType === 'sequence') {
                    popups.push(...this.addSequencePopups(datapointViews));
                }
                else if (popupType === 'series') {
                    popups.push(...this.addSeriesPopups(datapointViews));
                }
                else {
                    for (const datapointView of visitedViews) {
                        // With the crosshair on, a datapoint reached by
                        // keyboard gets a crosshair locked to it (whatever
                        // its target, since there's no pointer to follow)
                        // instead of a popup
                        // The point's popup, the crosshair's or its own,
                        // shows its value, then the text of each annotation
                        // on it that isn't selected, so there's one popup,
                        // not one for the value and another for the
                        // annotation. A selected annotation's text is left
                        // out: its own popup (a persistent popup, below)
                        // already shows it beside this one.
                        const note = navigationPopupNote(this._annotationsAt(datapointView), paraState._selectedAnnotations);
                        // The visited point's own chart, not the cursor's
                        // first point's: visiting through the API (as a
                        // press on a SparkBraille cell does) leaves the
                        // cursor where it is, and at the top level it has no
                        // points (datapointViews is empty)
                        if (datapointView.chart instanceof PlanePlotView && paraState.config.crosshair.isShown) {
                            datapointView.chart.makeCrosshairsLocked([datapointView as PlaneDatapointView], 'focus', false, true, note)
                        }
                        else {
                            // A single point's popup is the keyboard's too
                            // (it went in the hover list before, so hovering
                            // could remove it)
                            datapointView.addDatapointPopup({ owner: 'focus', note })
                        }
                    }
                }
                for (let popup of popups) {
                    paraState.popupStore.add('focus', popup);
                }
            });
        }
        else {
            // Not showing (the pointer is in use under 'all', or focus isn't
            // a trigger): none of the keyboard's popups or its crosshair.
            // Clearing also forgets the rebuild key, so they're built
            // afresh when they show again.
            paraState.popupStore.clear('focus');
            paraState.crosshairStore.clear('focus');
        }
        // Popups on selection? (one shared check: popup_activation.ts)
        // Its own `if`, not `else if` after the keyboard's step: under
        // 'all', both run. With any one trigger, only one of them can.
        if (paraState.config.chart.isShowPopups && popupsOn(paraState.config, 'onSelect')) {
            const selectedViews = [...paraState.selectedDatapoints].map(dp => {
                const { seriesKey, index } = datapointIdToCursor(dp);
                return this.paraview.documentView!.chartLayers.dataLayer.datapointView(seriesKey, index)!;
            });
            // Selection popups stay up while the selection does, so they're
            // built again only when the selection (or where it is, or a
            // setting) changes, not on every render
            const key = [...this._layoutKey(), ...this._pointsKey(selectedViews)];
            paraState.popupStore.rebuild('select', key, () => {
                for (const datapointView of selectedViews) {
                    datapointView.addDatapointPopup({ owner: 'select' });
                }
            });
        }
        // Selected annotations' popups are persistent popups: they stay up
        // whatever the pointer or keyboard does, and are built again only
        // when something about them changes. The selection is changed in
        // several places (the Annotations tab, ParaState, AnnotationLayer)
        // by changing _selectedAnnotations directly, so rather than each of
        // them adding and removing persistent popups, they're matched to
        // the selection here, once per render. Their ids start with
        // 'annotation:', which keeps them apart from other persistent
        // popups. Each shows only the annotation's own text, as its whole
        // text (not as a note after the datapoint's value or the sequence's
        // trend, as unselected annotation popups below do): the user chose
        // this annotation, so it's what they want to see, and the value is
        // a hover or keystroke away. Not the same content as the point's
        // value popup, so hovering or visiting the point shows both, side
        // by side (popup_sides.ts).
        const model = paraState.model;
        const selectedPopups: PersistentPopup[] = [];
        const unselectedSequences = [];
        for (const annot of model?.allDatapointAnnotations ?? []) {
            if (annot.relationship !== 'marker') {
                continue;
            }
            if (paraState._selectedAnnotations.includes(annot.id)) {
                selectedPopups.push({
                    id: annotationPopupId(annot.id),
                    target: {
                        kind: 'datapoint',
                        datapointId: makeDatapointId(model!.seriesKeys[annot.seriesIndex], annot.datapointIndex),
                    },
                    text: annot.text,
                });
            }
        }
        for (const sequence of model?.allSequenceAnnotations ?? []) {
            if (paraState._selectedAnnotations.includes(sequence.id)) {
                selectedPopups.push({
                    id: annotationPopupId(sequence.id),
                    target: {
                        kind: 'sequence', seriesKey: model!.seriesKeys[sequence.seriesIndex],
                        start: sequence.startIndex, end: sequence.endIndex,
                    },
                    text: sequence.text,
                });
            }
            else {
                unselectedSequences.push(sequence);
            }
        }
        // The prefix every annotationPopupId() starts with
        paraState.syncPersistentPopups(annotationPopupId(''), selectedPopups);

        // The other annotations' popups: rebuilt on every render (they're
        // quick to build), replacing last render's, so they can't stack
        paraState.popupStore.clear('annotation');
        if (this.paraview.paraState.model?.allDatapointAnnotations) {
            // Only the unselected annotations on visited points now: the
            // selected ones are persistent popups (above). (This started
            // with a copy of the selected ones before.) And only where the
            // keyboard's popup for the point (its own, or its crosshair's)
            // doesn't already carry their text
            // (_focusPopupCarriesAnnotations()); where it doesn't (popups
            // off, hover or selection popups only, a chord, sequence, or
            // series cursor), the annotation gets a popup of its own, with
            // the value too.
            const navCursor = this._parent.dataLayer.chartInfo.navMap?.cursor;
            const annots: DatapointAnnotation[] = [];
            for (let dp of this.paraview.paraState.visitedDatapoints) {
                let cursor = datapointIdToCursor(dp)
                let dpView = this.paraview.documentView!.chartLayers.dataLayer.datapointView(cursor.seriesKey, cursor.index)
                if (dpView && navCursor && this._focusPopupCarriesAnnotations(this._focusPopupType(navCursor), dpView)) {
                    continue;
                }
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
                    // Skip an annotation whose datapoint isn't drawn, and go
                    // on to the next. (This was `break`, which stopped at
                    // the first such annotation, so none after it got a
                    // popup.)
                    continue;
                }
                // With the annotation's text, and the annotation's id, so
                // two annotations on one point each get a popup (with the
                // datapoint's id, the second would replace the first). On a
                // series' last point it opens to the left (_annotationArrow()).
                dpView.addDatapointPopup({
                    owner: 'annotation', id: annotationPopupId(annot.id), note: annot.text,
                    arrowPosition: this._annotationArrow(seriesKey, annot.datapointIndex, this.paraview.paraState.type),
                });
            }
        }
        // Sequence annotations' popups, one per sequence annotation. Moved
        // here from AnnotationLayer.addSequences(), which draws their
        // overlays: overlays come from the annotation layer, popups from
        // this one, and the 'annotation' group then has only this writer.
        // A selected one's is a persistent popup (above), so it isn't
        // included in unselectedSequences.
        for (const sequence of unselectedSequences) {
            const seriesKey = paraState.model!.seriesKeys[sequence.seriesIndex];
            // Its first and last datapoints, as AnnotationLayer finds them
            const ends = [sequence.startIndex, sequence.endIndex - 1].map(index =>
                this._parent.dataLayer.datapointView(seriesKey, index)!) as PlaneDatapointView[];
            // With the annotation's text and id, as for datapoints above
            for (const popup of this.addSequencePopups(ends, { id: annotationPopupId(sequence.id), note: sequence.text })) {
                paraState.popupStore.add('annotation', popup);
            }
        }
        // Persistent popups, built from the descriptions ParaState keeps
        // (persistent_popups.ts), and built again only when those, the
        // layout, or where their points are change. Not shown while their
        // conditions don't hold; shownPersistentPopups leaves those out,
        // and they come back when they hold again.
        const persistent = paraState.shownPersistentPopups;
        // Each one's datapoint views: its datapoint, or its sequence's
        // first and last (as for sequence annotations above)
        const persistentViews = persistent.map(popup => {
            const target = popup.target;
            if (target.kind === 'datapoint') {
                const { seriesKey, index } = datapointIdToCursor(target.datapointId);
                return [this._parent.dataLayer.datapointView(seriesKey, index)];
            }
            return [target.start, target.end - 1].map(index =>
                this._parent.dataLayer.datapointView(target.seriesKey, index));
        });
        paraState.popupStore.rebuild('persistent',
            [...this._layoutKey(), ...this._pointsKey(persistentViews.flat())],
            () => {
                persistent.forEach((popup, i) => {
                    const views = persistentViews[i];
                    // A point that isn't drawn (a hidden series, say): skip
                    // it, keeping the description for when it's drawn again
                    if (views.some(view => !view)) {
                        return;
                    }
                    // A selected annotation's popup (its id starts with
                    // the annotation prefix): its text is the annotation's
                    const isAnnotation = popup.id.startsWith(annotationPopupId(''));
                    if (popup.target.kind === 'datapoint') {
                        // A selected annotation's opens to the left on a
                        // series' last point, as unselected ones do
                        const arrowPosition = isAnnotation
                            ? this._annotationArrow(views[0]!.seriesKey, views[0]!.index, this.paraview.paraState.type)
                            : undefined;
                        views[0]!.addDatapointPopup({
                            owner: 'persistent', id: popup.id, text: popup.text, note: popup.note,
                            arrowPosition, hasAnnotation: isAnnotation,
                        });
                    }
                    else {
                        const built = this.addSequencePopups(views as PlaneDatapointView[], {
                            owner: 'persistent', id: popup.id, text: popup.text, note: popup.note,
                            hasAnnotation: isAnnotation,
                        });
                        for (const sequencePopup of built) {
                            paraState.popupStore.add('persistent', sequencePopup);
                        }
                    }
                });
            });
        // Several popups on one point: spread them around it, so they don't
        // cover each other (popup_sides.ts). Only once, in the foreground
        // layer, which is the one that draws them.
        if (this.type === 'foreground') {
            this._placeAroundPoints();
        }
        // Each crosshair holds its lines and labels; draw them all
        let crosshairElements = this.paraview.paraState.crosshairStore.all().map(ch => ch.popups).flat()
        // Crosshairs first, then every popup group, in the store's fixed
        // order (POPUP_OWNERS in popup_store.ts: later groups on top). A
        // popup kept from last render (by rebuild()) was taken off the
        // group by clearChildren() above, which leaves it with no parent,
        // so it's appended again here like a new one.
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

    /**
     * Spread the popups that share a datapoint around it: the most
     * immediate keeps its place, and each of the others takes the next
     * free side that fits (popup_sides.ts). Runs on every render, since
     * which popups share a point changes as the user moves around; each
     * popup is first put back where it was built, so one moved aside for a
     * popup that's gone returns to its own place.
     */
    protected _placeAroundPoints() {
        const store = this.paraview.paraState.popupStore;
        // Each datapoint's popups, with their owners. Only popups that say
        // which datapoint they're on (`source`): tooltips, tick labels, and
        // chord and series popups are left as they are.
        const byPoint = new Map<string, { popup: Popup; owner: PopupOwner }[]>();
        for (const owner of POPUP_OWNERS) {
            for (const popup of store.get(owner)) {
                popup.resetPlacement();
                const target = popup.source?.target;
                if (target?.kind !== 'datapoint') {
                    continue;
                }
                const onPoint = byPoint.get(target.datapointId) ?? [];
                onPoint.push({ popup, owner });
                byPoint.set(target.datapointId, onPoint);
            }
        }
        for (const onPoint of byPoint.values()) {
            if (onPoint.length < 2) {
                continue;
            }
            const ordered = byPriority(onPoint, item => item.owner);
            // The first popup's own side is wherever Popup built it:
            // above, or, since the develop merge, beside the point when it
            // was built with arrowPosition 'east' or 'west' (an annotation
            // on a series' last point, say). It keeps that side; the others
            // take the free ones.
            const sides = assignSides(ordered[0].popup.side,
                ordered.map(({ popup }) => (side: PopupSide) => popup.fitsAt(side)));
            // The first keeps its place; a popup with no side (null) stays
            // where it was built
            sides.forEach((side, i) => {
                if (i > 0 && side) {
                    ordered[i].popup.placeAt(side);
                }
            });
        }
    }

    /** The datapoint annotations on a datapoint, selected or not */
    protected _annotationsAt(view: DatapointView): DatapointAnnotation[] {
        const model = this.paraview.paraState.model;
        return (model?.allDatapointAnnotations ?? []).filter(annot =>
            model!.seriesKeys[annot.seriesIndex] === view.seriesKey
            && annot.datapointIndex === view.index) as DatapointAnnotation[];
    }

    /** Which kind of keyboard popup shows with the cursor here (focusPopupType()) */
    protected _focusPopupType(cursor: { type: string, datapoints: Datapoint[] }): string {
        return focusPopupType(
            cursor.type,
            cursor.datapoints.map(dp => makeDatapointId(dp.seriesKey, dp.datapointIndex)),
            this.paraview.paraState.visitedDatapoints);
    }

    /**
     * Whether the keyboard's popup for a visited point carries its
     * unselected annotations' text (focusPopupCarriesAnnotations(), whose
     * conditions match the single-point branch of addPopups()'s keyboard
     * step); where it doesn't, they get popups of their own
     */
    protected _focusPopupCarriesAnnotations(popupType: string, view: DatapointView): boolean {
        const paraState = this.paraview.paraState;
        return focusPopupCarriesAnnotations(paraState.config, paraState.activeInput, {
            cursorType: popupType,
            isSelected: paraState.isSelected(view.seriesKey, view.index),
        });
    }

    /**
     * Where an annotation's popup on this point opens: to the left of a
     * series' last point ('east', its arrow pointing right), where a popup
     * above would run past the end of the plot; otherwise left to Popup.
     * (Sam's rule, from develop; for selected and unselected annotations.)
     */
    protected _annotationArrow(seriesKey: string, index: number, type: ChartType): CardinalDirection | undefined {
        const series = this.paraview.paraState.model!.atKey(seriesKey);
        return series && index === series.length - 1 && (type !== 'bar') ? 'east' : undefined;
    }

    /**
     * What every kept popup depends on, whatever its points: for a rebuild()
     * key. The config is immutable (each setting change makes a new
     * object), so it stands for every setting at once; dark mode isn't in
     * the config; the data layer is made anew when the chart is laid out
     * again, which makes new datapoint views.
     */
    protected _layoutKey(): unknown[] {
        return [
            this.paraview.paraState.config,
            this.paraview.paraState.darkMode,
            this._parent.dataLayer,
            // Kept popups leave out what a persistent popup already shows,
            // so they're built again when the persistent popups change: to
            // leave out a new one's content, or bring back a removed one's.
            // (A new object on every change; see ParaState.)
            this.paraview.paraState.persistentPopupsVersion,
        ];
    }

    /**
     * Each point's id and where it is, for a rebuild() key: a point that
     * moves (animation, resizing, zooming) needs its popup built again in
     * its new place.
     */
    protected _pointsKey(views: (DatapointView | undefined)[]): unknown[] {
        // `?.`: a point with no view gives undefined, which is still a fine
        // key item
        return views.flatMap(view => [view?.id, view?.x, view?.y]);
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
                // The keyboard's crosshair and chord popup
                planeChart.makeCrosshairsLocked([datapointViews[0] as PlaneDatapointView], 'focus', true)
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

    /**
     * A sequence's popup: its trend, change, range, and number of records,
     * or `options.text` instead, then `options.note` (an annotation's
     * text) on a line of its own. `options.id` replaces the sequence's own id
     * (persistent popups have their own). Returns no popup when a
     * persistent popup with the same content shows, unless this one is the
     * persistent one (`options.owner`), so the same thing isn't drawn twice.
     */
    addSequencePopups(
        datapointViews: PlaneDatapointView[],
        options: { text?: string; id?: string; owner?: PopupOwner; note?: string; hasAnnotation?: boolean } = {},
    ): Popup[] {
        const firstDPView = datapointViews[0];
        const lastDPView = datapointViews[datapointViews.length - 1];
        let x = 0;
        let y = 0;
        let arrowPosition: CardinalDirection | undefined = undefined;
        if (this.paraview.paraState.type == 'bar') {
            x = (lastDPView.x + lastDPView.width + firstDPView.x + firstDPView.width) / 2;
            if (datapointViews.length % 2 == 0) {
                const leftDPView = datapointViews[(datapointViews.length / 2) - 1];
                const rightDPView = datapointViews[(datapointViews.length / 2)];
                y = (leftDPView.y + rightDPView.y) / 2;
            }
            else {
                const leftDPView = datapointViews[(datapointViews.length - 1) / 2];
                y = leftDPView.y;
            }
            arrowPosition = 'west';
        }
        else {
            x = (lastDPView.x + firstDPView.x) / 2;
            if (datapointViews.length % 2 == 0) {
                const leftDPView = datapointViews[(datapointViews.length / 2) - 1];
                const rightDPView = datapointViews[(datapointViews.length / 2)];
                y = (leftDPView.y + rightDPView.y) / 2;
            }
            else {
                const leftDPView = datapointViews[(datapointViews.length - 1) / 2];
                y = leftDPView.y;
            }
        }
        // What this popup shows, for persistent popups: the sequence, and
        // its text only if the caller gave one
        const source: PopupSource = {
            target: {
                kind: 'sequence', seriesKey: firstDPView.seriesKey,
                start: firstDPView.index, end: lastDPView.index + 1,
            },
            text: options.text,
            note: options.note,
        };
        if (options.owner !== 'persistent' && this.paraview.paraState.isShownPersistent(source)) {
            return [];
        }
        const seriesAnalysis = this.paraview.paraState.seriesAnalyses[firstDPView.seriesKey]!;
        const index = seriesAnalysis.sequences.findIndex(s => s.start === firstDPView.index && s.end - 1 === lastDPView.index);
        // Not one of the series' sequences (a persistent popup's sequence,
        // say, given by start and end), so there's no trend to describe
        // unless the caller gave the text. (Before, the lines below would
        // have read sequences[-1], which is undefined, and thrown.)
        if (index === -1 && options.text === undefined) {
            return [];
        }
        const labels = this.paraview.paraState.model!.series[0].datapoints.map(
            (p) => formatBox(p.facetBox('x')!, this.paraview.paraState.getFormatType('horizTick'))
        );
        const points = this.paraview.paraState.model!.series.find(s => s.key === datapointViews[0].seriesKey)!.datapoints;
        let text = '';
        // The usual text, built only when the caller didn't give one
        if (options.text === undefined) {
            text = text.concat(`${trendTranslation[seriesAnalysis.sequences[index].slopeInfo.classes[0]]} trend`)
            const changeVal = parseFloat((points[seriesAnalysis.sequences[index].end - 1].facetValueAsNumber("y")!
                - points[seriesAnalysis.sequences[index].start].facetValueAsNumber("y")!).toFixed(4));
            text = text.concat(`\n${changeVal > 0 ? '+' : ''}${changeVal}`);
            text = text.concat(`\n${labels[seriesAnalysis.sequences[index].start]}-${labels[seriesAnalysis.sequences[index].end - 1]}`);
            text = text.concat(`\n${seriesAnalysis.sequences[index].end - seriesAnalysis.sequences[index].start} records`);
        }
        else {
            text = options.text;
        }
        if (options.note) {
            text = text.concat(`\n${options.note}`);
        }

        const popup = new Popup(this.paraview,
            {
                text: text,
                x: x,
                y: y,
                id: options.id ?? makeSequenceId(firstDPView.seriesKey, firstDPView.index, lastDPView.index + 1),
                colorIndex: firstDPView.colorIndex,
                margin: 60,
                type: "sequence",
                points: datapointViews,
                arrowPosition,
                // Dashed outline: it is, or shows, an annotation (a note
                // is an annotation's text)
                hasAnnotation: options.hasAnnotation || !!options.note,
            },
            {});
        popup.classInfo = { 'popup': true };
        // So it can be made persistent (ParaState.persist())
        popup.source = source;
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