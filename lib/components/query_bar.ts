// WHAT A READER CAN ASK, IN THE EXPLORATION BAR: the same questions as the query
// list (query_menu.ts), as icons with the bar's text, which is this element's
// content. Which of the two is used is the setting controlPanel.caption.queryPlace.
//
// A magnifying glass, also a Q, is always there, for readers with a mouse or by
// touch. It's in the corner, with the text around it. It's also the end of a pill,
// which opens beside it with the questions' icons. The pill is above the text then,
// on the same line as the answer's title.
//
// THE KEYS. `q` in the chart comes here, opens the pill if it's closed, and asks
// the usual question at once: comparing, if there's something selected to compare
// with, or else describing. `q`
// here closes it, and goes back, and so does the magnifying glass. The bar then
// has what's said at that place in the chart, in place of the answer. Escape goes
// back too, but leaves the pill open, and the answer there.
//
// THE ANSWER has the question as its title, and its icon is marked, as a tab is,
// until something else is said. The title is what tells touch readers what an
// icon was, since they don't get tooltips.
//
// A toolbar (the WAI-ARIA toolbar pattern): one Tab stop. The arrows, Home, End,
// and an item's first letter move in it. Focus stays here, so that the reader can
// ask one question after another, until they press `q` or Escape, or Tab or click
// elsewhere. If there's something to do after an answer, such as opening the
// source, that's added below it, and focus goes to it. It stays until the reader
// moves in the chart.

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
import externalIcon from '../assets/external-link-icon.svg?raw';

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
  /** The question that `q` asks */
  usual: QueryOperation['id'];
  operations: readonly { id: QueryOperation['id']; label: string; isAvailable: boolean }[];
  ask: (id: QueryOperation['id']) => QueryAnswer;
  /** Says this with self-voicing, if it's on; '' for silence */
  speak: (text: string) => void;
  /** Announce where the reader is, as when they moved there */
  sayPlace: () => void;
  /** Puts focus back in the chart */
  returnFocus: () => void;
}

/** @public */
@customElement('para-query-bar')
export class QueryBar extends ParaComponent {
  @property({ attribute: false }) controls!: QueryControls;

  @state() protected _answer?: QueryAnswer;
  /** The question that was asked last */
  protected _question?: QueryOperation['id'];

  /** The question that was answered last, and what was said */
  @state() protected _answered?: { id: QueryOperation['id']; said: string };
  /** Whether the questions are showing */
  @state() protected _isOpen = false;
  /** The button that Tab comes to, by its position */
  @state() protected _current = 0;

