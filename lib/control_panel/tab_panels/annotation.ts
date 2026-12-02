import { ControlPanelTabPanel } from '.';

import {
  html, css,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { AxisAnnotation, BaseAnnotation, DatapointAnnotation, formatXYDatapointX, IntersectionAnnotation, SequenceAnnotation, ThresholdAnnotation, type PlaneDatapoint } from '@fizz/chartsignal-internal';
import { LineBreakControlsDialog } from '../dialogs/line_break_controls_dialog';
import { createRef, ref } from 'lit/directives/ref.js';
import { datapointIdToCursor,  } from '../../state/parastate';

@customElement('para-annotation-panel')
export class AnnotationPanel extends ControlPanelTabPanel {

  protected _lineBreakControlsDialogRef = createRef<LineBreakControlsDialog>();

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

      ol.annotations li {
        cursor: pointer;
        padding: 4px;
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
    `
  ];

  constructor() {
    super();
  }

  showAnnotations() {
    if (!this._paraState.model) {
      return;
    }
    let annotations = this._paraState.model.annotations;
    if (!this._paraState.config.controlPanel.isShowAllAnnotations){
      annotations = annotations.filter(a => a.creator !== 'ParaCharts');
    }
    return html`
      <ol class="annotations">
        ${annotations.filter((a) => 'text' in a).map(item => html`
            <li
              id="${item.id}"
              data-series="${(item as DatapointAnnotation).seriesIndex}"
              data-index="${(item as DatapointAnnotation).datapointIndex}"
              @click=${(event: Event) => {
        this._selectAnnotation(event);
      }}
              @contextmenu=${(event: Event) => {
        event.preventDefault()
        this.editAnnotation(event)
      }}
            >${this.getAnnotationMessage(item as unknown as BaseAnnotation)}</li>
          `)
      }
      </ol>
    `;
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

  protected _selectAnnotation(event: Event) {
    const target = (event?.target as HTMLElement);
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

  async addAnnotation() {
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
          creator: "User"
        });
      }
      this._paraState._selectedAnnotations.push(id);
    }
    for (let annot of newAnnotationList) {
      this._paraState.model?.addAnnotation(annot);
    }
    this._paraState.refreshParaView();
  }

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
    const annotContent = this._paraState.settingControls.getContent(`controlPanel.tabs.annotations`);
    return html`
      <div id="annotation-tab" class="tab-content">
        <section id="annotations">
          ${this.showAnnotations()}
        </section>
        <div>
          <button
            @click=${() => {
        this.addAnnotation();
      }}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.annotations.add_annotation')}
          </button>
        </div>
                ${annotContent.map(columnContent => html`
            <div id="popup-content">
              ${columnContent}
            </div>
          `)}
        <div>
            <button
              @click=${() => this._lineBreakControlsDialogRef.value?.show()}
            >
              Line-break controls
            </button>
          </div>
        <para-line-break-controls-dialog
          ${ref(this._lineBreakControlsDialogRef)}
          id="line-break-controls-dialog"
          .globalState=${this._globalState}
        ></para-line-break-controls-dialog>  
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-annotation-panel': AnnotationPanel;
  }
}