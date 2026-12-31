// WHAT A READER CAN ASK, IN THE EXPLORATION BAR: the same questions as the query
// list (query_menu.ts), as buttons that stay there, below the answer. Which of
// the two is used is the setting controlPanel.caption.queryPlace.
//
// A toolbar (the WAI-ARIA toolbar pattern), not a menu, since it doesn't open or
// close. It's one Tab stop. The arrows, Home, End, and an item's first letter
// move in it. `q` in the chart comes here, and Escape goes back.
//
// After an answer, focus goes back to the chart, so that the reader can move on.
// But if there's something to do next, such as opening the source, that's added
// here, and focus goes to it. It stays until the reader moves in the chart.

import { html, css, nothing, type PropertyValues } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ParaComponent } from './paracomponent';
import type { QueryMenuItem } from './query_menu';
import { itemForKey } from '../query/menu_logic';
import type { QueryOperation } from '../query/operations';

export interface QueryAnswer {
  /** What it's about: QueryControls.place */
  place: string;
  /** What can be done next */
  followUps: readonly QueryMenuItem[];
  /** Announce it */
  say: () => void;
}

export interface QueryControls {
  /** What the questions are about: "Ask about 2027" */
  heading: string;
  /** Different for each place in the chart (placeKey()) */
  place: string;
  operations: readonly { id: QueryOperation['id']; label: string; isAvailable: boolean }[];
  ask: (id: QueryOperation['id']) => QueryAnswer;
  /** Says this with self-voicing, if it's on; '' for silence */
  speak: (text: string) => void;
  /** Puts focus back in the chart */
  returnFocus: () => void;
}

/** @public */
@customElement('para-query-bar')
export class QueryBar extends ParaComponent {
  @property({ attribute: false }) controls!: QueryControls;

  @state() protected _answer?: QueryAnswer;
  /** The button that Tab comes to, by its position */
  @state() protected _current = 0;

  static styles = css`
    /* The caption's colors, which go with the chart's in every mode */
    [role="toolbar"], [role="group"] {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4em;
    }
    [role="toolbar"] {
      font-family: var(--caption-font-family);
      font-size: var(--caption-font-size);
      letter-spacing: var(--caption-letter-spacing);
      word-spacing: var(--caption-word-spacing);
    }
    /* What can be done next, on lines of its own */
    [role="group"] {
      flex-basis: 100%;
    }
    button, a {
      box-sizing: border-box;
      max-inline-size: 100%;
      padding: 0.2em 0.6em;
      border: 1px solid currentColor;
      border-radius: 0.3em;
      background: var(--caption-background, Canvas);
      color: var(--chart-text-color, CanvasText);
      font: inherit;
      letter-spacing: inherit;
      word-spacing: inherit;
      text-align: start;
      text-decoration: none;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    :is(button, a):hover {
      text-decoration: underline;
    }
    /* Not only dimmed, so that it can be told without seeing the difference in color */
    [aria-disabled="true"] {
      border-style: dashed;
      color: color-mix(in srgb, var(--chart-text-color, CanvasText) 65%, var(--caption-background, Canvas));
      cursor: default;
    }
    /* As in the query list: reversed, and outlined for forced colors */
    :is(button, a):focus-visible {
      outline: 2px solid var(--chart-text-color, CanvasText);
      outline-offset: 1px;
      background: var(--chart-text-color, CanvasText);
      color: var(--caption-background, Canvas);
    }
  `;

  protected get _followUps(): readonly QueryMenuItem[] {
    return this._answer?.place === this.controls.place ? this._answer.followUps : [];
  }

  protected get _elements(): HTMLElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('button, a')];
  }

  protected get _labels(): string[] {
    return [...this.controls.operations, ...this._followUps].map(({ label }) => label);
  }

  protected willUpdate(changed: PropertyValues<this>) {
    // Somewhere else in the chart: start again
    if (changed.has('controls') && this._answer && this._answer.place !== this.controls.place) {
      this._answer = undefined;
      this._current = 0;
    }
  }

  /** Move here from the chart, to the usual question. Returns false if there's nothing to ask yet. */
  enter(): boolean {
    if (!this.controls) return false;
    void this._moveTo(this._usual, true);
    return true;
  }

  protected get _usual(): number {
    return Math.max(0, this.controls.operations.findIndex(({ isAvailable }) => isAvailable));
  }

  // Speaking is for readers with self-voicing, and no screen reader
  protected async _moveTo(index: number, isEntering = false) {
    this._current = index;
    await this.updateComplete;
    // Scrolls here, if it's off the screen
    this._elements[index]?.focus();
    // Said together, or the second would interrupt the first
    this.controls.speak(isEntering ? `${this.controls.heading}\r\n${this._labels[index]}` : this._labels[index]);
  }

  protected async _ask(id: QueryOperation['id']) {
    this._answer = this.controls.ask(id);
    const { followUps, say } = this._answer;
    if (followUps.length) {
      this._current = this.controls.operations.length;
      await this.updateComplete;
      this._elements[this._current]?.focus();
    } else {
      this._current = this._usual;
      this.controls.returnFocus();
    }
    // After focus has moved, so that a screen reader says the answer last
    say();
  }

  protected _choose({ choose }: QueryMenuItem) {
    this.controls.returnFocus();
    choose?.();
  }

  protected _onKeydown = (event: KeyboardEvent) => {
    // Silences speech, as it does in the chart
    if (event.key === 'Control') this.controls.speak('');
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const elements = this._elements;
    const current = elements.indexOf(event.target as HTMLElement);
    if (event.key === 'Escape') {
      this.controls.speak('');
      this.controls.returnFocus();
    } else if (event.key === ' ' && elements[current] instanceof HTMLAnchorElement) {
      // Space already chooses a button, but not a link
      elements[current].click();
    } else {
      // The buttons can be in a row, a column, or both, so either pair of arrows moves
      const isRightToLeft = getComputedStyle(this).direction === 'rtl';
      const key = event.key === 'ArrowRight' ? (isRightToLeft ? 'ArrowUp' : 'ArrowDown')
        : event.key === 'ArrowLeft' ? (isRightToLeft ? 'ArrowDown' : 'ArrowUp') : event.key;
      const next = itemForKey(key, current, this._labels);
      if (next === undefined) return;
      void this._moveTo(next);
    }
    event.preventDefault();
    event.stopPropagation();
  };

  render() {
    if (!this.controls) return nothing;
    const { heading, operations } = this.controls;
    const followUps = this._followUps;
    const tabIndex = (index: number) => index === Math.min(this._current, operations.length + followUps.length - 1) ? 0 : -1;
    return html`
      <div role="toolbar" aria-label=${heading} @keydown=${this._onKeydown}>
        ${operations.map(({ id, label, isAvailable }, i) => html`
          <button tabindex=${tabIndex(i)} aria-disabled=${isAvailable ? nothing : 'true'} @click=${() => this._ask(id)}>${label}</button>`)}
        ${followUps.length ? html`
          <div role="group">
            ${followUps.map((item, i) => item.url
              ? html`<a tabindex=${tabIndex(operations.length + i)} href=${item.url} target="_blank" rel="noopener noreferrer"
                  @click=${() => this._choose(item)}>${item.label}</a>`
              : html`<button tabindex=${tabIndex(operations.length + i)} @click=${() => this._choose(item)}>${item.label}</button>`)}
          </div>` : nothing}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-query-bar': QueryBar;
  }
}
