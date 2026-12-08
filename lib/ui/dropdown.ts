// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Changes from upstream: unused imports and commented-out code removed.
import { LitElement, html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * A select/options component.
 * @public
 */
@customElement('fizz-dropdown')
export class Dropdown extends LitElement {

  /** Text for the associated label element. */
  @property()
  label = 'LABEL';

  /** Optional text for the initial descriptive option. */
  @property()
  placeholder?: string;

  /** Options. */
  @property({type: Array})
  options: string[] = [];

  /** Index of initially selected option; -1 is the placeholder */
  @property({type: Number})
  selected!: number;

  private selectRef = createRef<HTMLSelectElement>();

  static styles = css`
      /* ::first-letter only works on block containers */
      label {
        display: inline-block;
      }
      label::first-letter {
        text-transform: var(--first-letter-text-transform, none);
      }
  `;

  // With no selection given, start on the placeholder if there is one, else
  // on the first option
  connectedCallback() {
    super.connectedCallback();
    if (this.selected === undefined) {
      this.selected = this.placeholder !== undefined ? -1 : 0;
    }
  }

  // Reports a choice as a `select` event whose detail is the option index
  // (-1 for the placeholder)
  protected optionSelected(optionIndex: number) {
    this.dispatchEvent(
      new CustomEvent('select', {
        detail: optionIndex,
        bubbles: true,
        composed: true
      }));
  }

  // The select sits inside its label, which names it without an id
  render() {
    return html`
      <label>
        ${this.label}
        <select
          ${ref(this.selectRef)}
          autocomplete="off"
          @change=${(e: Event) => {
            // Option values are 'opt0', 'opt1', …; the placeholder's is '',
            // reported as -1. (The target is the select, not an option; both
            // have the same `value`.)
            const value = (e.target as HTMLOptionElement).value;
            this.optionSelected(value === '' ? -1 : +value.slice(3));
          }
        }>
          ${
            this.placeholder ? html`
              <option value="">${this.placeholder}</option>
            ` : ''
          }
          ${
            this.options.map((opt, i) => html`
              <option
                value="opt${i}"
                .selected=${i === this.selected}
              >
                ${opt}
              </option>
            `)
          }
        </select>
      </label>
    `;
  }

  /**
   * The selected option's index, not counting the placeholder (-1 if the
   * placeholder is selected).
   */
  // KNOWN ISSUE: this and select() test for a placeholder with
  // `!== undefined`, but render() and select()'s range check test it for
  // truthiness. An empty-string placeholder isn't rendered yet still shifts
  // the indices by one. ParaCharts never passes one.
  get selectedIndex() {
    return this.placeholder !== undefined ?
      this.selectRef.value!.selectedIndex - 1 : this.selectRef.value!.selectedIndex;
  }

  /**
   * Select a specific option by index.
   * @param index - Index of option to select.
   * @remarks
   * If a placeholder is set, passing -1 as the index will select it.
   */
  select(index: number) {
    const min = this.placeholder ? -1 : 0;
    if (index < min || index >= this.options.length) {
      throw new Error(`invalid selection index '${index}'`);
    }
    this.selectRef.value!.selectedIndex = this.placeholder !== undefined ? index + 1 : index;
    this.optionSelected(index);
  }

}

declare global {

  interface HTMLElementTagNameMap {

    'fizz-dropdown': Dropdown;

  }

}