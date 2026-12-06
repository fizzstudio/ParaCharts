import { html, css, type PropertyValues } from 'lit';
import { ref, createRef } from 'lit/directives/ref.js';
import { property, customElement } from 'lit/decorators.js';
import { ParaComponent } from '../paracomponent';
import { ScreenReaderBridge, type AriaLiveHistoryDialog } from '.';
import { Voicing } from './voicing';
import { styles } from '../../view/styles';
import { type Announcement } from '../../state';
import { HighlightReaderBridge } from './highlightreaderbridge';

@customElement('para-aria-live-region')
export class AriaLive extends ParaComponent {

  @property({type: Object}) announcement: Announcement = { text: '', html: '', highlights: [], startFrom: 0, target: 'all' };

  protected _srb!: HighlightReaderBridge;
  protected _voicing!: Voicing;
  protected _ariaLiveRef = createRef<HTMLElement>();
  protected _history: readonly string[] = [];
  protected _historyDialogRef = createRef<AriaLiveHistoryDialog>();

  get voicing() {
    return this._voicing;
  }

  // @simonvarey: I added this so that `Voicing` could receive `store` and `shadowRoot` for highlighting.
  //   In theory, it should have been possible to add this to `_initAriaLiveRegion`, but that
  //   caused errors when I tried.
  connectedCallback(): void {
    super.connectedCallback();
    this._voicing = new Voicing(this._paraState);
  }

  protected _setHistory(history: readonly string[]) {
    this._history = history;
    this._historyDialogRef.value!.history = history;
  }

  protected willUpdate(changedProperties: PropertyValues) {
    if (changedProperties.has('announcement') && this.announcement.text) {
      const target = this.announcement.target;
      const sendToSR = target === 'all' || target === 'sr' || target === 'voice';
      if (sendToSR) {
        if (this.announcement.clear) {
          this._srb.clear();
        }
        this._srb.renderHighlights(this.announcement.text, this.announcement.highlights);
      }
    }
  }

  protected firstUpdated(_changedProperties: PropertyValues) {
    // XXX the ref should be set at this point, but it isn't for some reason
    this._initAriaLiveRegion(this.shadowRoot?.querySelector('div')!);
  }

  protected _initAriaLiveRegion(element: HTMLElement) {
    ScreenReaderBridge.addAriaAttributes(element);
    element.setAttribute('lang', 'en');
    this._srb = new HighlightReaderBridge(element);

    const observer = new MutationObserver((mutationList) => {
      mutationList.forEach((mutation) => {
        if (mutation.addedNodes.length === 0) {
          return;
        }
        const addCC = mutation.addedNodes[0] as HTMLDivElement;

        const msg = addCC.getAttribute(ScreenReaderBridge.ORIGINAL_TEXT_ATTRIBUTE);
        const highlights = addCC.getAttribute(HighlightReaderBridge.ORIGINAL_HIGHLIGHT_ATTRIBUTE);

        // const timestamp = addCC.getAttribute("data-created")
        // Create a new array rather than mutating it so the assignment can
        // trigger a reactive update of the history dialog.
        this._setHistory([...this._history, msg ?? '']);

        const target = this.announcement.target;
        const sendToSV = target === 'all' || target === 'sv' || target === 'voice';
        if (msg
          && sendToSV
          && this._paraState.config.ui.voicing.isEnabled
          && this._paraState.config.ui.isAnnouncementEnabled) {
          this._voicing.speak(msg, JSON.parse(highlights!));
        }
      })
    });
    observer.observe(element, {
      childList: true
    });
  }

  showHistoryDialog() {
    this._historyDialogRef.value!.show();
  }

  clear() {
    this._srb.clear();
  }

  get lastAnnouncement() {
    return this._srb.lastCreatedElement?.textContent;
  }

  replay() {
    const msg = this.lastAnnouncement;
    if (msg) {
      this._paraState.announce(msg);
    }
  }

  static styles = [
    styles,
    css`
      div {
        white-space: pre-line;
      }
    `
  ];

  render() {
    // XXX hack
    this._voicing.rate = this._paraState.config.ui.voicing.rate;
    // Voicing multiplies the pitch by a downloaded voice's tuning
    this._voicing.pitch = this._paraState.config.ui.voicing.pitch;
    return html`
      <div
        ${ref(this._ariaLiveRef)}
        class="sr-only"
        data-testid="sr-status"
      ></div>
      <para-aria-live-history-dialog
        ${ref(this._historyDialogRef)}
      ></para-aria-live-history-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-aria-live-region': AriaLive;
  }
}