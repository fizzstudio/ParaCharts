import { ControlPanelTabPanel } from '.';

import {
  html, css,
} from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { AxisAnnotation, BaseAnnotation, DatapointAnnotation, formatXYDatapointX, IntersectionAnnotation, SequenceAnnotation, ThresholdAnnotation, type PlaneDatapoint } from '@fizz/chartsignal-internal';
import { LineBreakControlsDialog } from '../dialogs/line_break_controls_dialog';
// The Marker settings dialog styles the regions between threshold
// annotations
import { MarkerSettingsDialog } from '../dialogs/marker_dialog';
import { createRef, ref } from 'lit/directives/ref.js';
import { datapointIdToCursor,  } from '../../state/parastate';
import { type ConfirmDialog } from '../../ui';

/**
 * The Annotations tab: Add annotation, Marker settings and Advanced (line
 * breaks) buttons in one column, and the list of annotations in the other.
 *
 * INLINE ANNOTATIONS: annotations are added and edited in the list. Add
 * annotation puts an edit box in the list for each visited datapoint; each
 * row's edit button turns its text into an edit box. Enter saves, Escape
 * cancels, and moving focus out of the row saves. When the tab isn't on
 * screen (the add-annotation keyboard action), adding uses the annotation
 * dialog instead.
 */
@customElement('para-annotation-panel')
export class AnnotationPanel extends ControlPanelTabPanel {

  protected _lineBreakControlsDialogRef = createRef<LineBreakControlsDialog>();
  protected _markerDialogRef = createRef<MarkerSettingsDialog>();
  protected _confirmRef = createRef<ConfirmDialog>();

  // INLINE ANNOTATIONS: annotations are added and edited in the list itself.
  // _drafts are new annotations being typed, one per visited datapoint;
  // _editingId is the existing annotation being edited, if any. A draft's
  // `done` flag is set as soon as it's saved or canceled, before it leaves
  // the list, so a later focusout from the removed box can't save it twice.
  @state() protected _drafts: { dpId: string, done: boolean }[] = [];
  @state() protected _editingId: string | null = null;
  // Shown when Add annotation is pressed with no datapoint visited
  @state() protected _showAddHint = false;

  // The threshold annotations open and refresh the Marker dialog through
  // this (annotation_layer.ts, threshold.ts)
  get markerDialogRef() {
    return this._markerDialogRef;
  }

  static styles = [
    ...ControlPanelTabPanel.styles,
    css`
      :host {
        --zebraStripe: hsl(0, 0%, 85%);
      }

      ol.annotations {
        padding-inline-start: 1.5rem;
        max-height: 6rem;
        overflow-y: scroll;
      }

      /* Each item is a row: the text (or an edit box), then its buttons at the
         right. The pointer cursor is on the text, which is what selects. */
      ol.annotations li {
        padding: 4px;
      }
      /* The row layout is on an inner div, so each <li> keeps its list number */
      ol.annotations .annot-row {
        display: flex;
        align-items: center;
        gap: 0.5em;
      }
      ol.annotations .annot-text {
        flex: 1;
        cursor: pointer;
      }
      ol.annotations li.draft .annot-text {
        flex: none;
        cursor: auto;
      }
      /* A textarea that grows with its text (field-sizing: content). rows="1"
         is the starting size where field-sizing isn't supported. */
      ol.annotations .annot-input {
        flex: 1;
        min-width: 0;
        font: inherit;
        field-sizing: content;
        resize: none;
      }
      .add-hint {
        margin: 0.25em 0 0;
      }
      .add-hint:empty {
        display: none;
      }
      ol.annotations .annot-actions {
        display: flex;
        gap: 0.25em;
        flex: none;
      }
      /* Small icon buttons, overriding the panel button style */
      ol.annotations button.annot-action {
        min-width: 0;
        padding: 0 0.35em;
        line-height: 1.3;
        background: none;
        box-shadow: none;
        border: 1px solid transparent;
      }
      ol.annotations button.annot-action:hover {
        border-color: color-mix(in srgb, currentColor 40%, transparent);
        background: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
      }

      ol.annotations li:nth-child(even) {
        background-color: var(--zebraStripe);
      }

      ol.annotations li.selected {
        font-weight: bold;
        background-color: var(--theme-color-light);
      }
      button::first-letter {
        text-transform: capitalize;
      }
      /* Room at the top, matching the 0.75em the Audio, Chart and Controls
         tabs use */
      #annotation-tab {
        padding-block-start: 0.75em;
      }
      /* Buttons stacked in the first column; the list fills the rest, on the
         right, as a framed box that shows even when empty */
      #annotation-tab {
        justify-content: space-between;
      }
      #annotation-buttons {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0.5rem;
        flex: none;
        white-space: nowrap;
      }
      #annotations {
        flex: 1;
        min-width: 0;
      }
      ol.annotations {
        margin: 0;
        min-height: 6rem;
        border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
        border-radius: 0.3em;
      }
    `
  ];

