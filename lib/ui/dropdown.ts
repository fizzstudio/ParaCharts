// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Changes from upstream: unused imports and commented-out code removed; an
// empty-string placeholder counts as none everywhere (upstream didn't render it but
// still shifted the option indices by one); a `disabled` property, passed to the
// select (ParaCharts, 2026-12-12, for Text Options); a `hideLabel`
// property, which leaves the label text out and names the select with
// aria-label instead (ParaCharts, 2026-12-12, for the Text Options table); a
// `description` property, passed to the select as its aria-description
// (ParaCharts, 2026-12-16, for the Chart Style dialog's highlights);
// --dropdown-max-width and --dropdown-font-family (ParaCharts, 2026-12-28, for
// the Style tab).
import { LitElement, html, css, nothing } from 'lit';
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

  /** Leave the label text out, naming the select by aria-label instead,
   * where headings around it show what it is (as in Text Options) */
  @property({type: Boolean})
  hideLabel = false;

  /** Optional text for the initial descriptive option. */
  @property()
  placeholder?: string;

  /** Options. */
  @property({type: Array})
  options: string[] = [];

  /** Index of initially selected option; -1 is the placeholder */
  @property({type: Number})
  selected!: number;

  /** Whether the select is disabled: shown, but can't be changed */
  @property({type: Boolean})
  disabled = false;

  /** An accessible description for the focusable element (its
   * aria-description), such as "set by the chart style" */
  @property() description?: string;

  private selectRef = createRef<HTMLSelectElement>();

  static styles = css`
      /* ::first-letter only works on block containers */
      label {
        display: inline-block;
      }
      label::first-letter {
        text-transform: var(--first-letter-text-transform, none);
      }
      /* Where room is short, what holds the dropdown can limit its width;
         a longer choice is cut off with an ellipsis, and the open list
         still shows it whole */
      select {
        max-width: var(--dropdown-max-width, none);
        font-family: var(--dropdown-font-family, revert);
        text-overflow: ellipsis;
      }
  `;

  // Whether the placeholder option is rendered. Every placeholder test uses
  // this, so an empty-string placeholder counts as none everywhere, not
  // only in render().
  protected get _hasPlaceholder(): boolean {
    return !!this.placeholder;
  }

  // With no selection given, start on the placeholder if there is one, else
  // on the first option
  connectedCallback() {
    super.connectedCallback();
    if (this.selected === undefined) {
      this.selected = this._hasPlaceholder ? -1 : 0;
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
        ${this.hideLabel ? '' : this.label}
        <select
          ${ref(this.selectRef)}
          aria-label=${this.hideLabel ? this.label : nothing}
          aria-description=${this.description ?? nothing}
          autocomplete="off"
          ?disabled=${this.disabled}
          @change=${(e: Event) => {
            // Option values are 'opt0', 'opt1', …; the placeholder's is '',
            // reported as -1. (The target is the select, not an option; both
            // have the same `value`.)
            const value = (e.target as HTMLOptionElement).value;
            this.optionSelected(value === '' ? -1 : +value.slice(3));
          }
        }>
          ${
            this._hasPlaceholder ? html`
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
  get selectedIndex() {
    return this._hasPlaceholder ?
      this.selectRef.value!.selectedIndex - 1 : this.selectRef.value!.selectedIndex;
  }

  /**
   * Select a specific option by index.
   * @param index - Index of option to select.
   * @remarks
   * If a placeholder is set, passing -1 as the index will select it.
   */
  select(index: number) {
    const min = this._hasPlaceholder ? -1 : 0;
    if (index < min || index >= this.options.length) {
      throw new Error(`invalid selection index '${index}'`);
    }
    this.selectRef.value!.selectedIndex = this._hasPlaceholder ? index + 1 : index;
    this.optionSelected(index);
  }

}

declare global {

  interface HTMLElementTagNameMap {

    'fizz-dropdown': Dropdown;

  }

}