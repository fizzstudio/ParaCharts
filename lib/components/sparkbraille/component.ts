
import { LitElement, html, css, nothing, render, type PropertyValues, PropertyValueMap } from 'lit';
import { property, state, queryAssignedNodes, customElement } from 'lit/decorators.js';
import {type Ref, ref, createRef} from 'lit/directives/ref.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  CELL_COUNT, LABEL_GAP, binData, binsToGlyphs, cellPoints, dataCellCount, dataStart, heightCount, isBlockedKey,
  parseData, proportionalCellPoints, proportionalGlyphs, stripText, wholeNumber,
  type CellLayout, type LabelPosition
} from './glyphs';
import { ParaComponent } from '../paracomponent';

/**
 * SparkBraille display web component.
 * Typically, you pass your data values to the `data` attribute.
 * Data can also be placed inside the web component tag itself,
 * but this is slightly less efficient, causing an extra update.
 * @public
 */
@customElement('fizz-sparkbraille')
export class SparkBraille extends ParaComponent {
  static shadowRootOptions: ShadowRootInit = {
    mode: 'open',
    // This is necessary to set focus on regionRef when the custom element
    // gets focused.
    delegatesFocus: true
  };
  /** Data values in the form of a space-separated string. */
  @property() data?: string;
  /** Whether to fill in extra dots like a bar chart. */
  @property({type: Boolean}) bar = false;
  /** Data values in the form of a string label and a numeric value. Stringified for convenience.*/
  @property() labeledData?: string;
  /** Use with labeled data to produce a proportional chart. */
  @property({ type: Boolean }) isProp = false;
  @property() currentSeries = '';
  /** How values fit into braille cells. */
  @property() cellLayout: CellLayout = 'full';
  /** Whether to draw with dots 1 to 6 only: three heights, not four. */
  @property({type: Boolean}) isSixDot = false;
  /** Where the series label goes. */
  @property() labelPosition: LabelPosition = 'after';
  /** How many empty cells separate the data and the series label. */
  @property({type: Number}) labelGap = 1;

  /**
   * How many cells the braille display has. A proportional chart and its
   * series label fit in them; other charts ignore it.
   */
  @property({type: Number}) cellCount = 20;

  @state() private _braille = '';

  @queryAssignedNodes() private _slotNodes!: Node[];

  private _regionRef: Ref<HTMLDivElement> = createRef();
  private _preRef: Ref<HTMLPreElement> = createRef();
  // The points each data cell shows, as indices into the data
  private _cellPoints: number[][] = [];
  private _binnedData: readonly number[] = [];

  static styles = css`
    div {
      font-size: var(--font-size, 2rem);
      padding: var(--padding, unset);
      margin: var(--margin, unset);
    }
    pre {
      margin: 0;
    }
  `;

  /** Binned data, in case you want to see it. */
  get binnedData(): readonly number[] {
    return this._binnedData;
  }

  protected willUpdate(changedProperties: PropertyValueMap<any> | Map<PropertyKey, unknown>) {
    // First, as drawing and finding the clicked cell both use them
    this.labelGap = wholeNumber(this.labelGap, LABEL_GAP);
    this.cellCount = wholeNumber(this.cellCount, CELL_COUNT);
    // On every update: it reads most properties, and the series label, which
    // can change without any of them
    this._renderBraille();
  }

  render() {
    return html`
      <div
        ${ref(this._regionRef)}
        role="textbox"
        contenteditable="true"
        @keydown=${(e: KeyboardEvent) => {
          if (isBlockedKey(e)) {
            e.preventDefault();
          }
        }}
        @click=${(e: MouseEvent) => this._pressCell(this._cellAt(e.clientX))}
        @beforeinput=${(e: InputEvent) => {
          // The strip is never edited, whether by typing, pasting, cutting,
          // or dropping
          e.preventDefault();
        }}
      >
        <pre
          ${ref(this._preRef)}
          contenteditable="false"
        >${
          stripText(this._braille, this._seriesLabel, this.labelPosition, this.labelGap)
        }</pre>
        <div class="data" hidden>
          <slot
          ></slot>
        </div>
      </div>
    `;
  }

  protected firstUpdated(_changedProperties: PropertyValueMap<any> | Map<PropertyKey, unknown>) {
    if (this.data || this.isProp) {
      return;
    }
    const dataNode = this._slotNodes.find(node => node.textContent?.trim());
    if (dataNode) {
      // Setting data causes the extra update the class comment mentions
      this.data = dataNode.textContent!.trim().replace(/\s+/g, ' ');
    }
  }

  /** The label of the series the strip shows, if it names one */
  private get _seriesLabel(): string | undefined {
    return this._paraState.model?.series.find(s => s.key === this.currentSeries)?.label;
  }

  /** The index of the cell at this horizontal position on screen, or -1 */
  private _cellAt(clientX: number): number {
    // Lit's comment nodes are in the <pre> too
    const text = [...this._preRef.value!.childNodes]
      .find((node): node is Text => node instanceof Text && node.length > 0);
    if (!text) return -1;
    const range = document.createRange();
    for (let i = 0; i < text.length; i++) {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      const { left, right } = range.getBoundingClientRect();
      if (clientX >= left && clientX < right) return i;
    }
    return -1;
  }

  /**
   * Tell the page that a cell of the strip was pressed, with a `cellpress`
   * event whose detail is the indices of the points the cell shows. Nothing
   * is sent for the series label, a gap, or a missing value.
   *
   * Only a mouse click calls this so far. Cursor routing keys should too, once
   * we know what they send (sparkbraille-update-report.md, item 20). It can't
   * simply be `selectionchange`: focus and the arrow keys cause that as well.
   */
  private _pressCell(cell: number) {
    const start = dataStart(this._seriesLabel, this.labelPosition, this.labelGap);
    const points = this._cellPoints[cell - start];
    if (points?.length) {
      this.dispatchEvent(new CustomEvent<number[]>('cellpress', { detail: points }));
    }
  }

  private _renderBraille() {
    if (this.isProp) {
      this._binnedData = [];
      const data = this.labeledData ?? '';
      const cellCount = dataCellCount(
        this.cellCount, this._seriesLabel, this.labelPosition, this.labelGap);
      this._braille = proportionalGlyphs(data, cellCount);
      this._cellPoints = proportionalCellPoints(data, cellCount);
      return;
    }
    const heights = heightCount(this.isSixDot);
    this._binnedData = binData(parseData(this.data ?? ''), heights);
    this._braille = binsToGlyphs(this._binnedData, this.cellLayout, this.bar, heights);
    this._cellPoints = cellPoints(this._binnedData, this.cellLayout);
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'fizz-sparkbraille': SparkBraille
  }

}