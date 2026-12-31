import { html, css, TemplateResult, PropertyValues } from 'lit';
import { property, customElement, state } from 'lit/decorators.js';
import { type Unsubscribe } from '@lit-app/state';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { createRef, ref } from 'lit/directives/ref.js';
import { Logger, getLogger } from '@fizz/logger';
import { Highlight, HighlightedSummary } from '@fizz/chartsignal-internal';
import { ParaComponent, type QueryBar } from '../components';
import { factsHTML } from '../common/fact';
import { ParaChart } from '../parachart/parachart';
import { ConfigSetting } from '../config/config_types';
// WORD HIGHLIGHT: payload type of the 'wordStart' notice
import { type WordHighlight } from '../components/aria_live/voicing';
type HoverListener = (event: PointerEvent) => void;

// FONT UNIFICATION (Plan A): CAPTION_FONT_STACKS was here. It moved to
// FONT_STACKS in lib/common/fonts.ts, which chart text and caption text now
// share.

@customElement('para-caption-box')
export class ParaCaptionBox extends ParaComponent {
  private log: Logger = getLogger("ParaCaptionBox");
  protected _lastSpans = new Set<HTMLElement>();
  protected _prevSpanIdx = 0;
  protected _highlightManualOverride = false;

  @property({ attribute: false }) parachart!: ParaChart;

  protected _globalStateChangeUnsub!: Unsubscribe;
  protected _paraStateChangeUnsub!: Unsubscribe;
  protected _spans: HTMLSpanElement[] = [];
  protected _isEBarVisible = false;
  /** Whether the reader has come to the questions, which shows the bar even if it has nothing to say */
  @state() protected _isAsking = false;
  protected _captionRef = createRef<HTMLElement>();
  protected _queryBarRef = createRef<QueryBar>();
  // WORD HIGHLIGHT: the Range this caption box contributes to the shared
  // 'para-tour-word' highlight. CSS.highlights is document-wide, so each
  // caption box adds and removes only its own range rather than replacing the
  // registry entry (keeps multiple charts on a page independent).
  protected _wordRange: Range | null = null;

