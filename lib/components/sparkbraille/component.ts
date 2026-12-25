
import { LitElement, html, css, nothing, render, type PropertyValues, PropertyValueMap } from 'lit';
import { property, state, queryAssignedNodes, customElement } from 'lit/decorators.js';
import {type Ref, ref, createRef} from 'lit/directives/ref.js';
import { styleMap } from 'lit/directives/style-map.js';
import {
  binData, binsToGlyphs, dataCellCount, heightCount, isBlockedKey, parseData, proportionalGlyphs, stripText,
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
   * series label fill them; other charts ignore it.
   */
  @property({type: Number}) cellCount = 20;

  @state() private _braille = '';

  @queryAssignedNodes() private _slotNodes!: Node[];

  private _regionRef: Ref<HTMLDivElement> = createRef();
  private _preRef: Ref<HTMLPreElement> = createRef();
  private onSelectionChange: () => void;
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

  constructor() {
    super();
    this.onSelectionChange = () => {
      const selection = document.getSelection();
      // Only respond to events from the current interactive region.
      if (selection?.anchorNode?.parentNode?.parentNode !== this._regionRef.value) {
        return;
      }
      const offset = selection?.anchorOffset;
      this.dispatchEvent(
        new CustomEvent(
          'select',
          {
            bubbles: true,
            composed: true,
            detail: offset
          }
        )
      );
    };
  }

  connectedCallback() {
    super.connectedCallback();
    document.addEventListener('selectionchange', this.onSelectionChange);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    document.removeEventListener('selectionchange', this.onSelectionChange);
  }

  protected willUpdate(changedProperties: PropertyValueMap<any> | Map<PropertyKey, unknown>) {
    // On every update: it reads most properties, and the series label, which
    // can change without any of them
    this._renderBraille();
  }

  render() {
    /*@click=${(e: MouseEvent) => {
      const xDist = e.x - this.preRef.value!.offsetLeft;
      const xPct = xDist/this.preRef.value!.offsetWidth;
      // In practice, it seems xPct will never be 1, so it shouldn't be
      // necessary to clamp cellPos to braille.length - 1
      const cellPos = xPct*this.braille.length;
      const cell = Math.floor(cellPos);
      const pos = cellPos - cell;
      this.dispatchEvent(
        new CustomEvent(
          'dotclick',
          {
            bubbles: true,
            composed: true,
            detail: cell*2 + Math.round(pos)
          }
        )
      );
    }}*/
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

  private _renderBraille() {
    if (this.isProp) {
      this._binnedData = [];
      this._braille = proportionalGlyphs(
        this.labeledData ?? '',
        dataCellCount(this.cellCount, this._seriesLabel, this.labelPosition, this.labelGap));
      return;
    }
    const heights = heightCount(this.isSixDot);
    this._binnedData = binData(parseData(this.data ?? ''), heights);
    this._braille = binsToGlyphs(this._binnedData, this.cellLayout, this.bar, heights);
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'fizz-sparkbraille': SparkBraille
  }

}