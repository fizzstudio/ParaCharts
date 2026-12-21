// LANGUAGE OPTIONS: the Language Settings dialog, opened by the gear beside
// the Controls tab's Custom language checkbox. See lib/l10n/languages.ts.
//
// Top: the Custom language checkbox and the language menu. Below, two
// columns: on the left, what the language is used for (Descriptions, Chart,
// Controls, Voice), each with a green check or a red x for whether that part
// is available in the chosen language; on the right, the browser's own
// languages in preference order (what's used while Custom language is off).
//
// The voice is available when a voice in the current list (downloaded voices
// while they're on, else system voices) speaks the language. When downloaded
// voices are on and none does, the dialog offers to switch to system voices.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, panelButtonStyles, resetButton } from '../../ui';
import * as ui from '../../ui';
import { defaultConfig } from '../../config/config_defaults';
import {
  browserLanguages, isLanguageAvailable, primaryLanguage, LANGUAGE_NAMES, SPEECH_LOCALES,
  type Language, type LanguagePart,
} from '../../l10n/languages';
import { hostedVoices } from '../../speech/hosted_voice';
import { voiceInventory, voicePrefs, eligibleVoices } from '../../components/aria_live/voices';

import { html, css, nothing, svg } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

const KEY = 'cpanel.tabs.controls.language_dialog';

/** Each part and the setting that turns the language on for it */
const PART_SETTINGS: readonly [LanguagePart, string][] = [
  ['descriptions', 'ui.isDescriptionLanguageEnabled'],
  ['chart', 'ui.isChartLanguageEnabled'],
  ['controls', 'ui.isControlsLanguageEnabled'],
  ['voice', 'ui.isVoiceLanguageEnabled'],
];

/** The language menu's values, in the order the config lists them */
// Must match ui.language's controlOptions.values in lib/config/ui/index.json:
// the names from menuNames() replace that list's options position by position
const LANGUAGE_MENU: readonly Language[] = ['en', 'es', 'de', 'zh', 'ja'];