  static styles = [
    css`
      /* CAPTION SEAL: the page's styles don't reach the caption area. The
         caption box is in the chart's shadow root, so the page's selectors
         can't reach it, but inherited properties cross the shadow boundary
         (color, text alignment, italics, text transform, indent, shadow,
         wrapping, font features, ...). all: initial sets every one of them
         back to its initial value here, so nothing from outside comes in;
         then the caption's own values. It leaves custom properties alone,
         so the --para-* settings and the --caption-* properties ParaChart
         sets still get through, and direction, so right-to-left text works.
         The colors are the chart's (--chart-text-color, --caption-background,
         set by ParaChart), so the caption reads as part of the chart in
         either theme. Our own underlines (none now) would win over the
         text-decoration here as usual; a page's underline on an ancestor
         isn't inherited but drawn across its content, and stops at
         ParaChart's inline-flex figure. An author can let the page's
         styles in (chart.isPageStyled: the page-styled attribute, set in
         render()), for the chart's text too (ParaView's own seal). */
      :host(:not([page-styled])) {
        all: initial;
        display: block;
        /* The caption's font for anything without its own, rather than
           the browser's initial serif */
        font-family: var(--caption-font-family);
        font-size: var(--caption-font-size);
        color: var(--chart-text-color);
        background-color: var(--caption-background);
        text-decoration: none;
      }
      figcaption.external {
        border: var(--caption-border);
      }
      /* EXPLORATION BAR POSITION: the caption and the exploration bar in
         named grid areas, the bar on the side the bar-* class names
         (controlPanel.caption.explorationBarPosition). Beside the caption,
         the caption takes --caption-share of the width (set by ParaChart
         from controlPanel.caption.captionShare), and the bar the rest. */
      #caption-box {
        display: grid;
        grid-template-columns: 1fr;
      }
      #caption-box.bar-right {
        grid-template-areas: "caption bar";
        grid-template-columns: var(--caption-share, 67%) 1fr;
      }
      #caption-box.bar-left {
        grid-template-areas: "bar caption";
        grid-template-columns: 1fr var(--caption-share, 67%);
      }
      #caption-box.bar-bottom {
        grid-template-areas: "caption" "bar";
      }
      #caption-box.bar-top {
        grid-template-areas: "bar" "caption";
      }
      /* The bar off or empty: the caption alone, in one column, so it
         takes the full width */
      #caption-box.solo {
        grid-template-areas: none;
        grid-template-columns: 1fr;
      }
      #caption {
        grid-area: caption;
        padding: 0.25rem;
      }
      #caption-box.solo > * {
        grid-area: auto;
      }
      /* TEXT OPTIONS: caption typography. The --caption-* properties are
         set on the chart's figure by ParaChart (from controlPanel.caption.*,
         or the chart's values where the caption is "same as chart"). */
      #caption, #exploration-bar-text {
        font-family: var(--caption-font-family);
        font-size: var(--caption-font-size);
        font-weight: var(--caption-font-weight);
        letter-spacing: var(--caption-letter-spacing);
        word-spacing: var(--caption-word-spacing);
        line-height: var(--caption-line-height);
      }
      #exploration-bar {
        grid-area: bar;
        background-color: var(--theme-color-light);
        padding: 0.2rem;
        display: var(--exploration-bar-display);
        flex-direction: column;
        gap: 1rem;
        align-items: center;
        justify-content: space-between;
      }
      #exploration-bar-text {
        align-self: flex-start;
        /* Between the answer and the questions' title and icons */
        padding-block-start: 0.5rem;
      }
      /* Several facts */
      #exploration-bar-text :is(p, ul) {
        margin: 0;
      }
      #exploration-bar-text ul {
        padding-inline-start: 1.25em;
      }
      para-query-bar {
        align-self: stretch;
      }
      #caption span.highlight {
        /* Configurable (controlPanel.caption.phraseHighlightColor); was
           var(--theme-color-light) */
        background-color: var(--caption-phrase-highlight-color, var(--theme-color-light));
      }
      #exploration-bar span.highlight {
        background-color: white;
      }
      #exploration-bar.hidden {
        /* Using this rather than 'hidden' attr to override flex display */
        display: none;
      }
      /* WORD HIGHLIGHT: per-word Tour Guide mark, drawn with the CSS Custom
         Highlight API. ::highlight() supports only color, background-color,
         text-decoration, text-shadow and a few others.
         The colors come from --caption-word-highlight-color
         and --caption-word-highlight-text-color, set by ParaChart (from
         controlPanel.caption.wordHighlightColor, else the theme color; the
         text black or white, whichever reads on it, word_highlight.ts). */
      ::highlight(para-tour-word) {
        background-color: var(--caption-word-highlight-color, var(--theme-color));
        color: var(--caption-word-highlight-text-color, white);
      }
    `
  ];

  get highlightManualOverride() {
    return this._highlightManualOverride;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this._paraState.setCaption();
    this._globalStateChangeUnsub = this._globalState.subscribe(() => {
      this.requestUpdate();
    }, '_currentParaState');
    this._paraStateChangeUnsub = this._paraState.subscribe(() => {
      this.requestUpdate();
    }, '_caption');
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._globalStateChangeUnsub();
    this._paraStateChangeUnsub();
    // WORD HIGHLIGHT: don't leave this box's Range in the document-wide registry
    this._clearWord();
  }

  protected updated(_changedProperties: PropertyValues): void {
    if (!this._paraState.config.ui.isTourGuideEnabled) return;
    const spans = this.getSpans();
    this._spans = this._spans.filter(span => spans.includes(span));
    spans.forEach((span, i) => {
      // Only add the listeners once
      if (!this._spans.includes(span)) {
        this._spans.push(span);
        span.addEventListener('pointerenter', (e: PointerEvent) => {
          if (!this._paraState.config.ui.isTourGuideEnabled
            || this.parachart.paraView.ariaLiveRegion.voicing.isSpeaking) return;
          // NB: this requires there be an announcement, so it only works
          // in NH mode
          // const highlight = this._paraState.announcement.highlights[i];
          const highlight = this._paraState.caption.highlights![i];
          this._paraState.postNotice('landmarkStart', highlight);
        });
        // span.addEventListener('pointerleave', (e: PointerEvent) => {
        //   if (!this._paraState.settings.ui.isNarrativeHighlightEnabled) return;
        // });
      }
    });
  }

  /** Whether what the reader can ask is in the exploration bar (controlPanel.caption.queryPlace) */
  protected get _hasQueryBar(): boolean {
    const { isExplorationBarVisible, caption } = this._paraState.config.controlPanel;
    return isExplorationBarVisible && caption.queryPlace === 'explorationBar';
  }

