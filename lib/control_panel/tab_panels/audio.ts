//import { styles } from '../../styles';
import { ControlPanelTabPanel } from './tab_panel';
// The Captions, Voice Settings, Advanced Caption Settings and Tour Guide
// Options dialogs are hosted by the Control Panel (control_panel.ts,
// renderAudioDialogs), so they stay on screen whatever tab is shown
import { SoniSettingsDialog } from '../dialogs';
// Custom language's dialog (moved here from the Controls tab)
import { LanguageDialog } from '../dialogs';
import { settingWithGear, gearStyles } from '../../ui';
import '../dialogs';

import {
  html, css,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * The Audio tab, in three columns: self-voicing (gear: Voice Settings);
 * Tour Guide (gear: Tour Guide Options) and Captions (gear: Caption
 * Settings); and sonification (gear: Sonification Settings) with Custom
 * language under it (gear: Language Options). Only the Sonification and
 * Language dialogs are rendered here; the Control Panel hosts the others.
 */
@customElement('para-audio-panel')
export class AudioPanel extends ControlPanelTabPanel {

  protected _soniDialogRef = createRef<SoniSettingsDialog>();
  // Language Options, opened by Custom language's gear
  protected _languageDialogRef = createRef<LanguageDialog>();

  static styles = [
    ...ControlPanelTabPanel.styles,
    gearStyles,
    css`
      /* Columns of equal height, controls stacked from the top and left,
         labels and buttons kept on one line (white-space inherits into the
         controls' shadow DOM) */
      #voicing,
      #sonification,
      #narrative,
      .control-column {
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        gap: 0.5em;
        white-space: nowrap;
      }
      button::first-letter {
        text-transform: capitalize;
      }
      .tab-content {
        padding: 0.75em;
        gap: 0.75rem;
        align-items: stretch;
      }
      /* A faint line between the sections, drawn from the text color so it
         suits light and dark themes and high-contrast colors */
      .tab-content > section + section {
        border-inline-start: 1px solid color-mix(in srgb, currentColor 12%, transparent);
        padding-inline-start: 0.75rem;
      }
      /* A shorter speech rate track, so the self-voicing column is narrower
         and the gears fit without wrapping. fizz-slider sizes its track from
         --width, which inherits into its shadow DOM. Only this tab's slider;
         Voice Settings is unchanged. */
      #voicing para-slider-setting-control {
        --width: 7rem;
      }
    `
  ];

  connectedCallback() {
    super.connectedCallback();
    this._paraState.settingControls.insert('ui.voicing.isEnabled');
    this._paraState.settingControls.insert('ui.voicing.rate');
    this._paraState.settingControls.insert('ui.isAnnouncementEnabled');
    this._paraState.settingControls.insert('sonification.isSonificationEnabled');
    // Custom language: its gear opens Language Options (language_dialog.ts)
    this._paraState.settingControls.insert('ui.isCustomLanguageEnabled');
    this._paraState.settingControls.insert('ui.isTourGuideEnabled');
    // The Captions checkbox shows or hides the caption; the same control is
    // in Advanced Caption Settings, which inserts it too
    this._paraState.settingControls.insert('controlPanel.isCaptionVisible');
    // The "Play/pause tour guide" control is hidden for now, by not inserting
    // it. The setting and its keyboard action still work. To restore:
    // this._paraState.settingControls.insert('ui.isTourGuidePaused');
  }

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <div class="tab-content">
        <section id="voicing">
          <!-- Self-voicing with a gear for Voice Settings, then the speech
               rate (without its number, to save space; the Voice Settings
               dialog shows it), then the rest of the view -->
          ${settingWithGear(
            this._paraState.settingControls.info('ui.voicing.isEnabled')?.render(),
            l10n.localize('cpanel.gear.voices'),
            () => this.controlPanel.showVoicesDialog())}
          ${this._paraState.settingControls.info('ui.voicing.rate')?.render({ showValue: false })}
          ${this._paraState.settingControls.getContent('controlPanel.tabs.audio.voicing',
            ['ui.voicing.isEnabled', 'ui.voicing.rate'])}
        </section>
        <section id="narrative">
          ${settingWithGear(
            this._paraState.settingControls.info('ui.isTourGuideEnabled')?.render(),
            l10n.localize('cpanel.gear.tour_guide'),
            () => this.controlPanel.showGuideOptionsDialog())}
          ${this._paraState.settingControls.getContent('controlPanel.tabs.audio.narrative',
            ['ui.isTourGuideEnabled'])}
          <!-- The caption's show/hide checkbox, labeled "Captions" here
               ("Caption visible" in Advanced Caption Settings), with a gear
               for Caption Settings -->
          ${settingWithGear(
            this._paraState.settingControls.info('controlPanel.isCaptionVisible')
              ?.render({ labelKey: 'cpanel.tabs.audio.captions' }),
            l10n.localize('cpanel.gear.captions'),
            () => this.controlPanel.showCaptionsDialog())}
        </section>
        <section id="sonification">
          ${settingWithGear(
            this._paraState.settingControls.info('sonification.isSonificationEnabled')?.render(),
            l10n.localize('cpanel.gear.sonification'),
            () => this._soniDialogRef.value?.show())}
          ${this._paraState.settingControls.getContent('controlPanel.tabs.audio.sonification',
            ['sonification.isSonificationEnabled'])}
          <!-- Custom language, under sonification (it was on the Controls
               tab) -->
          ${settingWithGear(
            this._paraState.settingControls.info('ui.isCustomLanguageEnabled')?.render(),
            l10n.localize('cpanel.gear.language'),
            () => this._languageDialogRef.value?.show())}
        </section>
      </div>
      <para-soni-settings-dialog
        ${ref(this._soniDialogRef)}
        id="sonification-settings-dialog"
        .globalState=${this._globalState}
      ></para-soni-settings-dialog>
      <para-language-dialog
        ${ref(this._languageDialogRef)}
        id="language-dialog"
        .globalState=${this._globalState}
      ></para-language-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-audio-panel': AudioPanel;
  }
}
