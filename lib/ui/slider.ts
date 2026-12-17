// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Changes from upstream: unused imports and commented-out code removed; a
// `disabled` property, passed to the input (ParaCharts, 2026-12-12, for
// Captions & Descriptions Options); a `hideLabel` property, which leaves the
// label out and names the input with aria-label instead (ParaCharts,
// 2026-12-12, for the Text Options table); a `unit` property, a suffix for
// the shown value, e.g. 'px' (ParaCharts, 2026-12-12); a `description`
// property, passed to the input as its aria-description (ParaCharts,
// 2026-12-16, for the Chart Style dialog's highlights).

import { styles } from './styles';

import { LitElement, html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * Slider bar for modifying a value.
 * @public
 */
@customElement('fizz-slider')
export class Slider extends LitElement {

  /** Label text; a colon is added after it */
  @property()
  label = 'LABEL';

  /** The input's id, unique within this element's shadow root */
  @property({type: String})
  key = 'slider';

  /** Current value. Changes by the user are reported in an `update` event. */
  @property({type: Number})
  set value(value: number) {
    this._value = value;
  }
  get value() {
    return this._value;
  }

  /** Show the value as text after the slider (or after the label, if compact) */
  @property({type: Boolean})
  showValue = false;

  /** Leave the label out, naming the input by aria-label instead, where
   * headings around it show what it is (as in Text Options) */
  @property({type: Boolean}) hideLabel = false;

  /** An accessible description for the focusable element (its
   * aria-description), such as "set by the chart style" */
  @property() description?: string;

  /** Put the label above the slider instead of beside it */
  @property({type: Boolean})
  compact = false;

  /** Ends of the slider's track */
  @property({type: Number})
  min = 0;

  @property({type: Number})
  max = 100;

  /**
   * The range the user may actually choose, inside min..max; the track
   * beyond it is shown but refused. Default: min and max.
   */
  @property({type: Number})
  lowBound?: number;

  @property({type: Number})
  highBound?: number;

  @property({type: Number})
  step = 1;

  /** A unit shown after the value, e.g. 'px' (not with percent) */
  @property()
  unit = '';

  /** Show the value as a percentage (0.5 shows as 50%) */
  @property({type: Boolean})
  percent = false;

  /** Shown but not usable, when the setting has no effect for now */
  @property({type: Boolean})
  disabled = false;

  private inputRef = createRef<HTMLInputElement>();
  private _value = 50;

  static styles = [
    styles,
    css`
      div {
        display: flex;
        flex-direction: row;
        gap: 0.5rem;
        align-items: flex-start;
      }
      div.compact {
        flex-direction: column;
        gap: 0;
      }
      /* ::first-letter only works on block containers */
      label {
        display: inline-block;
      }
      label::first-letter {
        text-transform: var(--first-letter-text-transform, none);
      }
      input {
        width: var(--width, unset);
      }
    `
  ];

  connectedCallback() {
    super.connectedCallback();
    this.lowBound ??= this.min;
    this.highBound ??= this.max;
  }

  private formatLabel() {
    const val = this.value;
    return this.percent ? `${Math.round(val*100)}%` : `${val}${this.unit}`;
  }

  protected render() {
    return html`
      <div
        class=${this.compact ? 'compact' : nothing}
      >
        <!-- No label shown with hideLabel; aria-label on the input names it -->
        ${this.hideLabel ? '' : html`
          <span>
            <label for=${this.key}>${this.label}:</label>
            ${this.showValue && this.compact ? html`
              <output for=${this.key}>
                ${this.formatLabel()}
              </output>
            ` : ''}
          </span>
        `}
        <input
          ${ref(this.inputRef)}
          id=${this.key}
          aria-label=${this.hideLabel ? this.label : nothing}
          aria-description=${this.description ?? nothing}
          type="range"
          min=${this.min} max=${this.max} step=${this.step}
          ?disabled=${this.disabled}
          .value=${this.value}
          @input=${() => {
            // Fires continuously while dragging, so `update` does too
            const newValue = +this.inputRef.value!.value;
            // Values outside lowBound..highBound are refused: the thumb snaps
            // back and no update is sent.
            if (newValue < this.lowBound! || newValue > this.highBound!) {
              this.inputRef.value!.value = this._value.toString();
            } else {
              this._value = +this.inputRef.value!.value;
              this.dispatchEvent(new CustomEvent(
                'update', {bubbles: true, composed: true, detail: this._value}));
              this.requestUpdate();
            }
          }}
        >
        ${this.showValue && (!this.compact || this.hideLabel) ? html`
            <output for=${this.key}>
              ${this.formatLabel()}
            </output>
          ` : ''}
      </div>
    `;
  }

}

declare global {

  interface HTMLElementTagNameMap {
    'fizz-slider': Slider;
  }

}