  /**
   * Whether the reader can see this box. While the Control Panel is open, it's in
   * the Captions tab; while it's closed, it's under the chart, or not shown.
   */
  protected get _isInView(): boolean {
    return this.parachart.isControlPanelOpen
      ? this.parachart.controlPanel.isTabActive('captions')
      : this._paraState.config.controlPanel.isCaptionVisible;
  }

  protected _stopAsking = () => {
    // Not when the whole window loses focus, which comes back to the same place
    if (this.ownerDocument.hasFocus()) this._isAsking = false;
  };

  /** Move to what the reader can ask, if it's here, and in view */
  enterQueryBar(): boolean {
    const bar = this._queryBarRef.value;
    if (!this._hasQueryBar || !this._isInView || !bar) return false;
    this._isAsking = true;
    // Shown first, or it can't be focused
    void this.updateComplete.then(() => bar.enter());
    return true;
  }

  clearStatusBar() {
    this.parachart.clearAriaLive();
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting) {
    if (path === 'ui.isTourGuideEnabled' && !newValue) {
      this._prevSpanIdx = 0;
      this._highlightManualOverride = false;
      this._lastSpans.clear();
      // WORD HIGHLIGHT
      this._clearWord();
    }
    // WORD HIGHLIGHT: turning the word highlight off removes any current mark
    if (path === 'ui.isTourGuideWordHighlightEnabled' && !newValue) {
      this._clearWord();
    }
  }

  noticePosted(key: string, value: any, count: number) {
    if (this._paraState.config.ui.isTourGuideEnabled) {
      if (key === 'landmarkStart') {
        const highlight: Highlight = value;
        for (const span of this.getSpans()) {
          if (span.dataset.phrasecode === `${highlight.phrasecode}`) {
            span.classList.add('highlight');
            this._lastSpans.add(span);
          } else {
            span.classList.remove('highlight');
            this._lastSpans.delete(span);
          }
        }
      } else if (key === 'landmarkEnd') {
        // WORD HIGHLIGHT: the word mark always goes when speech ends, even if
        // the phrase stays lit under manual override
        this._clearWord();
        if (!this._highlightManualOverride) {
          for (const span of this._lastSpans) {
            span.classList.remove('highlight');
          }
        }
      // WORD HIGHLIGHT: mark/unmark the word currently being spoken
      } else if (key === 'wordStart') {
        if (this._paraState.config.ui.isTourGuideWordHighlightEnabled) {
          this._showWord(value as WordHighlight);
        }
      } else if (key === 'wordEnd') {
        this._clearWord();
      }
    }
  }

  highlightSpan(next = true) {
    const getMsg = (idx: number) => {
      const div = document.createElement('div');
      div.innerHTML = this._paraState.announcement.html;
      return (div.children[idx] as HTMLElement).innerText;
    };

    const voicing = this.parachart.paraView.ariaLiveRegion.voicing;
    let idx = this._prevSpanIdx;
    if (!this._highlightManualOverride) {
      idx = voicing.highlightIndex ?? -1;
      this._highlightManualOverride = true;
    }
    // idx = Math.min(
    //   this._paraState.announcement.highlights.length - 1,
    //   Math.max(0, idx + (next ? 1 : -1)));
    idx = Math.min(
      this._paraState.caption.highlights!.length - 1,
      Math.max(0, idx + (next ? 1 : -1)));

    this._prevSpanIdx = idx;

    // const highlight = this._paraState.announcement.highlights[idx];
    const highlight = this._paraState.caption.highlights![idx];
    if (this._paraState.config.ui.voicing.isEnabled) {
      //const msg = getMsg(idx);
      const msg = this._captionRef.value!.firstElementChild!.children[idx].textContent;
      voicing.shutUp();
      // WORD HIGHLIGHT: was speakText(msg); speakPhrase also posts per-word
      // notices. msg is this span's textContent, so offsets match the DOM.
      voicing.speakPhrase(msg!, highlight);
    }
    this._paraState.postNotice('landmarkStart', highlight);
  }

  clearSpanHighlights() {
    for (const span of this.getSpans()) {
      span.classList.remove('highlight');
    }
  }

  // WORD HIGHLIGHT: the shared highlight object, created on first use.
  // CSS Custom Highlight API: Chrome/Edge 105+, Safari 17.2+, Firefox 140+;
  // returns null where unsupported, leaving only the phrase highlight.
  // NB: globalThis.Highlight because Highlight from chartsignal shadows the DOM class.
  protected _wordHighlight(): globalThis.Highlight | null {
    if (!('highlights' in CSS)) return null;
    let hl = CSS.highlights.get('para-tour-word');
    if (!hl) {
      hl = new globalThis.Highlight();
      CSS.highlights.set('para-tour-word', hl);
    }
    return hl;
  }

