// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Changes from upstream: unused imports and commented-out code removed; a
// `description` property on the group, passed to its fieldset as its
// aria-description (ParaCharts, 2026-12-16, for the Chart Style dialog's
// highlights).

import { styles } from './styles';

import { LitElement, html, css, nothing, type TemplateResult, type PropertyValueMap } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { classMap } from 'lit/directives/class-map.js';

/**
 * One radio button of a `fizz-radiogroup`.
 * @public
 */
export interface ButtonDescriptor {
  /** Label. */
  label: string;
  /** Optional secondary label displayed below the first. */
  subLabel?: string;
  /** Optional label title attribute. */
  title?: string;
  /** Optional icon URL. */
  icon?: string;
}

// BaseRadio and its subclasses are plain classes, not custom elements. Each
// renders one label and input into the RadioGroup's shadow root, so their
// styles are gathered into `RadioGroup.styles`, and `name="radio"` can't
// clash with another group's inputs.
abstract class BaseRadio {

  private _inputRef = createRef<HTMLInputElement>();

  // `key` is also the input's id, so the label's `for` finds it; ids only
  // need to be unique within the group's shadow root
  constructor(
    public key: string, public descriptor: ButtonDescriptor,
    public checked: boolean, public type: 'plain' | 'icon',
    public group: RadioGroup
  ) {
  }

  /** The rendered input; valid only after the group has rendered */
  get input() {
    return this._inputRef.value!;
  }

  // The label's classes; the type class ('plain' or 'icon') picks the styles
  protected classMap(): {[className: string]: any} {
    return {[this.type]: true};
  }

  // A choice is reported as a `select` event from the group, with the
  // button's key as its detail
  render() {
    return html`
      <label class=${classMap(this.classMap())} title=${this.descriptor.title ?? nothing} for=${this.key}>
        <input
          ${ref(this._inputRef)}
          id=${this.key}
          type="radio"
          name="radio"
          .checked=${this.checked}
          @change=${(e: Event) => this.group.dispatchEvent(
            new CustomEvent('select', {bubbles: true, composed: true, detail: this.key}))}
        />
        ${this.content()}
      </label>
    `;
  }

  abstract content(): TemplateResult;

}

/**
 * Vanilla radio button.
 */
class Radio extends BaseRadio {

  static styles = css`
    label.plain {
      display: flex;
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: 0.25rem;
    }
    label.plain.layout-compress {
      flex-direction: column;
      gap: 0;
    }
    label.plain span {
      text-align: center;
    }
    /* The browser's own margin, unless the group starts at the left */
    label.plain:first-child input {
      margin-inline-start: var(--radiogroup-start, revert);
    }
    /* No browser-default start margin in a vertical list, so the buttons
       line up with the checkboxes above and below (as in
       components/settings/checkbox.ts) */
    label.plain.layout-vert input {
      margin-inline-start: 0;
    }
  `;

  constructor(
    key: string, descriptor: ButtonDescriptor,
    checked: boolean,
    group: RadioGroup
  ) {
    super(key, descriptor, checked, 'plain', group);
  }

  // Adds the group's layout, so a 'compress' layout can stack each button
  // above its text
  protected classMap() {
    const cm = super.classMap();
    cm[`layout-${this.group.layout}`] = true;
    return cm;
  }

  content() {
    return html`
      <span class="main">
        ${this.descriptor.label}
      </span>
      ${this.descriptor.subLabel ? html`
        <span class="sub">${this.descriptor.subLabel}</span>
      ` : ''}
    `;
  }

}

/**
 * Tile-style radio button with icon.
 */
class IconRadio extends BaseRadio {

  static styles = css`
    label.icon {
      position: relative;
      /* As wide as the color palettes' cards
         (components/settings/card_selector.ts) */
      width: 4rem;
      height: 3.25rem;
    }
    img {
      width: 2.8rem;
      background: inherit;
    }
    /* The real radio input is invisible but covers the whole tile, so
       clicks and keyboard focus go to it; the tile after it shows the
       checked state (input:checked + .tile, below) */
    label.icon input {
      opacity: 0;
      position: absolute;
      top: 0;
      left: 0;
      height: 100%;
      width: 100%;
      margin: 0;
      cursor: pointer;
    }
    .tile {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      /* Between the icon and its label */
      gap: 0.4rem;
      width: 100%;
      height: 100%;
      border: 2px solid var(--theme-color-light, unset);
      border-radius: 5px;
      padding: 0.3rem;
      transition: transform 300ms ease;
    }
    label.icon span {
      text-align: center;
      font-size: 0.7rem;
      font-weight: 550;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: var(--theme-text-color, unset);
    }
    label.icon input:checked + .tile {
      background-color: var(--theme-color-light, unset);
      border: 2px solid var(--theme-color-light, unset);
      color: var(--theme-text-color, unset);
      font-weight: 700;
      transform: scale(1.1, 1.1);
    }
    label.icon input:checked + .tile span {
      color: var(--theme-text-color, unset);
      background-color: var(--theme-color-light, unset);
    }
  `;

