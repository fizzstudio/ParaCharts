// SOURCE DETAILS: where the chart's data came from, opened by the Data tab's
// Source button. Each source has a heading that links to it, and a list of what
// came from it: which values, and beside them, the source's own words, linked to
// where they are on its page, or how the values were obtained. Then come any
// values with no source, such as made-up ones, and any that the manifest doesn't
// account for.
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
    /* All of the content, in one element that scrolls, so that the title and
       OK stay where they are (see the overlay's .content, in ui/dialog.ts) */
    #sources {
      /* The links' hidden text scrolls with it, and doesn't stretch the dialog */
      position: relative;
      align-self: stretch;
      box-sizing: border-box;
      max-inline-size: 42em;
      min-block-size: 0;
      overflow: auto;
      overflow-wrap: break-word;
      padding: 0 0.5rem;
    }
    #sources:focus-visible,
    a:focus-visible {
      outline: 0.15em solid currentColor;
      outline-offset: -0.15em;
    }
    a:focus-visible {
      outline-offset: 0.1em;
    }
    section {
      padding-block: 0.9em;
    }
    section + section {
      border-block-start: 1px solid color-mix(in srgb, currentColor 30%, transparent);
    }
    h3,
    p,
    ul,
    dl,
    dd,
    blockquote {
      margin: 0;
    }
    h3 {
      font-size: inherit;
    }
    /* Who published it, and when, in a row */
    ul {
      display: flex;
      flex-wrap: wrap;
      column-gap: 1.25em;
      padding: 0;
      font-size: 0.9em;
      list-style: none;
    }
    /* Which values, and beside them, what the source says about them */
    dl {
      display: grid;
      grid-template-columns: fit-content(11em) 1fr;
      gap: 0.5em 1.25em;
      margin-block-start: 0.6em;
    }
    dt,
    strong {
      font-weight: bold;
    }
    @media (max-width: 30em) {
      dl {
        grid-template-columns: 1fr;
        row-gap: 0;
      }
      dd + dt {
        margin-block-start: 0.5em;
      }
    }
    a {
      color: var(--theme-color);
      text-decoration-thickness: 1px;
      text-underline-offset: 0.15em;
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

  protected _item({ values, method, notes, confidence, quotes }: SourceItem) {
    const quoted = (words: string) => this._globalState.l10n.message('cpanel.tabs.data.source_dialog.quote', { words });
    return html`
      <dt>${values}</dt>
      <dd>
        ${quotes.map(quote => html`<blockquote>${this._link(quoted(quote.text), quote.url)}</blockquote>`)}
        ${method ? html`<p>${method}</p>` : nothing}
        ${notes.map(note => html`<p>${note}</p>`)}
        ${confidence ? html`<p><strong>${confidence.text}</strong></p>` : nothing}
        ${confidence?.reason ? html`<p>${confidence.reason}</p>` : nothing}
      </dd>`;
  }

  render() {
    const title = this._globalState.l10n.localize('cpanel.tabs.data.source_dialog.title');
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${title}
        .buttons=${[{ tag: 'ok', text: this._okText }]}
      >
        <!-- Focusable, so that the keyboard can scroll it -->
        <div id="sources" role="region" aria-label=${title} tabindex="0">
          ${this.groups.map(({ heading, url, facts, items }) => html`
            <section>
              <h3>${this._link(heading, url)}</h3>
              ${facts.length ? html`<ul role="list">${facts.map(fact => html`<li>${fact}</li>`)}</ul>` : nothing}
              ${items.length ? html`<dl>${items.map(item => this._item(item))}</dl>` : nothing}
            </section>`)}
        </div>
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
