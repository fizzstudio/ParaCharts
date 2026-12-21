import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { createRef } from 'lit/directives/ref.js';
import { ControlPanelTabPanel } from './tab_panel';
import '../../components/aria_live';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
// The History icon's markup as a string (Vite's ?raw), drawn inline with
// unsafeSVG so it takes the button's text color (fill="currentColor"); an
// <img> couldn't. The file is our own asset, not user input.
import historyIcon from '../../assets/history-icon.svg?raw';

// THE CAPTIONS TAB (was Description): the caption box, moved in here while
// the Control Panel is open (and while it's closed, if the caption isn't
// visible: controlPanel.isCaptionVisible), and under it, the Captions &
// Descriptions button, for Captions & Descriptions Options (hosted by the
// Control Panel), and the History button, for the exploration history. Both
// were on the caption box (History) or the Audio and Chart tabs (the
// caption's options); being on this tab, they show only while the panel is
// open.

@customElement('para-description-panel')
export class DescriptionPanel extends ControlPanelTabPanel {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-21 (Captions tab): it shows two buttons and their
  // localized labels. The caption box inside it isn't drawn by this render
  // (internalizeCaptionBox() moves the element in), and renders on its own.
  static rendersOnStateReads = true;

  @property() caption = '';
  @property() visibleStatus = '';

  //protected _ariaLiveRegionRef = createRef<AriaLive>();
  protected _captionBoxWrapperRef = createRef<HTMLElement>();

  static styles = [
    ...ControlPanelTabPanel.styles,
    css`
      #description {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }
      /* The two buttons, side by side under the caption */
      .caption-buttons {
        display: flex;
        gap: 0.5rem;
        align-items: center;
        margin-top: 0.5rem;
      }
      .caption-buttons button::first-letter {
        text-transform: capitalize;
      }
      /* The History button is an icon (a clock with a turning arrow), named
         by aria-label and title. It keeps the panel's button look, but is
         square. */
      .caption-buttons button.history {
        min-width: 0;
        padding: 0.3em;
        line-height: 0;
      }
      .caption-buttons button.history svg {
        width: 1.25em;
        height: 1.25em;
      }
    `
  ];

  // get ariaLiveRegion() {
  //   return this._ariaLiveRegionRef.value!;
  // }

  // Where the caption box starts: in this tab if the panel starts open, or
  // if the caption isn't visible (it stays in the closed panel, out of
  // sight); otherwise outside, under the chart
  positionCaptionBox() {
    if (this._controlPanel.config.isControlPanelDefaultOpen
      || !this._controlPanel.config.isCaptionVisible) {
      this.internalizeCaptionBox();
    } else {
      this._controlPanel.externalizeCaptionBox();
    }
  }


  // get speechRate() {
  //   return this._controller.voice.rate;
  // }

  // set speechRate(rate: number) {
  //   this._controller.voice.rate = rate;
  // }

  clearStatusBar() {
    this._controlPanel.paraChart.clearAriaLive();
    // this.clearAriaLive();
  }

  // clearAriaLive() {
  //   this._ariaLiveRegionRef.value!.clear();
  // }

  // protected _showAriaLiveHistory() {
  //   this._ariaLiveRegionRef.value!.showHistoryDialog();
  // }

  internalizeCaptionBox() {
    this.renderRoot.querySelector('#wrapper')!.append(this.controlPanel.paraChart.captionBox);
  }

  // The localized "history", capitalized (the icon button's name and tooltip)
  protected _historyLabel(): string {
    const text = this._globalState.l10n.localize('cpanel.tabs.description.history');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <div id="wrapper"></div>
      <div class="caption-buttons">
        <button @click=${() => this.controlPanel.showCaptionDialog()}>
          ${l10n.localize('cpanel.tabs.description.captions_and_descriptions')}
        </button>
        <!-- An icon only: aria-label names it for screen readers, title for
             everyone else; the SVG is aria-hidden -->
        <button
          class="history"
          aria-label=${this._historyLabel()}
          title=${this._historyLabel()}
          @click=${() => this.controlPanel.paraChart.showAriaLiveHistory()}
        >${unsafeSVG(historyIcon)}</button>
      </div>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-description-panel': DescriptionPanel;
  }
}