  // WORD HIGHLIGHT: mark one word inside the caption span for its phrase
  protected _showWord(word: WordHighlight) {
    this._clearWord();
    const hl = this._wordHighlight();
    if (!hl || word.length <= 0) return;
    const span = Array.from(this._captionRef.value?.querySelectorAll('span') ?? [])
      .find(s => s.dataset.phrasecode === `${word.phrasecode}`);
    if (!span) return;
    // Walk the span's text nodes to turn phrase offsets into a DOM Range;
    // the word may cross text nodes if the phrase has inline markup
    const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const end = word.offset + word.length;
    let pos = 0;
    let isStartSet = false;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const len = node.textContent!.length;
      if (!isStartSet && word.offset < pos + len) {
        range.setStart(node, word.offset - pos);
        isStartSet = true;
      }
      if (isStartSet && end <= pos + len) {
        range.setEnd(node, end - pos);
        hl.add(range);
        this._wordRange = range;
        return;
      }
      pos += len;
    }
  }

  // WORD HIGHLIGHT: remove only this caption box's range from the shared highlight
  protected _clearWord() {
    if (this._wordRange) {
      this._wordHighlight()?.delete(this._wordRange);
      this._wordRange = null;
    }
  }

  renderSummary(summary: HighlightedSummary | string, idPrefix: string): TemplateResult {
    if (typeof summary === 'string') {
      summary = { text: summary, html: summary };
    }
    return html`
      <article>
        ${unsafeHTML(summary.html)}
      </article>
    `
  }

  getSpans() {
    return Array.from(this.renderRoot.querySelectorAll('span'));
  }

  render() {
    this.style.maxWidth = `${this._paraState.config.chart.width}px`;
    // CAPTION SEAL (static styles): sealed unless the author lets the
    // page's styles in
    this.toggleAttribute('page-styled', this._paraState.config.chart.isPageStyled);
    const announcementTarget = this._paraState.announcement.target;
    const sendToEBar = announcementTarget === 'all' || announcementTarget === 'explorationbar';
    this._isEBarVisible = sendToEBar
      && !!this._paraState.announcement.text
      && this._paraState.announcement.text !== this._paraState.caption.text;
    // The bar shows when it's on and has something to say, or while the reader
    // is choosing what to ask. Empty, it's not shown, nor the magnifying glass.
    const queries = this._hasQueryBar ? this.parachart.paraView?.queryControls : undefined;
    const isBarShown = this._paraState.config.controlPanel.isExplorationBarVisible
      && (this._isEBarVisible || (this._isAsking && !!queries));
    const isCaptionSolo = !isBarShown;
    // Where the bar goes. With the bar hidden, the caption is solo: one
    // column, the full width.
    const position = this._paraState.config.controlPanel.caption.explorationBarPosition;
    // Put together here, not when it's announced, so a change of format shows at once
    const { announcement } = this._paraState;
    const announced = announcement.facts ? { text: announcement.text,
      html: factsHTML(announcement.facts, this._paraState.config.controlPanel.caption.explorationBarFormat) } : announcement;
    const barText = html`
      <div
        id="exploration-bar-text"
        aria-hidden="true"
      >
        ${this._isEBarVisible ? this.renderSummary(announced, 'statusbar') : ''}
      </div>`;
    return html`
      <figcaption class=${this.parachart.isControlPanelOpen ? '' : 'external'}>
        <div id="caption-box" class="bar-${position}${isCaptionSolo ? ' solo' : ''}">
          <div
            ${ref(this._captionRef)}
            id="caption"
          >
            ${this.renderSummary(this._paraState.caption, 'caption')}
          </div>
          <div
            id="exploration-bar"
            class=${isCaptionSolo ? 'hidden' : ''}
          >
            ${queries ? html`
              <para-query-bar
                ${ref(this._queryBarRef)}
                .globalState=${this._globalState}
                .controls=${queries}
                @focusout=${this._stopAsking}
              >${barText}</para-query-bar>` : barText}
            <!-- The History button moved to the Captions tab
                 (description.ts), under the caption -->
          </div>
        </div>
      </figcaption>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-caption-box': ParaCaptionBox;
  }
}