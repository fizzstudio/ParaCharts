// SOURCE DETAILS: where the chart's data came from, opened by the Data tab's
// Source details button. Each source has a heading that links to it, and a list
// of what came from it: which values, how they were obtained, and the source's
// own words, linked to where they are on its page. Then come any values with no
// source, such as made-up ones, and any that the manifest doesn't account for.
// What it says is worked out in common/provenance.ts.

import { html, css, nothing } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { type Ref, ref, createRef } from 'lit/directives/ref.js';
import { ParaComponent } from '../../components';
import type { SourceGroup, SourceItem } from '../../common/provenance';
import { dialogLayoutStyles } from '../../ui';
import * as ui from '../../ui';

/** @public */
@customElement('para-sources-dialog')
export class SourcesDialog extends ParaComponent {
  protected _dialogRef: Ref<ui.Dialog> = createRef();

  @property({ attribute: false }) groups: readonly SourceGroup[] = [];

  static styles = [dialogLayoutStyles, css`
    section {
      max-width: 40em;
      overflow-wrap: anywhere;
    }
    section + section {
      margin-block-start: 1rem;
    }
    h3,
    p,
    ul,
    blockquote {
      margin: 0;
    }
    h3 {
      font-size: inherit;
    }
    ul {
      margin-block-start: 0.4em;
      padding-inline-start: 1.5em;
    }
    li + li {
      margin-block-start: 0.4em;
    }
    blockquote {
      padding-inline-start: 0.75em;
      border-inline-start: 0.2em solid var(--theme-color);
    }
    a {
      color: var(--theme-color);
    }
    a:focus-visible {
      outline: 0.15em solid currentColor;
      outline-offset: 0.15em;
    }
    /* Read by screen readers, not shown */
    .new-tab {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `];

  // In a new tab, so that the reader doesn't leave the page the chart is on.
  // The page isn't told where the reader came from.
  protected _link(text: string, url?: string) {
    if (!url) return text;
    return html`<a href=${url} target="_blank" rel="noopener noreferrer">${text}<span
      class="new-tab"> ${this._globalState.l10n.localize('cpanel.footer.new_tab')}</span></a>`;
  }

  protected _item({ text, notes, quotes }: SourceItem) {
    const quoted = (words: string) => this._globalState.l10n.message('cpanel.tabs.data.source_dialog.quote', { words });
    return html`
      <li>
        <p>${text}</p>
        ${notes.map(note => html`<p>${note}</p>`)}
        ${quotes.map(quote => html`<blockquote>${this._link(quoted(quote.text), quote.url)}</blockquote>`)}
      </li>`;
  }

  render() {
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${this._globalState.l10n.localize('cpanel.tabs.data.source_dialog.title')}
        .buttons=${[{ tag: 'ok', text: this._okText }]}
      >
        ${this.groups.map(({ heading, url, facts, items }) => html`
          <section>
            <h3>${this._link(heading, url)}</h3>
            ${facts.map(fact => html`<p>${fact}</p>`)}
            ${items.length ? html`<ul>${items.map(item => this._item(item))}</ul>` : nothing}
          </section>`)}
      </fizz-dialog>
    `;
  }

  async show() {
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-sources-dialog': SourcesDialog;
  }
}
