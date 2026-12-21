// VOICES DIALOG: the self-voicing voice controls: "Use downloaded voices"
// (when the page offers them), language, voice, speech rate and pitch, a
// preview, and a status line. Opened from the Audio tab's self-voicing
// section.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton } from '../../ui';
import { defaultConfig } from '../../config/config_defaults';
import { type ParaChart } from '../../parachart/parachart';
import { type Voicing } from '../../components/aria_live/voicing';
import {
  voiceInventory, voicePrefs, voiceLocales, selectedLocale, voicesForLocale,
  defaultVoiceForLocale, languageName, voiceDisplayName,
} from '../../components/aria_live/voices';
// HOSTED VOICES: the "Use downloaded voices" checkbox
import { hostedVoices } from '../../speech/hosted_voice';
import { downloadFraction, megabytes } from '../../speech/hosted/download_progress';
import { voiceTuning } from '../../speech/hosted/voice_tuning';

import * as ui from '../../ui';

import { html, css, nothing } from 'lit';
import { property, customElement, state } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
// VOICE SELECTION (reset display fix): see the note in render()
import { live } from 'lit/directives/live.js';
import { type ParaState } from '../../state';

// VOICE SELECTION: development-only preview utterances that exercise text
// normalization. Not localized and never shown in production builds.
const DEV_PREVIEW_SAMPLES: [label: string, text: string][] = [
  ['Negative numbers', 'Net income was -3,250 in Q2, down from -1,200 in Q1, a change of -170.8 percent.'],
  ['Decimals and percentages', 'Growth was 3.75% this year, versus 0.5% last year and 12.25% in 2019.'],
  ['Currency', 'Revenue reached $12,500.75 in January, €8,300 in February, and £1.2M for the year.'],
  ['Large numbers', 'World population passed 8,045,311,447 in 2023; the budget is $1.4 trillion.'],
  ['Dates and ranges', 'Sales peaked on 2024-03-15, between Jan 5, 2023 and 02/28/2024, over 2005–2018.'],
  ['Scientific notation', 'The value is 6.022e23, with an error of 1.5 × 10^-4.'],
  ['Units', 'It travels at 120 km/h, weighs 1,450 kg, at 22 °C, in a room of 45 m².'],
  ['Acronyms and abbreviations', 'GDP in the US and EU rose; NASA and the WHO reported Q3 results at 10 a.m. EST, per Dr. Lee.'],
  ['Short datapoint', 'March, 14,250. 3 of 12.'],
  ['Long overview', 'This line chart compares the numbers of passenger car sales in different nations over time from 2005 to 2018. The 4 lines show the numbers of passenger car sales for China, U.S., Japan and Germany. All the lines trend upward overall, and China is consistently the highest, rising from 3.97 million in 2005 to 23.71 million in 2018, an increase of 497.2 percent.'],
];

/**
 * The Voice Settings dialog. Voice and language choices are device
 * preferences (voicePrefs, in localStorage) and apply to every chart on the
 * page; rate and pitch are this chart's settings. Lit doesn't see
 * localStorage changes, so each handler that changes a preference calls
 * requestUpdate().
 * @public
 */
