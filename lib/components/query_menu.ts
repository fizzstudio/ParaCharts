// THE QUERY LIST: what a reader can ask about where they are in the chart, opened
// by the `q` key. What's in it, and the answers, are in lib/query/operations.ts.
//
// A menu (the WAI-ARIA menu pattern): Up and Down move, and go around; Home and
// End, and typing an item's first letter, jump; Enter or Space chooses; Escape
// closes it. Either way, focus goes back to the chart, which hasn't moved. Tab,
// or focusing or clicking elsewhere, closes it too.
//
// A screen reader says the heading, which is the menu's name, then the item, as
// focus moves. Self-voicing is told what to say, for readers without one.

import { html, css, nothing } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import externalIcon from '../assets/external-link-icon.svg?raw';
import { ParaComponent } from './paracomponent';
import { itemForKey, placeMenu, type Box } from '../query/menu_logic';

export interface QueryMenuItem {
  label: string;
  /** What it does. If it opens a dialog, `returnFocus` is for when that closes; the chart gets focus if it's left out. */
  choose?: (returnFocus?: () => void) => void;
  /** Or the web page that it opens, in a new tab */
  url?: string;
}

/** @public */
@customElement('para-query-menu')
export class QueryMenu extends ParaComponent {
  /** Says this with self-voicing, if it's on; '' for silence */
  @property({ attribute: false }) speak: (text: string) => void = () => {};
  /** Puts focus back where it was */
  @property({ attribute: false }) returnFocus: () => void = () => {};

  @state() protected _heading = '';
  @state() protected _items: readonly QueryMenuItem[] = [];

  static styles = css`
    /* The caption's colors, which go with the chart's in every mode */
    [role="menu"] {
      position: absolute;
      top: var(--query-menu-top, 0);
      left: var(--query-menu-left, 0);
      z-index: 1;
      box-sizing: border-box;
      max-inline-size: min(24em, 100%);
      max-block-size: 100%;
      overflow: auto;
      padding: 0.3em;
      border: 1px solid currentColor;
      border-radius: 0.3em;
      background: var(--caption-background, Canvas);
      color: var(--chart-text-color, CanvasText);
      font-family: var(--chart-font-family);
      font-size: calc(1rem * var(--chart-font-scale, 1));
      letter-spacing: var(--chart-letter-spacing);
      word-spacing: var(--chart-word-spacing);
      box-shadow: 0 2px 6px color-mix(in srgb, currentColor 30%, transparent);
      overflow-wrap: break-word;
    }
    p {
      margin: 0;
      padding: 0.2em 0.6em 0.4em;
      font-weight: bold;
      white-space: pre-line;
    }
    [role="menuitem"] {
      display: block;
      box-sizing: border-box;
      inline-size: 100%;
      padding: 0.3em 0.6em;
      border: none;
      border-radius: 0.2em;
      background: none;
      color: inherit;
      font: inherit;
      letter-spacing: inherit;
      word-spacing: inherit;
      text-align: start;
      text-decoration: none;
      cursor: pointer;
    }
    [role="menuitem"]:hover {
      text-decoration: underline;
    }
    /* On a link to another site */
    .new-tab svg {
      inline-size: 0.8em;
      block-size: 0.8em;
      margin-inline-start: 0.35em;
      vertical-align: -0.05em;
    }
    /* The one that Enter chooses: reversed, for the most contrast there is, and
       outlined, for forced colors, which take the background away */
    [role="menuitem"]:focus {
      outline: 2px solid currentColor;
      outline-offset: 1px;
      background: var(--chart-text-color, CanvasText);
      color: var(--caption-background, Canvas);
    }
  `;

  get isOpen(): boolean {
    return this._items.length > 0;
  }

  protected get _elements(): HTMLElement[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('[role="menuitem"]')];
  }

  /** Open the list beside what it's about, on its first item, or another. Without `about`, it's at the top of the chart. */
  async show(heading: string, items: readonly QueryMenuItem[], about?: Box, start = 0): Promise<void> {
    this._heading = heading;
    this._items = items;
    await this.updateComplete;
    const menu = this.renderRoot.querySelector<HTMLElement>('[role="menu"]');
    const area = this.parentElement?.getBoundingClientRect();
    // Closed again while it was being drawn
    if (!menu || !area) return;
    const { left, top } = placeMenu(about, menu.getBoundingClientRect(), area);
    this.style.setProperty('--query-menu-left', `${left - area.left}px`);
    this.style.setProperty('--query-menu-top', `${top - area.top}px`);
    this._elements[start].focus({ preventScroll: true });
    // Said together, or the second would interrupt the first
    this.speak(`${heading}\r\n${items[start].label}`);
  }

  close(): void {
    this._items = [];
  }

  protected _choose({ choose }: QueryMenuItem) {
    this.close();
    // Before the answer, so that a screen reader says the answer last
    this.returnFocus();
    choose?.();
  }

  protected _onKeydown = (event: KeyboardEvent) => {
    // Silences speech, as it does in the chart
    if (event.key === 'Control') this.speak('');
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const elements = this._elements;
    const current = elements.indexOf(event.target as HTMLElement);
    if (event.key === 'Escape') {
      this.close();
      this.speak('');
      this.returnFocus();
    } else if (event.key === ' ' && this._items[current]?.url) {
      // Space already chooses a button, but not a link
      elements[current].click();
    } else {
      const next = itemForKey(event.key, current, this._items.map(({ label }) => label));
      if (next === undefined) return;
      elements[next].focus({ preventScroll: true });
      this.speak(this._items[next].label);
    }
    event.preventDefault();
    event.stopPropagation();
  };

  protected _onFocusOut = (event: FocusEvent) => {
    // Not when the whole window loses focus, which comes back to the same item
    if (!event.relatedTarget && !this.ownerDocument.hasFocus()) return;
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) this.close();
  };

  render() {
    if (!this.isOpen) return nothing;
    return html`
      <div role="menu" aria-label=${this._heading} @keydown=${this._onKeydown} @focusout=${this._onFocusOut}>
        <p aria-hidden="true">${this._heading}</p>
        ${this._items.map(item => item.url
          ? html`<a role="menuitem" tabindex="-1" href=${item.url} target="_blank" rel="noopener noreferrer"
              @click=${() => this._choose(item)}>${item.label}<span class="new-tab" role="img" aria-label=${this._globalState.l10n.localize('cpanel.footer.new_tab')}>${unsafeSVG(externalIcon)}</span></a>`
          : html`<button role="menuitem" tabindex="-1" @click=${() => this._choose(item)}>${item.label}</button>`)}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-query-menu': QueryMenu;
  }
}
