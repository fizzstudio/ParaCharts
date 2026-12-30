
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetSettings, resetViews } from './dialog_reset';

import * as ui from '../../ui';

import { html, css, svg, TemplateResult } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { Threshold } from '../../view/layers/annotation/threshold';
import { type ParaState } from '../../state';
import { type MessageValues } from '../../l10n/l10n';
import { listenForPageNotices } from '../../common/page_notices';

// Each threshold's own settings. The others here are for the regions between
// them, so these are in a view of their own.
const LINE_PATTERN = 'marker.linePattern';
const PLAY_NAME = 'marker.playName';
const LINES_VIEW = 'controlPanel.tabs.chart.marker.lines';

/**
 * @public
 */
@customElement('para-marker-settings-dialog')
export class MarkerSettingsDialog extends SettingControlContainer {

    protected _dialogRef = createRef<ui.Dialog>();
    protected settingGroupLabels: TemplateResult[] = []
    protected numSettings = 2;
    tempMarkerIndex: number | undefined = undefined;
    static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    .marker-lines {
      display: grid;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }
    .marker-value input {
      width: 6em;
    }
  `];

    createDialogContent() {
        // CLEARED FIRST (found in review, 2026-12-20): this used to push the
        // empty-state label and return before clearing, so every
        // 'docView created' notice (one per data load, from any chart on the
        // page) added another "No current markers" label, all shown at once;
        // and a chart going from markers to none kept its old group labels
        // too. Now the labels are always rebuilt from scratch: exactly one
        // empty-state label, or one group label per marker.
        this.settingGroupLabels = [];
        // Also called after a threshold is dragged: its value here is new
        this.requestUpdate();
        if (!this._paraState.thresholds.length) {
            this.settingGroupLabels.push(html`${this._globalState.l10n.localize('cpanel.tabs.chart.marker_dialog.no_markers')}`)
            return;
        }
        for (const { annotID } of this._paraState.thresholds) {
            this._paraState.settingControls.insert(LINE_PATTERN, { instanceID: annotID });
            this._paraState.settingControls.insert(PLAY_NAME, { instanceID: annotID });
        }
        if (['line', 'stepline'].includes(this._paraState.type)) {
            this.numSettings = 4;
        }
        const sortedHorizThresholds = this._paraState.thresholds.filter(t => t.orientation == 'horiz').sort((a, b) => b.align - a.align);
        const sortedVertThresholds = this._paraState.thresholds.filter(t => t.orientation == 'vert').sort((a, b) => a.align - b.align);
        const getLabel = (t: Threshold) => {
            return t.text ? `${t.text}: ${t.align}` : t.align;
        }
        // Where a group's points are among the markers. A chart with both kinds
        // of marker has both parts ("Above 10. Left of 5"). A marker's value is
        // a string, so that a message doesn't round it.
        const text = (name: string, values: MessageValues) =>
            this._globalState.l10n.message(`cpanel.tabs.chart.marker_dialog.${name}`, values);
        const one = (name: 'above' | 'below' | 'left' | 'right', t: Threshold) =>
            text(name, { marker: String(getLabel(t)) });
        const between = (lower: Threshold, upper: Threshold) =>
            text('between', { lower: String(getLabel(lower)), upper: String(getLabel(upper)) });
        const betweenSides = (left: Threshold, right: Threshold) =>
            text('between_sides', { left: String(getLabel(left)), right: String(getLabel(right)) });
        const both = (height: string, side: string) => text('both', { height, side });
        const addGroupLabel = (labelText: string) => {
            this.settingGroupLabels.push(html`<div style="font-weight: bold">${labelText}</div>`);
        }
        const addSettingControls = (id: string) => {
            this._paraState.settingControls.insert('marker.isChangeThresholdHighlightColor', { instanceID: id });
            this._paraState.settingControls.insert('marker.highlightColor', { instanceID: id });
            if (['line', 'stepline'].includes(this._paraState.type)) {
                this._paraState.settingControls.insert('marker.isMakeThresholdHighlightDashed', { instanceID: id });
                this._paraState.settingControls.insert('marker.highlightUnderLine', { instanceID: id });
            }
        }
        if (sortedHorizThresholds.length > 0 && sortedVertThresholds.length == 0) {
            //Only horizontal thresholds
            for (let i = 0; i < sortedHorizThresholds.length; i++) {
                const threshold = sortedHorizThresholds[i];
                const id = `threshold-${i}`;
                if (i == 0) {
                    addGroupLabel(one('above', threshold));
                }
                else {
                    const prevThreshold = sortedHorizThresholds[i - 1];
                    addGroupLabel(between(threshold, prevThreshold));
                }
                addSettingControls(id);
            }
            const nextId = `threshold-${this._paraState.thresholds.length}`;
            addGroupLabel(one('below', sortedHorizThresholds.at(-1)!));
            addSettingControls(nextId);
        }
        else if (sortedHorizThresholds.length == 0 && sortedVertThresholds.length > 0) {
            //Only vertical thresholds
            for (let i = 0; i < sortedVertThresholds.length; i++) {
                const threshold = sortedVertThresholds[i];
                const id = `threshold-${i}`;
                if (i == 0) {
                    addGroupLabel(one('left', threshold));
                }
                else {
                    const prevThreshold = sortedVertThresholds[i - 1];
                    addGroupLabel(betweenSides(prevThreshold, threshold));
                }
                addSettingControls(id);
            }
            const nextId = `threshold-${this._paraState.thresholds.length}`;
            addGroupLabel(one('right', sortedVertThresholds.at(-1)!));
            addSettingControls(nextId);
        }
        else {
            //Horizontal and vertical thresholds
            for (let i = 0; i < sortedHorizThresholds.length + 1; i++) {
                for (let j = 0; j < sortedVertThresholds.length + 1; j++) {
                    const id = `threshold-${j + i * (sortedVertThresholds.length + 1)}`
                    if (i < sortedHorizThresholds.length && j < sortedVertThresholds.length) {
                        const horizThreshold = sortedHorizThresholds[i];
                        const vertThreshold = sortedVertThresholds[j];
                        if (i == 0 && j == 0) {
                            addGroupLabel(both(one('above', horizThreshold), one('left', vertThreshold)));
                        }
                        else if (i == 0) {
                            const prevVertThreshold = sortedVertThresholds[j - 1];
                            addGroupLabel(both(one('above', horizThreshold), betweenSides(prevVertThreshold, vertThreshold)));
                        }
                        else if (j == 0) {
                            const prevHorizThreshold = sortedHorizThresholds[i - 1];
                            addGroupLabel(both(between(horizThreshold, prevHorizThreshold), one('left', vertThreshold)));
                        }
                        else {
                            const prevVertThreshold = sortedVertThresholds[j - 1];
                            const prevHorizThreshold = sortedHorizThresholds[i - 1];
                            addGroupLabel(both(between(horizThreshold, prevHorizThreshold), betweenSides(prevVertThreshold, vertThreshold)));
                        }
                    }
                    else if (i == sortedHorizThresholds.length && j == sortedVertThresholds.length) {
                        const horizThreshold = sortedHorizThresholds[i - 1];
                        const vertThreshold = sortedVertThresholds[j - 1];
                        addGroupLabel(both(one('below', horizThreshold), one('right', vertThreshold)));
                    }
                    else if (i == sortedHorizThresholds.length) {
                        const horizThreshold = sortedHorizThresholds[i - 1];
                        const vertThreshold = sortedVertThresholds[j];
                        if (j == 0) {
                            addGroupLabel(both(one('below', horizThreshold), one('left', vertThreshold)));
                        }
                        else {
                            const prevVertThreshold = sortedVertThresholds[j - 1];
                            addGroupLabel(both(one('below', horizThreshold), betweenSides(prevVertThreshold, vertThreshold)));
                        }
                    }
                    else if (j == sortedVertThresholds.length) {
                        const horizThreshold = sortedHorizThresholds[i];
                        const vertThreshold = sortedVertThresholds[j - 1];
                        if (i == 0) {
                            addGroupLabel(both(one('above', horizThreshold), one('right', vertThreshold)));
                        }
                        else {
                            const prevHorizThreshold = sortedHorizThresholds[i - 1];
                            addGroupLabel(both(between(horizThreshold, prevHorizThreshold), one('right', vertThreshold)));
                        }
                    }
                    addSettingControls(id)
                }
            }
        }
    }

    // This dialog's controls, registered by whatever renders it, before it
    // renders (SettingControlContainer explains why). Each marker region's
    // own controls are inserted later, as the chart is drawn
    // (createDialogContent()).
    static registerControls(paraState: ParaState) {
        paraState.settingControls.insert('controlPanel.isShowAllAnnotations');
    }

    // LISTENER LEAK, FIXED: this dialog used to add a `document` listener in
    // connectedCallback() and never remove it. A dialog taken off the page
    // kept listening (and stayed in memory with its chart's state); one put
    // back listened twice and built its content twice per notice. Now the
    // listener is kept here, stopped in disconnectedCallback(), and stopped
    // before listening again (lib/common/page_notices.ts explains).
    //
    // It still listens on `document`, so it still hears EVERY chart's
    // 'docView created', not just its own chart's, and rebuilds its own
    // chart's marker controls each time. That's kept as it was: charts on
    // one page may be meant to react to each other (a planned, deliberate
    // way: _ignore/ai/claude/chart-coordination-plan.md).
    protected _stopPageNotices?: () => void;

    connectedCallback() {
        super.connectedCallback();
        this._stopPageNotices?.();
        this._stopPageNotices = listenForPageNotices(detail => {
            if (detail.key === 'docView created') {
                this.createDialogContent()
            }
        });
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        // Off the page: stop listening (the leak fixed above)
        this._stopPageNotices?.();
        this._stopPageNotices = undefined;
    }

    /**
     * Each threshold's value and line pattern, and if that's Morse code, when
     * it plays its name. Not shown for one region alone, opened by clicking it.
     */
    protected _renderLines() {
        if (this.tempMarkerIndex !== undefined || !this._paraState.thresholds.length) return '';
        const { l10n } = this._globalState;
        const text = 'cpanel.tabs.chart.marker_dialog.';
        const control = (key: string, label: string, { annotID, name }: Threshold, options = {}) =>
            this._paraState.settingControls.info(`${key}::${annotID}`)?.render({
                labelText: l10n.message(`${text}${label}`, { marker: name }), ...options,
            });
        // A vertical one has nothing above or below it
        const sides = {
            options: [l10n.localizeChoice('while on the better side'), l10n.localizeChoice('when crossed'), l10n.localize(`${text}while_right`), l10n.localize(`${text}while_left`)],
        };
        // A new pattern can show or hide the choice after it
        return html`
            <div class="marker-lines" @select=${() => this.requestUpdate()}>
                ${this._paraState.thresholds.map(threshold => [
                    this._renderValue(threshold),
                    control(LINE_PATTERN, 'line_pattern_of', threshold),
                    threshold.linePattern === 'morse'
                        ? control(PLAY_NAME, 'play_name_of', threshold, threshold.orientation === 'vert' ? sides : {}) : '',
                ])}
            </div>`;
    }

    /**
     * A threshold's value, in the data's own numbers: the way to move it
     * without dragging, from the keyboard or with a screen reader, and to an
     * exact value. On an axis of categories, such as years, it's a list of
     * them, since it can only be at one.
     *
     * It isn't a setting: the value is part of the chart's annotations, so
     * "Reset to Defaults" puts it back separately (_resetToDefaults()).
     */
    protected _renderValue(threshold: Threshold) {
        const range = threshold.valueRange;
        const choices = threshold.valueChoices;
        if (!range && !choices.length) return '';
        // An author's value can be one that isn't a category
        const values = [...new Set([...choices, threshold.align])].sort((a, b) => a - b);
        // live(): a value that isn't accepted as typed (too high, or not a
        // category) shows as what it became, even if that's what it was.
        // Selecting its text is a `select` event too, and the list around it
        // would draw it again, losing what's being typed; so that stops here.
        return html`
            <label class="marker-value" @select=${(e: Event) => e.stopPropagation()}>
                ${this._globalState.l10n.message('cpanel.tabs.chart.marker_dialog.value_of', { marker: threshold.name })}
                ${range ? html`
                    <input type="number" min=${range.min} max=${range.max} step=${range.step}
                        .value=${live(String(threshold.align))}
                        @change=${(e: Event) => this._setValue(threshold, (e.target as HTMLInputElement).valueAsNumber)}>`
                    : html`
                    <select @change=${(e: Event) => this._setValue(threshold, Number((e.target as HTMLSelectElement).value))}>
                        ${values.map(value => html`<option value=${value} .selected=${live(value === threshold.align)}>${value}</option>`)}
                    </select>`}
            </label>`;
    }

    /** Move a threshold to the value typed or chosen. An empty field changes nothing, and shows the value again. */
    protected _setValue(threshold: Threshold, value: number) {
        threshold.moveTo(value);
        // The regions are named by their thresholds' values ("Above Target: 32")
        this.createDialogContent();
    }

    render() {
        const showAllAnnotationsInfo = this._paraState.settingControls.info('controlPanel.isShowAllAnnotations');
        if (!showAllAnnotationsInfo) {
            throw new Error('Missing setting control for controlPanel.isShowAllAnnotations');
        }
        const showAllAnnotationsControl = showAllAnnotationsInfo.render();
        const vertLength = this._paraState.thresholds.filter(t => t.orientation == 'horiz').length;
        const horizLength = this._paraState.thresholds.filter(t => t.orientation == 'vert').length;
        // NO MARKERS, NO MARKER CONTROLS (found in review, 2026-12-20): each
        // marker's controls are inserted per marker (createDialogContent()),
        // and the setting controls can't be removed, so after data with
        // markers is replaced by data without, the old markers' controls are
        // still registered in this view. With no markers, only the
        // empty-state label is shown, not them.
        let content = this._paraState.thresholds.length
            ? this._paraState.settingControls.getContent('controlPanel.tabs.chart.marker.dialog')
            : [];
        for (let i = 0; i < this.settingGroupLabels.length; i++) {
            const label = this.settingGroupLabels[i];
            const index = i * ((content.length - i) / this.settingGroupLabels.length) + i;
            content.splice(index, 0, label);
        }
        if (this.tempMarkerIndex !== undefined) {
            content = content.slice(this.tempMarkerIndex * (this.numSettings + 1), this.tempMarkerIndex * (this.numSettings + 1) + this.numSettings + 1);
        }
        // If either dimension is zero, fall back to the original linear layout.
        const rows = Math.max(0, vertLength) + 1;
        const cols = Math.max(0, horizLength) + 1;
        if (vertLength === 0 || horizLength === 0) {
            return html`
            <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
            <fizz-dialog
                ${ref(this._dialogRef)}
                .closeLabel=${this._closeText}
                heading=${this._globalState.l10n.localize('cpanel.tabs.chart.marker_dialog.title')}
                .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this._okText }]}
            >
                <div style="margin-bottom:1rem">${showAllAnnotationsControl}</div>
                ${this._renderLines()}
                ${content}
            </fizz-dialog>
        `;
        }

        // Build cells where each cell contains a label followed by `numSettings` controls.
        const cells: TemplateResult[][] = [];
        const snapshot = content.slice();
        const labelSet = new Set(this.settingGroupLabels);
        const totalCells = rows * cols;
        let cursor = 0;
        for (let i = 0; i < totalCells; i++) {
            // Find next label in the snapshot starting from cursor
            let labelIndex = -1;
            for (let k = cursor; k < snapshot.length; k++) {
                if (labelSet.has(snapshot[k])) {
                    labelIndex = k;
                    break;
                }
            }
            if (labelIndex === -1) {
                // No more labeled groups; push an empty cell
                cells.push([html``]);
                continue;
            }
            const cellItems: TemplateResult[] = [];
            const label = snapshot[labelIndex];
            cellItems.push(label);
            // collect up to numSettings controls after the label
            let collected = 0;
            let scanIndex = labelIndex + 1;
            while (collected < this.numSettings && scanIndex < snapshot.length) {
                const item = snapshot[scanIndex];
                // stop if we hit the next label
                if (labelSet.has(item)) break;
                cellItems.push(item);
                collected++;
                scanIndex++;
            }
            // advance cursor to scanIndex for next search
            cursor = scanIndex;
            cells.push(cellItems);
        }

        return html`
            <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
            <fizz-dialog
                ${ref(this._dialogRef)}
                .closeLabel=${this._closeText}
                heading=${this._globalState.l10n.localize('cpanel.tabs.chart.marker_dialog.title')}
                .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this._okText }]}
            >
                <div style="margin-bottom:1rem">${showAllAnnotationsControl}</div>
                ${this._renderLines()}
                <table style="width:100%; border-collapse:collapse;">
                    ${Array.from({ length: rows }).map((_, r) => {
            const rowCells = cells.slice(r * cols, r * cols + cols);
            return html`<tr>
                        ${rowCells.map(cellItems =>
                html`<td style="padding:8px;border:1px solid #e6e6e6;vertical-align:top">
                            ${cellItems.length ? html`<div>
                                <div style="text-align:center;margin-bottom:6px">
                                ${cellItems[0]}
                                </div>
                                ${cellItems.slice(1).map(i => html`<div style="margin-top:6px">${i}</div>`)}
                                </div>` : html``}</td>`)}
                            </tr>`;
        })}
                </table>
            </fizz-dialog>
        `;
    }

    protected _resetToDefaults() {
      resetViews(this._paraState, [LINES_VIEW, 'controlPanel.tabs.chart.marker.dialog']);
      resetSettings(this._paraState, ['controlPanel.isShowAllAnnotations']);
      // Their values aren't settings, but they're changed here too, so they
      // go back to the author's
      this._paraState.thresholds.forEach(threshold => threshold.resetValue());
      this.createDialogContent();
    }

    /**
     * Show the dialog
     */
    async show(index?: number) {
        this.tempMarkerIndex = index;
        this.requestUpdate();
        await this._dialogRef.value!.show();
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'para-marker-settings-dialog': MarkerSettingsDialog;
    }
}