  constructor() {
    super();
  }

  // Each annotation has its text (or an edit box while editing) and an
  // edit button, and new annotations being typed follow as edit boxes.
  // Always returns a list, even with no model yet. Right-click also starts
  // an edit.
  showAnnotations() {
    const model = this._paraState.model;
    const items = model
      ? model.annotations.filter((a) => 'text' in a) as unknown as BaseAnnotation[]
      : [];
    return html`
      <ol class="annotations">
        ${items.map(item => this._renderAnnotation(item))}
        ${this._drafts.filter(draft => !draft.done).map(draft => this._renderDraft(draft))}
      </ol>
      <!-- A status message, so screen readers announce the hint too -->
      <p class="add-hint" role="status">${this._showAddHint
        ? this._globalState.l10n.localize('cpanel.tabs.annotations.add_hint')
        : ''}</p>
    `;
  }

  // Each row shows its text and an edit button; the delete × appears only
  // while editing, beside the textarea. An edit ends when focus leaves the
  // whole row, not just the textarea, so Tab can reach the × without ending
  // the edit and removing it.
  protected _renderAnnotation(item: BaseAnnotation) {
    const l10n = this._globalState.l10n;
    const message = this.getAnnotationMessage(item);
    const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
    if (this._editingId === item.id) {
      return html`
        <li id="${item.id}" class="editing"
          @focusout=${(e: FocusEvent) => this._onRowFocusOut(e, () =>
            this._finishEdit(item, this._rowText(e.currentTarget as HTMLElement)))}
        >
          <div class="annot-row">
            <textarea
              class="annot-input"
              rows="1"
              aria-label=${`${cap(l10n.localize('cpanel.tabs.annotations.annotation_text'))}: ${message}`}
              .value=${item.text ?? ''}
              @keydown=${(e: KeyboardEvent) => this._onEditKeydown(e, item)}
            ></textarea>
            <button
              class="annot-action"
              aria-label=${`${cap(l10n.localize('cpanel.tabs.annotations.delete'))}: ${message}`}
              title=${cap(l10n.localize('cpanel.tabs.annotations.delete'))}
              @mousedown=${(e: MouseEvent) => e.preventDefault()}
              @click=${() => this._deleteAnnotation(item.id)}
            ><span aria-hidden="true">×</span></button>
          </div>
        </li>
      `;
    }
    return html`
      <li
        id="${item.id}"
        data-series="${(item as unknown as DatapointAnnotation).seriesIndex}"
        data-index="${(item as unknown as DatapointAnnotation).datapointIndex}"
        @contextmenu=${(event: Event) => {
          event.preventDefault();
          this._startEdit(item.id);
        }}
      >
        <div class="annot-row">
          <span class="annot-text" @click=${(event: Event) => this._selectAnnotation(event)}>${message}</span>
          <button
            class="annot-action"
            aria-label=${`${cap(l10n.localize('cpanel.tabs.annotations.edit'))}: ${message}`}
            title=${cap(l10n.localize('cpanel.tabs.annotations.edit'))}
            @click=${() => this._startEdit(item.id)}
          ><span aria-hidden="true">✎</span></button>
        </div>
      </li>
    `;
  }

  // The datapoint a draft belongs to, e.g. "Sales, datapoint 3". dpId is a
  // visited-datapoint ID from ParaState.visitedDatapoints.
  // KNOWN ISSUE: "datapoint" is English only, as in getAnnotationMessage().
  protected _draftLabel(dpId: string): string {
    const { seriesKey, index } = datapointIdToCursor(dpId);
    const series = this._paraState.model!.atKey(seriesKey)!.getLabel();
    return `${series}, datapoint ${index}`;
  }

