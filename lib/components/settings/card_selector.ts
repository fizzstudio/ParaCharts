import { LitElement, html, css, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { type ButtonDescriptor } from '../../ui';

export interface CardDescriptor extends ButtonDescriptor {
  /** CSS color values — renders a swatch strip when present. */
  swatches?: string[];
  /** SVG template result — replaces the CSS swatch strip when present (e.g. pattern palettes). */
  svgSwatches?: TemplateResult;
  /**
   * An action rather than a choice: drawn as a button that looks like the
   * other cards, outside the radio group (so arrowing through the cards
   * doesn't trigger it), and sends an `action` event with its key instead of
   * `select`.
   */
  isAction?: boolean;
  /**
   * Gives the card an edit button (a pen in a circle) at its top right,
   * with this as its accessible name ("edit palette Ocean"). It sends an
   * `edit` event with the card's key.
   */
  editLabel?: string;
}

@customElement('para-card-selector')
export class CardSelector extends LitElement {

  @property({ attribute: false }) buttons: { [key: string]: CardDescriptor } = {};
  @property() selected: string = '';
  @property({ type: Boolean }) wrap = false;

  static styles = css`
    :host {
      display: block;
    }

    fieldset {
      border: none;
      padding: 0;
      margin: 0;
    }

    legend {
      font-size: 0.8em;
      font-weight: bold;
      margin-bottom: 0.3rem;
    }

    .card-group {
      display: flex;
      gap: 0.3rem;
    }

    /* 5-column grid for 2 rows of palette cards */
    .card-group.wrap {
      display: grid;
      grid-template-columns: repeat(5, auto);
      gap: 0.3rem;
    }

    /* Each card, with its edit button if it has one */
    .card-cell {
      position: relative;
      display: flex;
    }

    .card-cell > .card {
      flex: 1;
    }

    /* A card is a label (a choice) or a button (an action); .card styles
       both alike. font and color are for the button, which doesn't
       inherit them by default. */
    .card {
      display: flex;
      font: inherit;
      color: inherit;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--para-border-color, #aaa);
      border-radius: 4px;
      cursor: pointer;
      position: relative;
      background: transparent;
      box-sizing: border-box;
      transition: transform 300ms ease;
    }

    /* Icon mode: vertical, image on top, label below */
    .card.has-icon {
      flex-direction: column;
      gap: 0.2rem;
      padding: 0.3rem 0.4rem;
      min-width: 3rem;
      height: 3.5rem;
    }

    .card.has-icon img {
      flex: 1;
      width: 2rem;
      height: auto;
      object-fit: contain;
    }

    /* Swatch mode: vertical, label top, color bars below */
    .card.has-swatches {
      flex-direction: column;
      align-items: stretch;
      gap: 0.2rem;
      padding: 0.3rem 0.3rem 0.25rem;
      width: 4rem;
    }

    .card.has-swatches .card-label {
      font-size: 0.65rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }

    .card.has-swatches .swatches {
      display: flex;
      gap: 2px;
      width: 100%;
    }

    .card.has-swatches .swatch {
      flex: 1;
      aspect-ratio: 1;
      height: auto;
      border-radius: 2px;
      border: 1px solid rgba(0, 0, 0, 0.15);
      forced-color-adjust: none;
    }

    .card.has-swatches .swatches svg {
      width: 100%;
      height: auto;
      display: block;
    }

    /* Label-only: compact chip */
    .card.label-only {
      flex-direction: row;
      padding: 0.2rem 0.6rem;
      height: 1.8rem;
      white-space: nowrap;
    }

    .swatches {
      display: flex;
      gap: 2px;
      flex-shrink: 0;
    }

    .swatch {
      width: 0.8rem;
      height: 0.8rem;
      border-radius: 2px;
      border: 1px solid rgba(0, 0, 0, 0.15);
      forced-color-adjust: none;
    }

    .card-label {
      font-size: 0.72em;
      text-align: center;
    }

    .card.selected {
      background-color: var(--theme-color-light, hsl(210.5, 100%, 88%));
      border-color: var(--theme-color-light, hsl(210.5, 100%, 75%));
      font-weight: 700;
      transform: scale(1.05);
      z-index: 1;
    }

    /* The same ring on a choice (its hidden radio has focus) and on an
       action card (the button itself has focus) */
    .card:has(input:focus-visible),
    button.card:focus-visible {
      outline: 2px solid Highlight;
      outline-offset: 1px;
    }

    /* The edit button: a 24px target (WCAG 2.5.8) over the card's top-right
       corner, drawn as a smaller pen in a circle. Above a selected card,
       which is raised to scale it up. */
    .edit {
      position: absolute;
      top: -0.5rem;
      right: -0.5rem;
      z-index: 2;
      width: 1.5rem;
      height: 1.5rem;
      padding: 0;
      border: none;
      border-radius: 50%;
      background: transparent;
      color: CanvasText;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .edit svg {
      width: 1.1rem;
      height: 1.1rem;
    }

    .edit circle {
      fill: Canvas;
      stroke: currentColor;
    }

    .edit:hover circle {
      fill: var(--theme-color-light, hsl(210.5, 100%, 88%));
    }

    .edit:focus-visible {
      outline: 2px solid Highlight;
      outline-offset: 0;
    }

    /* Visually hidden but focusable radio input */
    input {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
  `;

  // An action card was pressed (see CardDescriptor.isAction). Like `select`,
  // it bubbles out of the shadow root for the host page to handle.
  private _action(key: string) {
    this.dispatchEvent(
      new CustomEvent('action', { detail: key, bubbles: true, composed: true })
    );
  }

  // A card's edit button was pressed (see CardDescriptor.editLabel)
  private _edit(key: string) {
    this.dispatchEvent(
      new CustomEvent('edit', { detail: key, bubbles: true, composed: true })
    );
  }

  /** Focus the chosen card (or the first, if none is), e.g. after one is removed */
  focusSelected() {
    const radios = [...this.renderRoot.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    (radios.find(r => r.checked) ?? radios[0])?.focus();
  }

  private _select(key: string) {
    this.dispatchEvent(
      new CustomEvent('select', { detail: key, bubbles: true, composed: true })
    );
  }

  render() {
    const entries = Object.entries(this.buttons);
    return html`
      <fieldset>
        <legend><slot name="legend"></slot></legend>
        <div class="card-group ${this.wrap ? 'wrap' : ''}">
          ${entries.map(([key, desc]) => {
            const isSelected = key === this.selected;
            const hasIcon = !!desc.icon;
            const hasSwatches = !!(desc.swatches?.length || desc.svgSwatches);
            const modeClass = hasIcon ? 'has-icon' : hasSwatches ? 'has-swatches' : 'label-only';
            // What a card shows, the same for a choice and an action
            const contents = html`
                ${hasIcon ? html`<img src=${desc.icon!} alt="">` : nothing}
                ${hasSwatches ? html`
                  <span class="swatches">
                    ${desc.svgSwatches ?? desc.swatches!.map(color => html`
                      <span class="swatch" style="background:${color}"></span>
                    `)}
                  </span>
                ` : nothing}
                <span class="card-label">${desc.label}</span>`;
            // An action: a plain button, not a radio, so arrowing through
            // the choices skips it and it never shows as chosen. Its name is
            // its label; the title is a tooltip.
            if (desc.isAction) {
              return html`
                <div class="card-cell">
                  <button type="button" class="card ${modeClass}"
                    title=${desc.title ?? desc.label}
                    @click=${() => this._action(key)}
                  >${contents}</button>
                </div>
              `;
            }
            // The edit button is beside the label, not in it, so clicking
            // it doesn't also choose the card.
            // `checked` is set as a property, checked against the radio's
            // own state (live()), not as the attribute: once a radio has
            // been clicked, the browser ignores its checked attribute. So
            // when the choice changed from outside (Reset all putting the
            // palette back), the old card's radio stayed checked, and
            // clicking it again sent no change.
            return html`
              <div class="card-cell">
                <label
                  class="card ${modeClass}${isSelected ? ' selected' : ''}"
                  title=${desc.title ?? desc.label}
                >
                  <input
                    type="radio"
                    name="card-selector"
                    .value=${key}
                    .checked=${live(isSelected)}
                    @change=${() => this._select(key)}
                  >
                  ${contents}
                </label>
                ${desc.editLabel ? html`
                  <button type="button" class="edit"
                    aria-label=${desc.editLabel}
                    title=${desc.editLabel}
                    @click=${() => this._edit(key)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                      <circle cx="12" cy="12" r="11" stroke-width="1.5"/>
                      <path d="M7.5 16.5l0.8-3 6.2-6.2 2.2 2.2-6.2 6.2z M13.4 8.4l2.2 2.2"
                        fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
                    </svg>
                  </button>
                ` : nothing}
              </div>
            `;
          })}
        </div>
      </fieldset>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-card-selector': CardSelector;
  }
}