  static styles = css`
    /* The theme's colors, as the Control Panel's tabs have. The text has the
       caption's font. */
    :host {
      display: block;
    }
    [role="toolbar"] {
      /* Holds the floating pill, even beside a short text */
      display: flow-root;
      font-family: var(--caption-font-family);
      font-size: var(--caption-font-size);
      letter-spacing: var(--caption-letter-spacing);
      word-spacing: var(--caption-word-spacing);
    }
    button, a {
      box-sizing: border-box;
      border: 1px solid currentColor;
      background: var(--theme-contrast-color, Canvas);
      color: var(--theme-color, CanvasText);
      font: inherit;
      letter-spacing: inherit;
      word-spacing: inherit;
      cursor: pointer;
    }
    :is(button, a):focus-visible {
      outline: 2px solid var(--theme-color, CanvasText);
      /* Inside the pill's padding */
      outline-offset: 1px;
    }

    /* Closed, the pill is only the magnifying glass, which the title and text go
       around. Open, it's on a line with the title, above the text. The magnifying
       glass stays in the same place. */
    .head {
      display: contents;
    }
    .head.open {
      display: flex;
      /* The pill comes first, for the closed one to float beside the title */
      flex-flow: row-reverse wrap;
      align-items: center;
      gap: 0.2em 0.4em;
      margin-block-end: 0.2em;
    }
    .pill {
      display: flex;
      /* In whole pixels, so that rounding doesn't put the buttons off center */
      gap: 4px;
      padding: 4px;
      /* Only seen in forced colors, which take the background away */
      border: 1px solid transparent;
      border-radius: 2em;
      background: var(--theme-contrast-color, Canvas);
    }
    .head:not(.open) > .pill {
      float: inline-end;
      /* No bigger than its button. The margins are the open pill's padding and
         border, so that the button is in the same place either way. */
      padding: 0;
      border: none;
      margin-block-start: 5px;
      margin-inline: 0.4em 5px;
      background: none;
    }
    .head:not(.open) > .pill > button:not(:hover, :focus-visible) {
      background: none;
    }
    .open > .pill {
      /* In a very narrow bar, on more than one line */
      flex-wrap: wrap;
      max-inline-size: 100%;
      box-sizing: border-box;
    }
    .pill button {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      /* 24 pixels is the least that WCAG allows, for touch */
      inline-size: max(1.4em, 24px);
      block-size: max(1.4em, 24px);
      margin: 0;
      padding: 0;
      border-color: transparent;
      border-radius: 50%;
      line-height: 0;
    }
    .pill svg {
      display: block;
      inline-size: 0.875em;
      block-size: 0.875em;
    }
    .pill button:hover {
      border-color: currentColor;
    }
    /* The one whose answer is showing: reversed */
    [aria-current] {
      background: var(--theme-color, CanvasText);
      color: var(--theme-contrast-color, Canvas);
    }
    @media (forced-colors: active) {
      [aria-current] {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
      }
    }
    /* Not only dimmed, so that it can be told without seeing the difference in color */
    .pill [aria-disabled="true"] {
      border: 1px dashed currentColor;
      color: color-mix(in srgb, var(--theme-color, CanvasText) 65%, var(--theme-contrast-color, Canvas));
      cursor: default;
    }
    /* The name, on hover and keyboard focus, as the gears have (ui/gear.ts), but
       below the icon, so that it doesn't cover the next one */
    .pill button::after {
      content: attr(aria-label);
      position: absolute;
      inset-block-start: calc(100% + 0.45em);
      left: 50%;
      translate: -50% 0;
      padding: 0.15em 0.4em;
      border: 1px solid currentColor;
      border-radius: 0.2em;
      background: var(--theme-contrast-color, Canvas);
      color: var(--theme-color, CanvasText);
      font-size: 0.8em;
      line-height: 1.3;
      white-space: nowrap;
      opacity: 0;
      pointer-events: none;
      z-index: 1;
    }
    /* The last one's ends where it does, to stay in the bar */
    .pill button:last-child::after {
      left: auto;
      inset-inline-end: 0;
      translate: none;
    }
    .pill button:is(:hover, :focus-visible)::after {
      opacity: 1;
    }

    /* The question, as the answer's title */
    p {
      margin: 0;
    }
    .open > p {
      /* As wide as its words, so that if there's no room beside the pill, it goes
         below it, and doesn't break */
      flex: 1 0 auto;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
    }

    /* What can be done next, in words, below the answer */
    [role="group"] {
      clear: both;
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
    /* On a link to another site */
    .new-tab svg {
      inline-size: 0.8em;
      block-size: 0.8em;
      margin-inline-start: 0.35em;
      vertical-align: -0.05em;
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
    return [...this._isOpen ? operations : [], { label: toggleLabel }, ...this._followUps].map(({ label }) => label);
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

  /** Move here from the chart, open the pill, and ask the usual question. Returns false if there's nothing to ask yet. */
  enter(): boolean {
    if (!this.controls) return false;
    this._isOpen = true;
    void this._ask(this.controls.usual);
    return true;
  }

  /** The magnifying glass's position, at the end of the pill */
  protected get _toggleIndex(): number {
    return this._isOpen ? this.controls.operations.length : 0;
  }

  protected _toggle = () => {
    if (this._isOpen) {
      this._close();
      return;
    }
    this._isOpen = true;
    // Focus stays on it
    this._current = this._toggleIndex;
  };

  /** Close the pill, and go back to the chart, with what's said there in place of the answer */
  protected _close() {
    const hasAsked = !!this._question;
    this._isOpen = false;
    this._current = 0;
    this._question = this._answer = this._answered = undefined;
    this.controls.speak('');
    this.controls.returnFocus();
    if (hasAsked) this.controls.sayPlace();
  }

  // Speaking is for readers with self-voicing, and no screen reader
  protected async _moveTo(index: number) {
    this._current = index;
    await this.updateComplete;
    // Scrolls here, if it's off the screen
    this._elements[index]?.focus();
    this.controls.speak(this._labels[index]);
  }

  protected async _ask(id: QueryOperation['id']) {
    this._question = id;
    this._answer = this.controls.ask(id);
    const { followUps, say } = this._answer;
    this._answered = undefined;
    this._current = followUps.length ? this._toggleIndex + 1 : this._questionIndex;
    await this.updateComplete;
    // Scrolls here, if it's off the screen
    this._elements[this._current]?.focus();
    // After focus has moved, so that a screen reader says the answer last
    const said = say();
    if (said !== undefined) this._answered = { id, said };
  }

  /** Where the last question's icon is, or the magnifying glass, if the pill is closed */
  protected get _questionIndex(): number {
    return this._isOpen ? this.controls.operations.findIndex(({ id }) => id === this._question) : 0;
  }

  protected _focusQuestion = () => {
    this._current = this._questionIndex;
    this._elements[this._current]?.focus();
  };

  protected _choose({ choose }: QueryMenuItem) {
    // First, since what can be done next can go, such as when it selects something
    this._focusQuestion();
    choose?.(this._focusQuestion);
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
      if (!event.repeat) this._close();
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
    const toggle = this._toggleIndex;
    const first = toggle + 1;
    const current = this._current < first + followUps.length ? this._current : 0;
    const tabIndex = (index: number) => index === current ? 0 : -1;
    // The text and its title are hidden from screen readers, which have heard them
    return html`
      <div role="toolbar" aria-label=${heading} @keydown=${this._onKeydown}>
        <div class="head${this._isOpen ? ' open' : ''}">
          <div class="pill">
            ${this._isOpen ? operations.map(({ id, label, isAvailable }, i) => html`
              <button tabindex=${tabIndex(i)} aria-label=${label} aria-disabled=${isAvailable ? nothing : 'true'}
                aria-current=${id === shown?.id ? 'true' : nothing} @click=${() => this._ask(id)}>${unsafeSVG(ICONS[id])}</button>`) : nothing}
            <button tabindex=${tabIndex(toggle)} aria-label=${toggleLabel} aria-expanded=${this._isOpen ? 'true' : 'false'}
              @click=${this._toggle}>${unsafeSVG(queryIcon)}</button>
          </div>
          ${shown ? html`<p aria-hidden="true">${shown.label}</p>` : nothing}
        </div>
        <slot></slot>
        ${followUps.length ? html`
          <div role="group">
            ${followUps.map((item, i) => item.url
              ? html`<a tabindex=${tabIndex(first + i)} href=${item.url} target="_blank" rel="noopener noreferrer">${item.label}<span class="new-tab" role="img" aria-label=${this._globalState.l10n.localize('cpanel.footer.new_tab')}>${unsafeSVG(externalIcon)}</span></a>`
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