  // A new annotation: its datapoint, a textarea, and a × that cancels it
  protected _renderDraft(draft: { dpId: string, done: boolean }) {
    const l10n = this._globalState.l10n;
    const label = this._draftLabel(draft.dpId);
    const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
    return html`
      <li class="editing draft"
        @focusout=${(e: FocusEvent) => this._onRowFocusOut(e, () =>
          this._finishDraft(draft, this._rowText(e.currentTarget as HTMLElement)))}
      >
        <div class="annot-row">
          <span class="annot-text">${label}:</span>
          <textarea
            class="annot-input"
            rows="1"
            aria-label=${`${cap(l10n.localize('cpanel.tabs.annotations.annotation_text'))}: ${label}`}
            @keydown=${(e: KeyboardEvent) => this._onDraftKeydown(e, draft)}
          ></textarea>
          <button
            class="annot-action"
            aria-label=${`${cap(l10n.localize('cpanel.tabs.annotations.cancel'))}: ${label}`}
            title=${cap(l10n.localize('cpanel.tabs.annotations.cancel'))}
            @mousedown=${(e: MouseEvent) => e.preventDefault()}
            @click=${() => this._finishDraft(draft, '', true)}
          ><span aria-hidden="true">×</span></button>
        </div>
      </li>
    `;
  }

  // Run `finish` when focus leaves the row (an <li>) for somewhere outside
  // it. The × buttons also prevent mousedown, so clicking one doesn't move
  // focus out of the textarea first.
  protected _onRowFocusOut(e: FocusEvent, finish: () => void) {
    const row = e.currentTarget as HTMLElement;
    if (!row.contains(e.relatedTarget as Node | null)) {
      finish();
    }
  }

  // The text in a row's edit box. Read from the DOM, since the textarea's
  // value isn't kept in state while typing.
  protected _rowText(row: HTMLElement): string {
    return row.querySelector('textarea')?.value ?? '';
  }