@customElement('para-voices-dialog')
export class VoicesDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-21 (hosted dialogs, Voice Options): the voice list and the
  // downloaded voices' state aren't state, but it already renders for them
  // itself (voiceInventory bumps _voiceInventoryVersion, which also follows
  // the downloaded voices loading or failing; download progress calls
  // requestUpdate()), and for its own choices (each handler calls
  // requestUpdate()). The speech language comes from ParaState.languages,
  // which reads config.
  static rendersOnStateReads = true;


  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  // VOICE SELECTION: set by the Audio tab, to reach the chart's Voicing
  @property({ attribute: false }) parachart?: ParaChart;

  // VOICE SELECTION: re-render when the voice inventory changes
  @state() protected _voiceInventoryVersion = 0;
  // VOICE SELECTION: index into _devSamples, or -1 for this chart's caption
  // (development builds only)
  @state() protected _devSampleIndex = -1;
  // VOICE SELECTION (preview start/stop): true while the preview is speaking;
  // switches the button between Preview and Stop
  @state() protected _isPreviewing = false;
  protected _unsubscribeVoices?: () => void;
  protected _unsubscribeProgress?: () => void;

  static styles = [dialogLayoutStyles, css`
    /* DOWNLOAD PROGRESS: the bar and the amount on one line, under the
       "Use downloaded voices" checkbox */
    .voice-download {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.875em;
    }
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* VOICE SELECTION: ::first-letter doesn't apply to flex containers like
       these labels, so the label text sits in an inline-block span; this
       matches the capitalized "Label:" style of the generated controls */
    .label-text {
      display: inline-block;
    }
    .label-text::first-letter,
    button::first-letter {
      text-transform: capitalize;
    }
    /* VOICE SELECTION: line 1 is language + voice, line 2 is preview + dev
       test text */
    .voice-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-start;
      gap: 0.5rem 1rem;
    }
    .voice-row label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .voice-row select {
      max-width: 16rem;
    }
    /* No browser-default start margin, as in the checkbox setting control */
    input[type="checkbox"] {
      margin-inline-start: 0;
    }
    /* Rate and pitch in two equal columns across the dialog; grid items
       stretch to fill their column, and with fullWidth each slider fills its
       control */
    fizz-dialog > .voice-sliders {
      align-self: stretch;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem 1.5rem;
    }
    /* VOICE TUNING: development builds only */
    .voice-tuning {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .voice-tuning label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .voice-status:empty {
      display: none;
    }
    .voice-status {
      margin: 0;
      font-size: 0.875em;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // VOICE SELECTION: track the shared voice inventory (one browser listener
    // for the whole page; see voices.ts)
    this._unsubscribeVoices = voiceInventory.subscribe(() => this._voiceInventoryVersion++);
    // DOWNLOAD PROGRESS: redraw the progress bar as the download goes
    this._unsubscribeProgress = hostedVoices.subscribeProgress(() => this.requestUpdate());
  }

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // The pitch slider appears only in this dialog. The rate slider is
    // inserted by the Audio tab and rendered here too.
    paraState.settingControls.insert('ui.voicing.pitch');
    // Speak on hover and Announce to screen reader appear only here too
    // (both were in the Audio tab)
    paraState.settingControls.insert('ui.voicing.isHoverSpoken');
    paraState.settingControls.insert('ui.isAnnouncementEnabled');
  }

  // VOICE SELECTION
  disconnectedCallback() {
    super.disconnectedCallback();
    this._unsubscribeVoices?.();
    this._unsubscribeProgress?.();
    // VOICE SELECTION (preview start/stop): don't leave a preview speaking
    this._voicing?.stopPreview();
  }

  protected get _voicing(): Voicing | undefined {
    // The aria-live region exists only once the chart view has rendered
    try {
      return this.parachart?.paraView?.ariaLiveRegion?.voicing;
    } catch {
      return undefined;
    }
  }

  protected get _speechLang(): string {
    return this._voicing?.lang ?? 'en-US';
  }

  render() {
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.audio.voices_dialog.${k}`);
    const isSupported = voiceInventory.isSupported;
    const lang = this._speechLang;
    // The system voices, or the downloaded ones while they're on and loaded;
    // voicePrefs reads the matching saved choices (see voices.ts)
    const voices = voiceInventory.voices;
    const savedURI = voicePrefs.get(lang);
    const savedVoice = voices.find(v => v.voiceURI === savedURI);
    // Don't treat a saved voice as missing until the inventory has loaded
    const isSavedMissing = !!savedURI && voiceInventory.isLoaded && !savedVoice;
    const resolution = this._voicing?.voiceResolution;
    // VOICE SELECTION (language dropdown): the locale whose voices are listed;
    // defaults to the browser's language setting (see defaultLocale)
    const locale = selectedLocale(lang, voices);
    const { local, remote } = voicesForLocale(locale, voices);
    const localeDefault = defaultVoiceForLocale(locale, voices);
    const defaultLabel = localeDefault
      ? `${key('voice_default')} (${voiceDisplayName(localeDefault)})`
      : `${key('voice_default')} (${key('voice_none_local')})`;

    // The status line shows one message, the most important first.
    // HOSTED VOICES: while downloaded voices load, or if they failed, say so;
    // the system voices stay listed meanwhile
    const hostedStatus = hostedVoices.status;
    let status = '';
    if (hostedStatus === 'loading') {
      status = key('voice_status_hosted_loading');
    } else if (hostedStatus === 'failed') {
      status = key('voice_status_hosted_failed');
    } else if (!isSupported) {
      status = key('voice_status_unsupported');
    } else if (!voiceInventory.isLoaded) {
      status = key('voice_status_loading');
    } else if (resolution?.status === 'no-local') {
      status = key('voice_status_no_local');
    } else if (isSavedMissing) {
      status = `${key('voice_status_unavailable')} (${savedURI})`;
    } else if (savedVoice && !savedVoice.localService) {
      status = key('voice_status_remote');
    }

    // VOICE SELECTION (reset display fix): the language and voice options use
    // the .selected property through live(), not the ?selected attribute.
    // Once the user has picked an option, the browser ignores later changes
    // to the selected attribute, so Reset to defaults would clear the saved
    // prefs while the dropdowns kept showing the old picks. live() compares
    // with the option's actual state, so reused <option> elements can't go
    // stale.
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${key('title')}
        .buttons=${[resetButton(key('reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        <!-- HOSTED VOICES: shown only when the page offers downloaded voices.
             Checked, they replace the system voices in the lists below (after
             a one-time download); unchecked, the system voices come back,
             with their own saved choice. -->
        ${hostedVoices.isOffered ? html`
          <div class="voice-row">
            <label>
              <input type="checkbox"
                .checked=${live(hostedVoices.isEnabled)}
                @change=${(e: Event) => this._setHosted((e.target as HTMLInputElement).checked)}>
              <span class="label-text">${key('voice_use_hosted')}</span>
            </label>
          </div>
          <!-- Its download's progress, right under it -->
          ${this._renderDownloadProgress()}
        ` : nothing}
        <!-- VOICE SELECTION line 1: language, then voices in that language -->
        <div class="voice-row">
          <label>
            <span class="label-text">${key('voice_language')}:</span>
            <select
              ?disabled=${!isSupported || !voiceInventory.isLoaded}
              @change=${(e: Event) => this._setLocale((e.target as HTMLSelectElement).value)}
            >
              ${voiceLocales(lang, voices).map(l => html`
                <option value=${l} .selected=${live(l === locale)}>${languageName(l)}</option>
              `)}
            </select>
          </label>
          <label>
            <span class="label-text">${key('voice')}:</span>
            <select
              ?disabled=${!isSupported}
              @change=${(e: Event) => this._setVoice((e.target as HTMLSelectElement).value)}
            >
              <option value="" .selected=${live(!savedURI)}>${defaultLabel}</option>
              ${isSavedMissing ? html`
                <option value=${savedURI} .selected=${live(true)}>${savedURI} (${key('voice_unavailable')})</option>
              ` : nothing}
              ${local.map(voice => html`
                <option value=${voice.voiceURI} .selected=${live(voice.voiceURI === savedURI)}>
                  ${voiceDisplayName(voice)}
                </option>
              `)}
              ${remote.length ? html`
                <optgroup label=${key('voice_remote_group')}>
                  ${remote.map(voice => html`
                    <option value=${voice.voiceURI} .selected=${live(voice.voiceURI === savedURI)}>
                      ${voiceDisplayName(voice)}
                    </option>
                  `)}
                </optgroup>
              ` : nothing}
            </select>
          </label>
        </div>
        <!-- Speech rate (the same setting as the Audio tab's slider) and
             pitch, side by side above the preview so they can be heard. A
             control rendered by key appears wherever it's asked for,
             whatever its parentView. -->
        <div class="voice-sliders">
          ${this._paraState.settingControls.info('ui.voicing.rate')?.render(DIALOG_SLIDER_OPTIONS)}
          ${this._paraState.settingControls.info('ui.voicing.pitch')?.render(DIALOG_SLIDER_OPTIONS)}
        </div>
        <!-- VOICE SELECTION line 2: preview, and test text in development builds -->
        <div class="voice-row">
          <!-- VOICE SELECTION (preview start/stop): one toggle button. Its
               label switches between "Preview voice" and "Stop preview"; focus
               stays on the same element. -->
          <button
            ?disabled=${!isSupported || !this._voicing}
            @click=${() => this._togglePreview()}
          >
            ${key(this._isPreviewing ? 'voice_preview_stop' : 'voice_preview')}
          </button>
          ${import.meta.env.DEV ? this._renderDevSamples() : nothing}
        </div>
        <p class="voice-status" role="status">${status}</p>
        <!-- Speak on hover: what self-voicing speaks, not how it sounds, so
             after the voice and its preview -->
        ${this._paraState.settingControls.info('ui.voicing.isHoverSpoken')?.render()}
        <!-- Announce to screen reader: here for now (Doug, 2026-12-19); it
             switches off all of the chart's announcements, and may be
             removed (message-router-plan.md) -->
        ${this._paraState.settingControls.info('ui.isAnnouncementEnabled')?.render()}
        ${import.meta.env.DEV && hostedVoices.isOffered ? this._renderDevTuning() : nothing}
      </fizz-dialog>
    `;
  }

  // The samples offered in development builds: the standard preview text (a
  // made-up line chart description), then the normalization tests
  protected get _devSamples(): [label: string, text: string][] {
    return [
      ['Long description',
        this._globalState.l10n.localize('cpanel.tabs.audio.voices_dialog.voice_preview_text')],
      ...DEV_PREVIEW_SAMPLES,
    ];
  }

  // Development builds only: choose the text Preview speaks. "Chart
  // description" speaks this chart's caption; the samples sit under a
  // "Sample text" heading.
  protected _renderDevSamples() {
    return html`
      <label>
        <span class="label-text">Test text (dev):</span>
        <select @change=${(e: Event) => this._devSampleIndex = +(e.target as HTMLSelectElement).value}>
          <option value="-1" ?selected=${this._devSampleIndex === -1}>Chart description</option>
          <optgroup label="Sample text">
            ${this._devSamples.map(([label], i) => html`
              <option value=${i} ?selected=${this._devSampleIndex === i}>${label}</option>
            `)}
          </optgroup>
        </select>
      </label>
    `;
  }

  // DOWNLOAD PROGRESS (download_progress.ts): while the downloaded voices
  // load, a bar and how many megabytes have arrived, under the "Use
  // downloaded voices" checkbox. Not in the status line's role="status", so a screen reader isn't told each change (ten a
  // second); the bar can be read on demand, and the chart announces when
  // the voices are ready.
  protected _renderDownloadProgress() {
    const progress = hostedVoices.progress;
    if (!progress) return nothing;
    const l10n = this._globalState.l10n;
    const key = (k: string) => l10n.localize(`cpanel.tabs.audio.voices_dialog.${k}`);
    const amount = key('voice_download_amount')
      .replace('{loaded}', megabytes(Math.min(progress.loaded, progress.total)))
      .replace('{total}', megabytes(progress.total));
    return html`
      <div class="voice-download">
        <progress max="1" .value=${downloadFraction(progress)}
          aria-label=${key('voice_download_label')}></progress>
        <span>${amount}</span>
      </div>
    `;
  }

  // VOICE TUNING (voice_tuning.ts): development builds only, and only where
  // downloaded voices are offered. Temporary settings for trying out how the
  // downloaded voices join pieces of a sentence; they last until the page
  // reloads.
  protected _renderDevTuning() {
    return html`
      <fieldset class="voice-tuning">
        <legend>Voice testing (dev)</legend>
        <label>
          <span class="label-text">Join gap:</span>
          <input type="range" min="0" max="150" step="10"
            .value=${live(String(voiceTuning.joinGapMs))}
            @input=${(e: Event) => {
              voiceTuning.joinGapMs = +(e.target as HTMLInputElement).value;
              this.requestUpdate();
            }}>
          <output>${voiceTuning.joinGapMs} ms</output>
        </label>
      </fieldset>
    `;
  }

  // VOICE SELECTION (language dropdown): choosing a language lists its voices
  // and switches to that language's default voice (a local one; see
  // defaultVoiceForLocale). Saved per speech language. Doesn't speak.
  protected _setLocale(locale: string) {
    // VOICE SELECTION (stop preview): changing the language changes the voice
    this._stopPreview();
    const lang = this._speechLang;
    voicePrefs.setLocale(lang, locale);
    voicePrefs.set(lang, '');
    this.requestUpdate();
  }

  // Saved per speech language; applies to the next utterance. Selecting a
  // voice does not speak (use Preview).
  protected _setVoice(voiceURI: string) {
    // VOICE SELECTION (stop preview): don't keep previewing the old voice
    this._stopPreview();
    voicePrefs.set(this._speechLang, voiceURI);
    this.requestUpdate();
  }

  // HOSTED VOICES: switch downloaded voices on or off for the whole page, and
  // remember it on this device. The first switch-on starts the download; the
  // dialog re-renders as it progresses (the voice inventory reports each
  // change). Doesn't speak.
  protected _setHosted(on: boolean) {
    this._stopPreview();
    voicePrefs.useHostedVoices = on;
    // The reader's choice, so the chart says when they're ready (or not)
    hostedVoices.setEnabled(on, true);
    this.requestUpdate();
  }

  // VOICE SELECTION (preview start/stop): starts the preview, or stops it if
  // it's speaking. The button returns to "Preview voice" when the preview
  // finishes, is stopped, or is interrupted by chart speech (Voicing calls
  // onEnd in every case).
  protected _togglePreview() {
    const voicing = this._voicing;
    if (!voicing) return;
    if (this._isPreviewing) {
      this._stopPreview();
      return;
    }
    // Production builds speak the standard preview text. Development builds
    // speak the chosen sample, or else this chart's caption (falling back to
    // the standard text if there's no caption yet).
    const standard = this._globalState.l10n.localize('cpanel.tabs.audio.voices_dialog.voice_preview_text');
    let text = standard;
    if (import.meta.env.DEV) {
      text = this._devSampleIndex >= 0
        ? this._devSamples[this._devSampleIndex][1]
        : this._paraState.caption.text || standard;
    }
    this._isPreviewing = voicing.preview(text, () => this._isPreviewing = false);
  }

  // VOICE SELECTION (stop preview): stop a speaking preview and reset the
  // button. Used by the toggle, voice and language changes, Reset to
  // defaults, and closing the dialog. Does nothing if no preview is speaking
  // (Voicing.stopPreview checks), so chart speech is never cut off.
  protected _stopPreview() {
    this._voicing?.stopPreview();
    this._isPreviewing = false;
  }

  // Reset the language and voice for this chart's speech language, back to
  // the browser-preferred language and its default local voice. These are
  // device preferences in localStorage, not config. Saved voices for other
  // speech languages are left alone, and so is "Use downloaded voices": it
  // picks which voices are listed, and the reset applies within that list
  // (with downloaded voices on, the default is Heart). Rate and pitch, which
  // are chart settings, go back to their defaults too. Speak on hover is
  // left alone: it's what is spoken, not the voice, and Dyslexia mode may
  // set it (a reset would be written back to the mode's own setting).
  // Doesn't speak.
  protected _resetToDefaults() {
    this._stopPreview();
    const lang = this._speechLang;
    voicePrefs.setLocale(lang, '');
    voicePrefs.set(lang, '');
    const defaults = defaultConfig.ui.voicing;
    this._paraState.updateConfig(draft => {
      draft.ui.voicing.rate = defaults.rate;
      draft.ui.voicing.pitch = defaults.pitch;
    });
    // localStorage changes don't trigger a Lit update
    this.requestUpdate();
  }

  /**
   * Show the dialog
   */
  async show() {
    this.requestUpdate();
    await this.updateComplete;
    await this._dialogRef.value!.show();
    // VOICE SELECTION (stop preview): show() resolves when the dialog closes
    // (OK, Escape or the close button), so a preview doesn't keep speaking
    this._stopPreview();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-voices-dialog': VoicesDialog;
  }
}