/** A language tag's name in its own language ('es-MX' → "español (México)") */
function nativeName(tag: string): string {
  try {
    return new Intl.DisplayNames([tag], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/**
 * The language menu's names: each language in its own language, then in the
 * browser's first language in parentheses ("Deutsch (German)"), unless they
 * read the same ("English", not "English (English)").
 */
function menuNames(languages: readonly Language[]): string[] {
  let names: Intl.DisplayNames | undefined;
  try {
    names = new Intl.DisplayNames([...browserLanguages(), 'en'], { type: 'language' });
  } catch {
    names = undefined;
  }
  return languages.map(language => {
    const native = LANGUAGE_NAMES[language];
    const local = names?.of(language);
    return local && local.toLocaleLowerCase() !== native.toLocaleLowerCase()
      ? `${native} (${local})`
      : native;
  });
}

// A check or an x, white in a filled circle; the circle's color is set in CSS
const checkIcon = svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
  <circle cx="10" cy="10" r="10"/><path d="M5.5 10.5l3 3 6-7" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const crossIcon = svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
  <circle cx="10" cy="10" r="10"/><path d="M6.5 6.5l7 7M13.5 6.5l-7 7" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round"/></svg>`;

/**
 * Language Settings. The settings are generated controls (ui.language and
 * the ui.is*LanguageEnabled checkboxes); this class lays them out and adds
 * what the config can't: the availability icons, the offer of system voices
 * and the list of browser languages.
 * @public
 */
@customElement('para-language-dialog')
export class LanguageDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Audio tab): it shows config, the setting controls,
  // its own state, and which voices exist, which isn't state at all: the
  // voice-list subscriptions in connectedCallback() call requestUpdate()
  // when voices load or downloaded voices are switched on or off.
  static rendersOnStateReads = true;


  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  // Set when the user switches to system voices here, to confirm it; cleared
  // when the dialog opens
  @state() protected _switchedToSystem = false;

  // The voice-list subscriptions, undone in disconnectedCallback()
  protected _unsubscribe: (() => void)[] = [];

  static styles = [dialogLayoutStyles, panelButtonStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* Top: the checkbox and the language menu side by side */
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem 2rem;
    }
    /* Two columns: the parts, then the browser's languages */
    .columns {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 1rem 3rem;
    }
    fieldset {
      border: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0.4em;
    }
    legend,
    h3 {
      font-size: inherit;
      font-weight: bold;
      margin: 0 0 0.4em;
      padding: 0;
    }
    legend::first-letter,
    h3::first-letter,
    button::first-letter {
      text-transform: capitalize;
    }
    .part {
      display: flex;
      align-items: center;
      gap: 0.5em;
    }
    /* Green check or red x in a circle */
    .availability {
      display: inline-flex;
      flex: none;
    }
    .availability svg {
      width: 1.1em;
      height: 1.1em;
    }
    .availability.yes svg circle {
      fill: hsl(140, 60%, 32%);
    }
    .availability.no svg circle {
      fill: hsl(0, 70%, 45%);
    }
    /* Status message: centered, italic, in the theme color */
    .status {
      text-align: center;
      font-style: italic;
      color: var(--theme-color);
      margin: 0;
    }
    .status:empty {
      display: none;
    }
    .voice-offer {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.4em;
      max-width: 16em;
    }
    .voice-offer .status {
      text-align: start;
    }
    .browser-languages ol {
      margin: 0;
      padding-inline-start: 1.5em;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // Also on the Audio tab, which inserts it too
    paraState.settingControls.insert('ui.isCustomLanguageEnabled');
    paraState.settingControls.insert('ui.language');
    for (const [, key] of PART_SETTINGS) {
      paraState.settingControls.insert(key);
    }
  }

  connectedCallback() {
    super.connectedCallback();
    // Re-render as voices load or downloaded voices are switched on or off
    this._unsubscribe = [
      voiceInventory.subscribe(() => this.requestUpdate()),
      hostedVoices.subscribe(() => this.requestUpdate()),
    ];
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._unsubscribe.forEach(unsubscribe => unsubscribe());
    this._unsubscribe = [];
  }

  render() {
    const l10n = this._globalState.l10n;
    const controls = this._paraState.settingControls;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize(`${KEY}.title`)}
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        <div class="top">
          ${controls.info('ui.isCustomLanguageEnabled')?.render()}
          <!-- The config's names are fixed; these add each language's name
               in the browser's language, worked out at render time -->
          ${controls.info('ui.language')?.render({ options: menuNames(LANGUAGE_MENU) })}
        </div>
        <div class="columns">
          <fieldset>
            <legend>${l10n.localize(`${KEY}.apply_to`)}</legend>
            ${PART_SETTINGS.map(([part, key]) => html`
              <div class="part">
                ${controls.info(key)?.render()}
                ${this._renderAvailability(part)}
              </div>
            `)}
            ${this._renderVoiceOffer()}
          </fieldset>
          ${this._renderBrowserLanguages()}
        </div>
      </fizz-dialog>
    `;
  }

  /** Whether a voice in the current list speaks the language */
  // Local voices only, matching resolveVoice(), which never picks a remote
  // (network) voice on its own. The match is on the primary language, so
  // any Spanish voice counts for Spanish.
  protected _hasVoiceFor(language: Language): boolean {
    const primary = primaryLanguage(SPEECH_LOCALES[language]);
    return eligibleVoices(voiceInventory.rawVoices)
      .some(v => v.localService && primaryLanguage(v.lang) === primary);
  }

  // The voice depends on this device's voices; the other parts on fixed lists
  protected _isAvailable(part: LanguagePart, language: Language): boolean {
    return part === 'voice' ? this._hasVoiceFor(language) : isLanguageAvailable(part, language);
  }

  // A green check or a red x for the chosen language, named for screen
  // readers ("available in Español" / "not available in Español yet"). The
  // voice isn't judged until the voice list has loaded.
  protected _renderAvailability(part: LanguagePart) {
    if (part === 'voice' && !voiceInventory.isLoaded) return nothing;
    const language = this._paraState.config.ui.language;
    const isAvailable = this._isAvailable(part, language);
    const key = part === 'voice'
      ? (isAvailable ? 'voice_available' : 'voice_not_available')
      : (isAvailable ? 'available' : 'not_available');
    const label = this._globalState.l10n.localize(`${KEY}.${key}`)
      .replace('{language}', LANGUAGE_NAMES[language]);
    return html`
      <span class="availability ${isAvailable ? 'yes' : 'no'}" role="img" aria-label=${label} title=${label}>
        ${isAvailable ? checkIcon : crossIcon}
      </span>
    `;
  }

  // Downloaded voices on and none speaks the chosen language: offer system
  // voices instead. After switching, confirm it.
  protected _renderVoiceOffer() {
    const l10n = this._globalState.l10n;
    const language = this._paraState.config.ui.language;
    const isOffered = !!hostedVoices.provider && !this._hasVoiceFor(language);
    // `provider` is set only while downloaded voices are on and loaded
    let message: unknown = nothing;
    if (isOffered) {
      // The language name in bold, wherever the translation puts it
      const [before, after = ''] = l10n.localize(`${KEY}.no_downloaded_voice`).split('{language}');
      message = html`${before}<strong>${LANGUAGE_NAMES[language]}</strong>${after}`;
    } else if (this._switchedToSystem) {
      message = l10n.localize(`${KEY}.using_system_voices`);
    }
    return html`
      <div class="voice-offer">
        <!-- Always in the page, even empty, so screen readers announce the
             message when it appears (a live region must exist first) -->
        <p class="status" role="status">${message}</p>
        ${isOffered ? html`
          <button @click=${() => this._useSystemVoices()}>
            ${l10n.localize(`${KEY}.use_system_voices`)}
          </button>` : nothing}
      </div>
    `;
  }

  // Switch downloaded voices off, as the Voice Settings checkbox does, and
  // keep focus in the dialog (the button goes away)
  protected async _useSystemVoices() {
    voicePrefs.useHostedVoices = false;
    hostedVoices.setEnabled(false);
    this._switchedToSystem = true;
    await this.updateComplete;
    this._dialogRef.value?.button('ok')?.focus();
  }

  // The browser's languages, in preference order, each named in its own
  // language
  protected _renderBrowserLanguages() {
    const tags = browserLanguages();
    if (!tags.length) return nothing;
    return html`
      <section class="browser-languages">
        <h3>${this._globalState.l10n.localize(`${KEY}.browser_languages`)}</h3>
        <ol>
          ${tags.map(tag => html`<li lang=${tag}>${nativeName(tag)}</li>`)}
        </ol>
      </section>
    `;
  }

  // Back to the defaults: Custom language off, so every part follows the
  // browser again. Downloaded voices switched off here stay off.
  protected _resetToDefaults() {
    this._paraState.updateConfig(draft => {
      draft.ui.isCustomLanguageEnabled = defaultConfig.ui.isCustomLanguageEnabled;
      draft.ui.language = defaultConfig.ui.language;
      draft.ui.isDescriptionLanguageEnabled = defaultConfig.ui.isDescriptionLanguageEnabled;
      draft.ui.isChartLanguageEnabled = defaultConfig.ui.isChartLanguageEnabled;
      draft.ui.isControlsLanguageEnabled = defaultConfig.ui.isControlsLanguageEnabled;
      draft.ui.isVoiceLanguageEnabled = defaultConfig.ui.isVoiceLanguageEnabled;
    });
  }

  /**
   * Show the dialog
   */
  async show() {
    // The "now uses system voices" confirmation is for this visit only
    this._switchedToSystem = false;
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-language-dialog': LanguageDialog;
  }
}
