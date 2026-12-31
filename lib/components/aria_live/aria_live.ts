import { html, css, type PropertyValues } from 'lit';
import { ref, createRef } from 'lit/directives/ref.js';
import { property, customElement } from 'lit/decorators.js';
import { ParaComponent } from '../paracomponent';
import { ScreenReaderBridge, type AriaLiveHistoryDialog } from '.';
import { Voicing } from './voicing';
import { readerIsAt } from './reader_presence';
import { styles } from '../../view/styles';
import { type Announcement } from '../../state';
import { HighlightReaderBridge } from './highlightreaderbridge';
// Delivers announcements to the screen reader bridge, holding one made
// before the first render, when there's no bridge yet
import { deliverAnnouncement } from './deliver_announcement';

@customElement('para-aria-live-region')
export class AriaLive extends ParaComponent {

  @property({type: Object}) announcement: Announcement = { text: '', html: '', highlights: [], startFrom: 0, target: 'all' };

  // Undefined until firstUpdated() makes it
  protected _srb?: HighlightReaderBridge;
  protected _voicing!: Voicing;
  protected _ariaLiveRef = createRef<HTMLElement>();
  protected _history: readonly string[] = [];
  // Said since the last announcement, as a menu's name
  protected _saidOtherwise?: string;
  protected _historyDialogRef = createRef<AriaLiveHistoryDialog>();

  get voicing() {
    return this._voicing;
  }

  // @simonvarey: I added this so that `Voicing` could receive `store` and `shadowRoot` for highlighting.
  //   In theory, it should have been possible to add this to `_initAriaLiveRegion`, but that
  //   caused errors when I tried.
  connectedCallback(): void {
    super.connectedCallback();
    // READER PRESENCE: self-voicing speaks only while the reader is at this
    // chart (reader_presence.ts)
    this._voicing = new Voicing(this._paraState, undefined, () => readerIsAt(this));
  }

  protected _setHistory(history: readonly string[]) {
    this._history = history;
    this._historyDialogRef.value!.history = history;
  }

  protected willUpdate(changedProperties: PropertyValues) {
    if (changedProperties.has('announcement')) {
      this._saidOtherwise = undefined;
      // Before the first render there's no bridge yet (it's made in
      // firstUpdated), so an announcement made while the chart loads is
      // held in this.announcement and delivered by firstUpdated, instead of
      // throwing here. See deliverAnnouncement().
      deliverAnnouncement(this._srb, this.announcement);
    }
  }

  protected firstUpdated(_changedProperties: PropertyValues) {
    // XXX the ref should be set at this point, but it isn't for some reason
    this._initAriaLiveRegion(this.shadowRoot?.querySelector('div')!);
    // Deliver an announcement that arrived before the bridge existed. The
    // MutationObserver set up above is already watching, so it goes into the
    // history and to self-voicing as any other announcement does.
    deliverAnnouncement(this._srb, this.announcement);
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

  // Before the first render there's nothing to clear or read back
  clear() {
    this._srb?.clear();
  }

  // Undefined before the first render, when there's no bridge yet
  get lastAnnouncement() {
    return this._saidOtherwise ?? this._srb?.lastCreatedElement?.textContent;
  }

  /**
   * Keep something for the reader to repeat, and in the history, without
   * announcing it: the screen reader has it already, as the name of a menu
   */
  noteSaid(text: string) {
    this._saidOtherwise = text;
    this._setHistory([...this._history, text]);
  }

  replay() {
    const msg = this.lastAnnouncement;
    if (msg) {
      // In lines if it was a list, to show as one again
      const lines = msg.split(/\s*\r?\n/);
      this._paraState.announce(lines.length > 1 ? lines : msg);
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
        .globalState=${this._globalState}
      ></para-aria-live-history-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-aria-live-region': AriaLive;
  }
}