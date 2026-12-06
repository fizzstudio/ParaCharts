//import { styles } from '../../styles';
import { ControlPanelTabPanel } from './tab_panel';
import { SoniSettingsDialog, CaptionsDialog, VoicesDialog } from '../dialogs';
import '../dialogs';

import {
  html, css,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

@customElement('para-audio-panel')
export class AudioPanel extends ControlPanelTabPanel {

  protected _soniDialogRef = createRef<SoniSettingsDialog>();
  // CAPTIONS DIALOG
  protected _captionsDialogRef = createRef<CaptionsDialog>();
  protected _voicesDialogRef = createRef<VoicesDialog>();

  static styles = [
    ...ControlPanelTabPanel.styles,
    css`
      #voicing,
      #sonification,
      #narrative,
      .control-column {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: flex-start;
        align-items: center;
        gap: 0.5em;
      }
      button::first-letter {
        text-transform: capitalize;
      }

    `
  ];

  connectedCallback() {
    super.connectedCallback();
    this._paraState.settingControls.insert('ui.voicing.isEnabled');
    this._paraState.settingControls.insert('ui.voicing.rate');
    this._paraState.settingControls.insert('ui.isAnnouncementEnabled');
    this._paraState.settingControls.insert('sonification.isSonificationEnabled');
    this._paraState.settingControls.insert('ui.isTourGuideEnabled');
    this._paraState.settingControls.insert('ui.isTourGuidePaused');
    // CAPTIONS DIALOG: the per-word highlight checkbox that was inserted here
    // moved into the Captions dialog (CaptionsDialog.connectedCallback)
  }

  render() {
    return html`
      <div class="tab-content">
        <section id="voicing">
          <!-- The Voices button comes right after the Self-voicing toggle, so
               the view's controls are rendered around it: the toggle, the
               button, then the speech rate (without its number, to save
               space; the Voices dialog shows it) and the rest of the view -->
          ${this._paraState.settingControls.info('ui.voicing.isEnabled')?.render()}
          <button
            @click=${() => this._voicesDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.audio.voices')}
          </button>
          ${this._paraState.settingControls.info('ui.voicing.rate')?.render({ showValue: false })}
          ${this._paraState.settingControls.getContent('controlPanel.tabs.audio.voicing',
            ['ui.voicing.isEnabled', 'ui.voicing.rate'])}
        </section>
        <section id="narrative">
          ${this._paraState.settingControls.getContent('controlPanel.tabs.audio.narrative')}
          <!-- CAPTIONS DIALOG: replaces the "highlight each word" checkbox -->
          <button
            @click=${() => this._captionsDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.audio.captions')}
          </button>
        </section>
        <section id="sonification">
          ${this._paraState.settingControls.getContent('controlPanel.tabs.audio.sonification')}
          <button
            @click=${() => this._soniDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.audio.sonification_controls')}
          </button>
        </section>
      </div>
      <para-soni-settings-dialog
        ${ref(this._soniDialogRef)}
        id="sonification-settings-dialog"
        .globalState=${this._globalState}
      ></para-soni-settings-dialog>
      <!-- CAPTIONS DIALOG -->
      <para-captions-dialog
        ${ref(this._captionsDialogRef)}
        id="captions-dialog"
        .globalState=${this._globalState}
      ></para-captions-dialog>
      <!-- VOICE SELECTION: .parachart gives the dialog the chart's Voicing,
           for the voice preview and the speech language -->
      <para-voices-dialog
        ${ref(this._voicesDialogRef)}
        id="voices-dialog"
        .globalState=${this._globalState}
        .parachart=${this.controlPanel.paraChart}
      ></para-voices-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-audio-panel': AudioPanel;
  }
}