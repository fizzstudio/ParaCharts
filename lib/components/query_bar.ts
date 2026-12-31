// WHAT A READER CAN ASK, IN THE EXPLORATION BAR: the same questions as the query
// list (query_menu.ts), as icons above the bar's text, which is this element's
// content. Which of the two is used is the setting controlPanel.caption.queryPlace.
//
// A magnifying glass, also a Q, is always there, for readers with a mouse or by
// touch. It opens a pill with the questions' icons. The row that they're in is
// always there too, so the text doesn't move when it opens.
//
// THE KEYS. `q` in the chart comes here, and opens the pill if it's closed. `q`
// here closes it, and goes back. So it opens and closes, but doesn't take two
// presses to ask again after an answer, when the reader is back in the chart with
// the pill still open. Escape goes back, and leaves it open.
//
// THE ANSWER has the question as its title, and its icon is marked, as a tab is,
// until something else is said. The title is what tells touch readers what an
// icon was, since they don't get tooltips.
//
// A toolbar (the WAI-ARIA toolbar pattern): one Tab stop. The arrows, Home, End,
// and an item's first letter move in it. After an answer, focus goes back to the
// chart, so that the reader can move on. But if there's something to do next, such
// as opening the source, that's added below the answer, and focus goes to it. It
// stays until the reader moves in the chart.

import { html, css, nothing, type PropertyValues } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import { ParaComponent } from './paracomponent';
import type { QueryMenuItem } from './query_menu';
import { itemForKey } from '../query/menu_logic';
import type { QueryOperation } from '../query/operations';
import queryIcon from '../assets/query-icon.svg?raw';
import compareIcon from '../assets/query-compare-icon.svg?raw';
import describeIcon from '../assets/query-describe-icon.svg?raw';
import sourceIcon from '../assets/query-source-icon.svg?raw';

const ICONS: Record<QueryOperation['id'], string> = { compare: compareIcon, describe: describeIcon, source: sourceIcon };

export interface QueryAnswer {
  /** What it's about: QueryControls.place */
  place: string;
  /** What can be done next */
  followUps: readonly QueryMenuItem[];
  /** Announce it. Returns what was said, unless announcements are off. */
  say: () => string | undefined;
}

export interface QueryControls {
  /** What the questions are about: "Ask about 2027" */
  heading: string;
  /** The name of the button that shows and hides them */
  toggleLabel: string;
  /** What was announced last, which the bar is showing */
  said: string;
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
  /** The question that was answered last, and what was said */
  @state() protected _answered?: { id: QueryOperation['id']; said: string };
  /** Whether the questions are showing */
  @state() protected _isOpen = false;
  /** The button that Tab comes to, by its position */
  @state() protected _current = 0;

  static styles = css`
    /* The caption's colors, which go with the chart's in every mode */
    :host {
      display: block;
    }
    [role="toolbar"] {
      font-family: var(--caption-font-family);
      font-size: var(--caption-font-size);
      letter-spacing: var(--caption-letter-spacing);
      word-spacing: var(--caption-word-spacing);
    }
    button, a {
      box-sizing: border-box;
      border: 1px solid currentColor;
      background: var(--caption-background, Canvas);
      color: var(--chart-text-color, CanvasText);
      font: inherit;
      letter-spacing: inherit;
      word-spacing: inherit;
      cursor: pointer;
    }
    :is(button, a):focus-visible {
      outline: 2px solid var(--chart-text-color, CanvasText);
      outline-offset: 2px;
    }

    /* The magnifying glass, and the pill that it opens */
    .questions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4em;
      margin-block-end: 0.3em;
    }
    .pill {
      display: flex;
      gap: 0.3em;
      padding: 0.15em;
      border: 1px solid var(--chart-text-color, CanvasText);
      border-radius: 2em;
      background: var(--caption-background, Canvas);
    }
    .questions button {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 1.8em;
      block-size: 1.8em;
      padding: 0;
      border-color: transparent;
      border-radius: 50%;
      line-height: 0;
    }
    .questions svg {
      inline-size: 1.15em;
      block-size: 1.15em;
    }
    .questions button:hover, [aria-expanded] {
      border-color: currentColor;
    }
    /* The one whose answer is showing: reversed */
    [aria-current] {
      background: var(--chart-text-color, CanvasText);
      color: var(--caption-background, Canvas);
    }
    @media (forced-colors: active) {
      [aria-current] {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
      }
    }
    /* Not only dimmed, so that it can be told without seeing the difference in color */
    [aria-disabled="true"] {
      border: 1px dashed currentColor;
      color: color-mix(in srgb, var(--chart-text-color, CanvasText) 65%, var(--caption-background, Canvas));
      cursor: default;
    }
    /* The name, on hover and keyboard focus, as the gears have (ui/gear.ts), but
       below, so that it doesn't cover the next icon */
    .questions button::after {
      content: attr(aria-label);
      position: absolute;
      inset-block-start: calc(100% + 0.45em);
      inset-inline-start: 0;
      padding: 0.15em 0.4em;
      border: 1px solid currentColor;
      border-radius: 0.2em;
      background: var(--caption-background, Canvas);
      color: var(--chart-text-color, CanvasText);
      font-size: 0.8em;
      line-height: 1.3;
      white-space: nowrap;
      opacity: 0;
      pointer-events: none;
      z-index: 1;
    }
    .questions button:is(:hover, :focus-visible)::after {
      opacity: 1;
    }

    /* The question, as the answer's title */
    p {
      margin: 0;
      font-weight: bold;
    }

    /* What can be done next, in words, below the answer */
    [role="group"] {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4em;
      margin-block-start: 0.5em;
    }
    [role="group"] > * {
      max-inline-size: 100%;
      padding: 0.2em 0.6em;
      border-radius: 0.3em;
      text-align: start;
      text-decoration: none;
      overflow-wrap: anywhere;
    }
    [role="group"] > :hover {
      text-decoration: underline;
    }
  `;