  constructor(
    key: string, descriptor: ButtonDescriptor,
    checked: boolean,
    group: RadioGroup
  ) {
    super(key, descriptor, checked, 'icon', group);
  }

  content() {
    return html`
      <div class="tile">
        ${this.descriptor.icon ? html`
          <img src=${this.descriptor.icon} alt="">
        ` : ''}
        <span>
          ${this.descriptor.label}
          ${this.descriptor.subLabel ? html`<br>${this.descriptor.subLabel}` : ''}
        </span>
      </div>
    `;
  }

}

/**
 * Radio button group.
 * @public
 */
@customElement('fizz-radiogroup')
export class RadioGroup extends LitElement {

  /** Properties of each button, indexed by key. */
  @property({type: Object})
  buttons: {[key: string]: ButtonDescriptor} = {};

  /** Key of checked button. */
  @property()
  selected!: string;

  /** Layout mode. */
  @property()
  layout: 'horiz' | 'compress' | 'vert' = 'horiz';

  /** Enable wrapping. */
  @property({type: Boolean})
  wrap = false;

  /** An accessible description for the group (its fieldset's
   * aria-description), such as "set by the chart style" */
  @property() description?: string;

  // The buttons' renderers, by key; rebuilt on every render
  private radios: {[key: string]: BaseRadio} = {};

  static styles = [
    styles,
    css`
      :host * {
        box-sizing: border-box;
      }
      .wrapper {
        display: flex;
        /* Centered, unless what holds the group starts it at the left, by
           setting these two: --radiogroup-justify: flex-start, and
           --radiogroup-start: 0, the space before the name and the first
           button */
        justify-content: var(--radiogroup-justify, center);
        gap: var(--radiogroup-gap, 0.5rem);
      }
      /* A vertical list starts at the left, like a column of checkboxes,
         instead of being centered (Control Panel Settings, Minimal
         Settings) */
      .wrapper.vert {
        flex-direction: column;
        align-items: flex-start;
        /* Each label on one line: min-content wrapped every label to its
           longest word ("Icon / and / label") */
        width: max-content;
      }
      .wrapper.wrap {
        flex-wrap: wrap;
      }
      fieldset {
        border: var(--border, none);
        padding: 0;
        margin: 0;
      }
      legend {
        border-radius: var(--legend-border-radius, 0.15rem);
        padding: 0.25rem 0.5rem;
        padding-inline-start: var(--radiogroup-start, 0.5rem);
        margin-left: var(--radiogroup-start, auto);
        margin-right: auto;
        background: var(--legend-background, unset);
        color: var(--legend-color, unset);
      }
      /* Its name at the left too, in line with the buttons */
      fieldset.vert legend {
        margin-left: 0;
        padding-inline-start: 0;
      }
    `,
    Radio.styles,
    IconRadio.styles
  ];

  // With nothing selected, the first button is
  connectedCallback() {
    super.connectedCallback();
    this.selected ??= Object.keys(this.buttons)[0];
  }

  protected updated(changedProperties: PropertyValueMap<any> | Map<PropertyKey, unknown>) {
    // The `checked` properties need to get updated when the selection changes.
    // This is the effect clicking a button has. Re-rendering the DOM with
    // changed `checked` attributes doesn't appear to be enough, which I suspect
    // has to do with the way Lit updates the DOM.
    if (changedProperties.has('selected')) {
      for (const [key, radio] of Object.entries(this.radios)) {
        radio.input.checked = key === this.selected;
      }
    }
  }

  // The first button decides the style for all: icon tiles if it has an
  // icon, plain radios if not. Assumes at least one button; an empty
  // `buttons` throws here.
  protected render() {
    const ctor = this.buttons[Object.keys(this.buttons)[0]].icon ?
      IconRadio : Radio;
    this.radios = {};
    for (const [key, desc] of Object.entries(this.buttons)) {
      this.radios[key] = new ctor(key, desc, key === this.selected, this);
    }
    const classes = {
      wrapper: true,
      [this.layout]: true,
      wrap: this.wrap
    };
    return html`
      <!-- The layout as a class here too, so a vertical list's legend can
           line up with it -->
      <fieldset class=${this.layout} aria-description=${this.description ?? nothing}>
        <!-- The group's name comes from the element's slot="legend" child -->
        <legend>
          <slot name="legend"></slot>
        </legend>
        <div class=${classMap(classes)}>
          ${
            Object.entries(this.radios).map(([key, radio]) => radio.render())
          }
        </div>
      </fieldset>
    `;
  }

}

declare global {

  interface HTMLElementTagNameMap {
    'fizz-radiogroup': RadioGroup;
  }

}