  // Enter saves (then moves to the next new annotation, if any); Escape
  // cancels; Shift+Enter adds a line break. Leaving the box saves if it has
  // text, otherwise cancels.
  protected _onDraftKeydown(e: KeyboardEvent, draft: { dpId: string, done: boolean }) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this._finishDraft(draft, (e.target as HTMLTextAreaElement).value, true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this._finishDraft(draft, '', true);
    }
  }

  // Save a draft as a datapoint annotation if it has text, then drop it from
  // the list. The new annotation is selected, as in the dialog flow
  // (_addAnnotationsWithDialog), whose ID format it shares. moveFocus is
  // true for Enter, Escape and the × button, and false when focus has
  // already left the row on its own.
  protected async _finishDraft(draft: { dpId: string, done: boolean }, text: string, moveFocus = false) {
    // Enter or Escape removes the box, which can then fire blur: once only
    if (draft.done) return;
    draft.done = true;
    const model = this._paraState.model!;
    const trimmed = text.trim();
    let id: string | undefined;
    if (trimmed) {
      const { seriesKey, index } = datapointIdToCursor(draft.dpId);
      const seriesIndex = model.seriesKeys.indexOf(seriesKey);
      const series = model.atKey(seriesKey)!.label;
      const recordLabel = formatXYDatapointX(
        model.atKeyAndIndex(seriesKey, index) as PlaneDatapoint, 'raw');
      id = `${series}-${recordLabel}-${model.nextAnnotID()}`;
      // Typed as a DatapointAnnotation first, as the dialog flow does;
      // addAnnotation() takes a BaseAnnotation, which an object literal
      // with datapoint fields can't be passed as directly
      const annotation: DatapointAnnotation = {
        type: 'datapoint-annotation',
        datasetIndex: 0,
        seriesIndex,
        datapointIndex: index,
        text: trimmed,
        id,
      };
      model.addAnnotation(annotation);
      this._paraState._selectedAnnotations.push(id);
      this._paraState.refreshParaView();
    }
    this._drafts = this._drafts.filter(d => !d.done);
    await this.updateComplete;
    if (moveFocus) {
      const nextBox = this.renderRoot.querySelector<HTMLTextAreaElement>('li.draft .annot-input');
      if (nextBox) {
        nextBox.focus();
      } else {
        this._focusAfterChange(id);
      }
    }
  }

  // Turn an annotation's row into an edit box, with its text selected so
  // typing replaces it
  protected async _startEdit(id: string) {
    this._editingId = id;
    await this.updateComplete;
    const box = this.renderRoot.querySelector<HTMLTextAreaElement>('li.editing:not(.draft) .annot-input');
    box?.focus();
    box?.select();
  }

  // As for drafts: Enter saves, Escape keeps the old text, Shift+Enter adds
  // a line break. Escape stops propagating here, so no outer key handler
  // acts on it too.
  protected _onEditKeydown(e: KeyboardEvent, item: BaseAnnotation) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this._finishEdit(item, (e.target as HTMLTextAreaElement).value, true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this._finishEdit(item, item.text ?? '', true);
    }
  }

  // Saves the text if it changed and isn't empty (an emptied box keeps the
  // old text; use delete to remove an annotation)
  protected async _finishEdit(item: BaseAnnotation, text: string, moveFocus = false) {
    if (this._editingId !== item.id) return;
    this._editingId = null;
    const trimmed = text.trim();
    if (trimmed && trimmed !== item.text) {
      this._paraState.model!.editAnnotationText(item.id, trimmed);
      this._paraState.refreshParaView();
    }
    await this.updateComplete;
    if (moveFocus) this._focusAfterChange(item.id);
  }

  // Asks first ("Delete the annotation <annotation>?"). Opening the question
  // moves focus out of the row, which ends the edit (keeping any typed text);
  // Cancel returns to editing.
  protected async _deleteAnnotation(id: string) {
    const annot = this._paraState.model!.annotations.find(a => a.id === id) as BaseAnnotation | undefined;
    if (annot) {
      const l10n = this._globalState.l10n;
      const [before, after = ''] = l10n.localize('cpanel.tabs.annotations.confirm_delete').split('{annotation}');
      const ok = await this._confirmRef.value!.show(
        html`${before}<strong>${this.getAnnotationMessage(annot)}</strong>${after}`,
        l10n.localize('cpanel.tabs.annotations.confirm_cancel'),
        l10n.localize('cpanel.tabs.annotations.confirm_ok'));
      if (!ok) {
        await this._startEdit(id);
        return;
      }
    }
    // Delete is offered while editing, so end the edit too
    if (this._editingId === id) this._editingId = null;
    this._paraState.model!.removeAnnotation(id);
    this._paraState.removeSelectedAnnotation(id);
    this._paraState.refreshParaView();
    this.requestUpdate();
    await this.updateComplete;
    this._focusAfterChange();
  }

  // After a change, focus the annotation's edit button if it exists, or the
  // Add annotation button, so keyboard focus isn't lost
  protected _focusAfterChange(id?: string) {
    const editButton = id
      ? this.renderRoot.querySelector<HTMLButtonElement>(`li[id="${CSS.escape(id)}"] .annot-action`)
      : null;
    (editButton ?? this.renderRoot.querySelector<HTMLButtonElement>('#annotation-buttons button'))?.focus();
  }

  getAnnotationMessage(annot: BaseAnnotation) {
    if (annot.type == 'datapoint-annotation') {
      const datapointAnnot = annot as DatapointAnnotation;
      const seriesLabel = this._paraState.model?.series[datapointAnnot.seriesIndex].label
      return `${seriesLabel}, datapoint ${datapointAnnot.datapointIndex}: ${datapointAnnot.text}`
    }
    else if (annot.type == 'axis-annotation') {
      if (annot.kind == 'threshold') {
        const axisAnnot = annot as ThresholdAnnotation;
        const cap = axisAnnot.axis == 'y' ? "Y axis" : "X axis";
        const isThreshold = axisAnnot.kind == 'threshold' ? "threshold" : "marker";
        return `${cap} ${isThreshold} - ${axisAnnot.value}: ${axisAnnot.text}`;
      }
      else if (annot.kind == 'highlight') {
        const axisAnnot = annot as ThresholdAnnotation;
        const cap = axisAnnot.axis == 'y' ? "Y axis" : "X axis";
        const label = axisAnnot.axis == 'y' ? this._paraState.chartInfo.vertFacet?.label : this._paraState.chartInfo.horizFacet?.label
        return `${cap}: ${label}`
      }
    }
    else if (annot.type == 'intersection-annotation') {
      const intersectionAnnot = annot as IntersectionAnnotation
      const series = this._paraState.model!.series;
      const targetSeries1 = series[intersectionAnnot.series1Index];
      const targetSeries2 = series[intersectionAnnot.series2Index];
      if (intersectionAnnot.intersection.record.index !== null) {
        const loc = targetSeries1.datapoints[intersectionAnnot.intersection.record.index].facetBox('x')!.raw;
        return `Intersection between ${targetSeries1.label} and ${targetSeries2.label} at ${loc}`;
      }
      else if (intersectionAnnot.intersection.record.beforeIndex !== null && intersectionAnnot.intersection.record.afterIndex !== null) {
        const loc1 = targetSeries1.datapoints[intersectionAnnot.intersection.record.beforeIndex].facetBox('x')!.raw;
        const loc2 = targetSeries1.datapoints[intersectionAnnot.intersection.record.afterIndex].facetBox('x')!.raw;
        return `Intersection between ${targetSeries1.label} and ${targetSeries2.label} between ${loc1} and ${loc2}`;
      }
    }
    else if (annot.type == 'title-annotation') {
      return `Title: ${annot.text}`;
    }
    else if (annot.type == 'sequence-annotation') {
      const sequenceAnnot = annot as SequenceAnnotation;
      const seriesKey = this._paraState.model!.seriesKeys[sequenceAnnot.seriesIndex];
      const seriesAnalysis = this._paraState.seriesAnalyses[seriesKey]!;
      const index = seriesAnalysis!.sequences.findIndex(s => s.start === sequenceAnnot.startIndex && s.end === sequenceAnnot.endIndex) + 1;
      return `Sequence ${index}/${seriesAnalysis!.sequences.length}: ${annot.text}`;
    }
    return annot.text;
  }

  // Clicking an annotation's text toggles its selection and, for a
  // datapoint annotation, moves the chart cursor to its datapoint.
  // KNOWN ISSUE: mouse only. The text isn't focusable and has no key
  // handler, so keyboard users can't select an annotation from the list.
  protected _selectAnnotation(event: Event) {
    // The list item, not the clicked text span inside it
    const target = (event?.target as HTMLElement)?.closest('li') as HTMLElement | null;
    if (target) {
      this._highlightAnnotation(target);
      if (this._paraState._selectedAnnotations.includes(target.id)) {
        this._paraState.removeSelectedAnnotation(target.id);
      }
      else {
        this._paraState._selectedAnnotations.push(target.id);
      }
      if (target.dataset.series && target.dataset.index!) {
        const seriesKey = this._paraState.model!.seriesKeys[parseInt(target.dataset.series!)];
        const index = parseInt(target.dataset.index!);
        this._navToAnnotation(seriesKey, index);
      }
    }
  }

  protected _highlightAnnotation(annotationEl: HTMLElement) {
    // TODO: highlight annotations when the target element is visited
    for (const annotation of annotationEl.parentElement?.children!) {
      annotation.classList.remove('selected');
    }
    annotationEl.classList.add('selected');
    annotationEl.scrollIntoView(false);
  }

  protected _navToAnnotation(seriesKey: string, index: number) {
    this._controlPanel.paraChart.paraView.navToDatapoint(seriesKey, index);
  }

  // When this tab is on screen, add an edit box to the list for each
  // visited datapoint and focus the first. Otherwise (e.g. the keyboard
  // action in paraapi.ts with the panel closed or another tab open) use the
  // dialog.
  async addAnnotation() {
    const isShown = typeof this.checkVisibility === 'function'
      ? this.checkVisibility()
      : this.offsetParent !== null;
    if (!isShown) {
      return this._addAnnotationsWithDialog();
    }
    const pending = new Set(this._drafts.map(d => d.dpId));
    const fresh = [...this._paraState.visitedDatapoints].filter(dpId => !pending.has(dpId));
    // Nothing to annotate, so say how
    this._showAddHint = !fresh.length && !this._drafts.some(d => !d.done);
    if (!fresh.length) return;
    this._drafts = [...this._drafts, ...fresh.map(dpId => ({ dpId, done: false }))];
    await this.updateComplete;
    this.renderRoot.querySelector<HTMLTextAreaElement>('li.draft .annot-input')?.focus();
  }

  // Adding annotations through the dialog, for when the tab isn't on screen
  protected async _addAnnotationsWithDialog() {
    const newAnnotationList: DatapointAnnotation[] = [];
    for (const dpId of this._paraState.visitedDatapoints) {
      const { seriesKey, index } = datapointIdToCursor(dpId);
      const seriesIndex = this._paraState.model!.seriesKeys.indexOf(seriesKey);
      const series = this._paraState.model!.atKey(seriesKey)!.label;
      const recordLabel = formatXYDatapointX(
        this._paraState.model!.atKeyAndIndex(seriesKey, index) as PlaneDatapoint,
        'raw'
      );
      const { result, text } = await this.showAddAnnotDialog(dpId);
      if (result == 'cancel') {
        continue;
      }
      const annotationText = text;
      const id = `${series}-${recordLabel}-${this._paraState.model?.nextAnnotID()}`;
      if (annotationText) {
        newAnnotationList.push({
          type: "datapoint-annotation",
          datasetIndex: 0,
          seriesIndex,
          datapointIndex: index,
          text: annotationText,
          id: id,
        });
      }
      this._paraState._selectedAnnotations.push(id);
    }
    for (let annot of newAnnotationList) {
      this._paraState.model?.addAnnotation(annot);
    }
    this._paraState.refreshParaView();
  }

  // KNOWN ISSUE: dead code. Editing happens in the list (_startEdit), and
  // nothing calls editAnnotation(), showEditAnnotDialog() or
  // _editAnnotDialogContent() any more.
  async editAnnotation(event: Event) {
    const target = (event?.target as HTMLElement);
    if (target) {
      const annot = this._paraState.model!.annotations.filter(p => (p.id == target.id))[0] as BaseAnnotation;
      if (!annot) {
        return;
      }
      const { result, text } = await this.showEditAnnotDialog(annot);
      if (result == 'cancel') {
        return;
      }
      if (result == 'remove') {
        this._paraState.model!.removeAnnotation(target.id);
        this._paraState.refreshParaView();
        return;
      }
      else {
        this._paraState.model?.editAnnotationText(annot.id, text);
        this._paraState.refreshParaView();
      }
    }
  }

  async showAddAnnotDialog(dpId: string) {
    return await this.controlPanel.annotationDialog.show('Add Annotation', this._addAnnot(dpId), { showRemove: false });
  }

  protected _addAnnot(dpId: string) {
    const { seriesKey, index } = datapointIdToCursor(dpId);
    const series = this._paraState.model!.atKey(seriesKey)!.getLabel();
    return html`
      <div id="annotDialog">
        <div>Datapoint: ${series}, ${index}</div><br>
        <label for="annot">Text:</label><br>
        <input type="text" id="annot" name="annot">
        <br><br>
      </div>
    `;
  }

  async showEditAnnotDialog(annot: BaseAnnotation) {
    return await this.controlPanel.annotationDialog.show('Edit Annotation', this._editAnnotDialogContent(annot), { showRemove: true });
  }

  protected _editAnnotDialogContent(annot: BaseAnnotation) {
    if (annot.type == 'datapoint') {
      const datapointAnnot = annot as DatapointAnnotation
      const seriesKey = this._paraState.model!.seriesKeys[datapointAnnot.seriesIndex];
      const index = datapointAnnot.datapointIndex;
      const series = this._paraState.model!.atKey(seriesKey)!.label;
      return html`
      <div id="annotDialog">
        <div>Datapoint: ${series}, ${index}</div><br>
        <div>Current text: ${datapointAnnot.text}</div><br>
        <label for="annot">New text:</label><br>
        <input type="text" id="annot" name="annot">
        <br><br>
      </div>
    `;
    }
    else {
      return html`
      <div id="annotDialog">
        <div>Current text: ${annot.text}</div><br>
        <label for="annot">New text:</label><br>
        <input type="text" id="annot" name="annot">
        <br><br>
      </div>
    `;
    }
  }

  render() {
    return html`
      <!-- Two columns: every button in the first; the annotation list in the
           second, taking the rest of the width and shown even when there are no
           annotations -->
      <div id="annotation-tab" class="tab-content">
        <section id="annotation-buttons">
          <button
            @click=${() => {
              this.addAnnotation();
            }}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.annotations.add_annotation')}
          </button>
          <button
            @click=${() => this._markerDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.annotations.marker_settings')}
          </button>
          <!-- "Advanced" opens the line-break controls dialog -->
          <button
            @click=${() => this._lineBreakControlsDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.annotations.advanced')}
          </button>
        </section>
        <section id="annotations">
          <!-- showAnnotations() always returns a list, so the fallback after
               ?? never renders -->
          ${this.showAnnotations() ?? html`<ol class="annotations"></ol>`}
        </section>
      </div>
      <para-line-break-controls-dialog
        ${ref(this._lineBreakControlsDialogRef)}
        id="line-break-controls-dialog"
        .globalState=${this._globalState}
      ></para-line-break-controls-dialog>
      <para-marker-settings-dialog
        ${ref(this._markerDialogRef)}
        id="marker-settings-dialog"
        .globalState=${this._globalState}
      ></para-marker-settings-dialog>
      <!-- Asks before an annotation is deleted -->
      <fizz-conf-dialog ${ref(this._confirmRef)}></fizz-conf-dialog>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-annotation-panel': AnnotationPanel;
  }
}