  protected get _followUps(): readonly QueryMenuItem[] {
    return this._answer?.place === this.controls.place ? this._answer.followUps : [];
  }

  protected get _elements(): HTMLElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('button, a')];
  }

  // In the order that they're drawn in, as _elements are
  protected get _labels(): string[] {
    const { toggleLabel, operations } = this.controls;
    return [toggleLabel, ...[...this._isOpen ? operations : [], ...this._followUps].map(({ label }) => label)];
  }

  /** The question that the bar's text answers. None once something else has been said, or the reader has moved. */
  protected get _shown() {
    return this._answered && this._answer?.place === this.controls.place && this._answered.said === this.controls.said
      ? this.controls.operations.find(({ id }) => id === this._answered!.id) : undefined;
  }

  protected willUpdate(changed: PropertyValues<this>) {
    // Somewhere else in the chart: start again
    if (changed.has('controls') && this._answer && this._answer.place !== this.controls.place) {
      this._answer = undefined;
      this._current = 0;
    }
  }

  /** Move here from the chart, to the usual question, and show them all. Returns false if there's nothing to ask yet. */
  enter(): boolean {
    if (!this.controls) return false;
    this._isOpen = true;
    void this._moveTo(this._usual, true);
    return true;
  }

  protected get _usual(): number {
    // After the magnifying glass
    return 1 + Math.max(0, this.controls.operations.findIndex(({ isAvailable }) => isAvailable));
  }

  protected _toggle = () => {
    this._isOpen = !this._isOpen;
    this._current = 0;
  };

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
    this._answered = undefined;
    if (followUps.length) {
      this._current = 1 + this.controls.operations.length;
      await this.updateComplete;
      this._elements[this._current]?.focus();
    } else {
      this._current = this._usual;
      this.controls.returnFocus();
    }
    // After focus has moved, so that a screen reader says the answer last
    const said = say();
    if (said !== undefined) this._answered = { id, said };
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
    } else if (event.key.toLowerCase() === 'q') {
      // Not while it's held down, or the press that opened it would close it
      if (!event.repeat) {
        this._isOpen = false;
        this._current = 0;
        this.controls.speak('');
        this.controls.returnFocus();
      }
    } else if (event.key === ' ' && elements[current] instanceof HTMLAnchorElement) {
      // Space already chooses a button, but not a link
      elements[current].click();
    } else {
      // What's below the answer can be in a row, a column, or both, so either pair of arrows moves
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
    if (!this.controls) return html`<slot></slot>`;
    const { heading, toggleLabel, operations } = this.controls;
    const followUps = this._followUps;
    const shown = this._shown;
    const first = 1 + (this._isOpen ? operations.length : 0);
    const current = this._current < first + followUps.length ? this._current : 0;
    const tabIndex = (index: number) => index === current ? 0 : -1;
    // The text and its title are hidden from screen readers, which have heard them
    return html`
      <div role="toolbar" aria-label=${heading} @keydown=${this._onKeydown}>
        <div class="questions">
          <button tabindex=${tabIndex(0)} aria-label=${toggleLabel} aria-expanded=${this._isOpen ? 'true' : 'false'}
            @click=${this._toggle}>${unsafeSVG(queryIcon)}</button>
          ${this._isOpen ? html`
            <div class="pill">
              ${operations.map(({ id, label, isAvailable }, i) => html`
                <button tabindex=${tabIndex(1 + i)} aria-label=${label} aria-disabled=${isAvailable ? nothing : 'true'}
                  aria-current=${id === shown?.id ? 'true' : nothing} @click=${() => this._ask(id)}>${unsafeSVG(ICONS[id])}</button>`)}
            </div>` : nothing}
        </div>
        ${shown ? html`<p aria-hidden="true">${shown.label}</p>` : nothing}
        <slot></slot>
        ${followUps.length ? html`
          <div role="group">
            ${followUps.map((item, i) => item.url
              ? html`<a tabindex=${tabIndex(first + i)} href=${item.url} target="_blank" rel="noopener noreferrer"
                  @click=${() => this._choose(item)}>${item.label}</a>`
              : html`<button tabindex=${tabIndex(first + i)} @click=${() => this._choose(item)}>${item.label}</button>`)}
          </div>` : nothing}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-query-bar': QueryBar;
  }
}
