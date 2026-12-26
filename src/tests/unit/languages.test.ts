// LANGUAGE OPTIONS: the rules in lib/l10n/languages.ts (which language each
// part uses, with Custom language off and on), the per-string fallback to
// English in Localization, and that the speech locale picks a matching
// downloaded voice. Browser languages are passed in, so no browser is needed.

import { beforeAll, describe, expect, it } from 'vitest';

import {
  addDescriptionLanguage, languageLabel, resolveLanguages, primaryLanguage, isLanguageAvailable, speechLocaleFor, type LanguageSettings,
} from '../../../lib/l10n/languages';
import { addControlsStrings, choicePath, Localization } from '../../../lib/l10n/l10n';
import { localizeChoices } from '../../../lib/state/settings_controls';
import { configMetadata } from '../../../lib/config/config_metadata';
import { resolveVoice } from '../../../lib/components/aria_live/voices';

// Settings builders: every part checked; Custom language off; and Custom
// language on with a language, some parts optionally unchecked
const all = { descriptions: true, chart: true, controls: true, voice: true };
const off: LanguageSettings = { isCustomLanguageEnabled: false, language: 'en', parts: all };
const on = (language: LanguageSettings['language'], parts: Partial<LanguageSettings['parts']> = {}):
  LanguageSettings => ({ isCustomLanguageEnabled: true, language, parts: { ...all, ...parts } });

describe('primaryLanguage', () => {
  it('returns the lowercased primary subtag', () => {
    expect(primaryLanguage('es-MX')).toBe('es');
    expect(primaryLanguage('zh_Hans_CN')).toBe('zh');
    expect(primaryLanguage('JA')).toBe('ja');
  });
});

describe('resolveLanguages with Custom language off', () => {
  it('uses English when the browser reports no languages', () => {
    expect(resolveLanguages(off, [])).toEqual(
      { descriptions: 'en', chart: 'en', controls: 'en', speechLocale: 'en-US' });
  });

  it('follows the first browser language each part supports', () => {
    // German isn't supported by any part yet; Spanish only by descriptions
    const langs = resolveLanguages(off, ['de-DE', 'es-MX', 'ja']);
    expect(langs.descriptions).toBe('es');
    expect(langs.controls).toBe('ja');
    expect(langs.chart).toBe('en');
    // The voice follows the descriptions
    expect(langs.speechLocale).toBe('es-ES');
  });

  it('ignores the chosen language', () => {
    expect(resolveLanguages({ ...off, language: 'es' }, ['en-GB']).descriptions).toBe('en');
  });
});

describe('resolveLanguages with Custom language on', () => {
  it('uses the language where each part has it, else English', () => {
    const langs = resolveLanguages(on('ja'), ['en-US']);
    expect(langs.controls).toBe('ja');
    expect(langs.descriptions).toBe('en');
    expect(langs.chart).toBe('en');
    // The voice is chosen for the language itself
    expect(langs.speechLocale).toBe('ja-JP');
  });

  it('leaves unchecked parts on the browser language', () => {
    const langs = resolveLanguages(on('es', { controls: false }), ['ja-JP']);
    expect(langs.descriptions).toBe('es');
    expect(langs.controls).toBe('ja');
  });

  it('with Voice unchecked, speaks in the description language', () => {
    expect(resolveLanguages(on('es', { voice: false }), ['en-US']).speechLocale).toBe('es-ES');
    expect(resolveLanguages(on('es', { voice: false, descriptions: false }), ['en-US']).speechLocale)
      .toBe('en-US');
  });

  it('with only Voice checked, speaks the chosen language over English descriptions', () => {
    const langs = resolveLanguages(on('de', { descriptions: false, chart: false, controls: false }), ['en-US']);
    expect(langs.descriptions).toBe('en');
    expect(langs.speechLocale).toBe('de-DE');
  });
});

// A page can add languages that ParaCharts doesn't offer yet
describe('a language with a region, or that isn\'t in the list', () => {
  it('uses the same language from elsewhere, where a part has only that', () => {
    const langs = resolveLanguages(on('es-MX'), ['en-US']);
    expect(langs).toMatchObject({ descriptions: 'es', controls: 'en', speechLocale: 'es-MX' });
    expect(isLanguageAvailable('descriptions', 'es-MX')).toBe(true);
    expect(isLanguageAvailable('controls', 'fr')).toBe(false);
  });

  it('has a name and a voice, even if a manifest\'s code is nonsense', () => {
    expect(languageLabel('es')).toBe('Español');
    expect(languageLabel('fr')).toBe('français');
    expect(speechLocaleFor('fr')).toBe('fr');
    expect(languageLabel('<b>')).toBe('<b>');
    expect(speechLocaleFor('<b>')).toBe('en-US');
  });
});

describe('isLanguageAvailable', () => {
  it('knows which parts have which languages', () => {
    expect(isLanguageAvailable('descriptions', 'es')).toBe(true);
    expect(isLanguageAvailable('descriptions', 'ja')).toBe(false);
    expect(isLanguageAvailable('controls', 'ja')).toBe(true);
    expect(isLanguageAvailable('controls', 'es')).toBe(false);
    expect(isLanguageAvailable('chart', 'en')).toBe(true);
    expect(isLanguageAvailable('chart', 'es')).toBe(false);
  });
});

describe('Localization', () => {
  it('uses the current language, falling back to English per string', () => {
    let language: 'en' | 'ja' = 'ja';
    const l10n = new Localization(() => language);
    expect(l10n.localize('cpanel.tabs.annotations.title')).toBe('注釈');
    // In English only
    expect(l10n.localize('cpanel.tabs.controls.language_dialog.not_available'))
      .toContain('{language}');
    language = 'en';
    expect(l10n.localize('cpanel.tabs.annotations.title')).toBe('notes');
  });

  it('defaults to English', () => {
    expect(new Localization().localize('cpanel.tabs.annotations.title')).toBe('notes');
  });
});

describe('speech voice for a description language', () => {
  // The custom (Paradee) voices, as the voice list holds them while custom
  // voices are on: one Spanish voice among English ones
  const custom = [
    { name: 'Heart', voiceURI: 'fizz-speech:paradee/af_heart', lang: 'en-US', localService: true, default: false },
    { name: 'Isabella', voiceURI: 'fizz-speech:paradee/bf_isabella', lang: 'en-GB', localService: true, default: false },
    { name: 'Alex', voiceURI: 'fizz-speech:paradee/em_alex', lang: 'es-ES', localService: true, default: false },
  ] as SpeechSynthesisVoice[];

  it('picks the Spanish custom voice for Spanish descriptions', () => {
    const { speechLocale } = resolveLanguages(on('es'), ['en-US']);
    expect(resolveVoice(speechLocale, undefined, custom).voice?.name).toBe('Alex');
  });

  it('picks an English custom voice for English descriptions', () => {
    const { speechLocale } = resolveLanguages(off, ['en-US']);
    expect(resolveVoice(speechLocale, undefined, custom).voice?.lang).toMatch(/^en/);
  });
});

// Last, since it lasts for the rest of the file
describe('addDescriptionLanguage', () => {
  it('lets a page use an unfinished language, for descriptions only', () => {
    expect(resolveLanguages(on('de'), ['en-US']).descriptions).toBe('en');
    addDescriptionLanguage('de');
    expect(resolveLanguages(on('de'), ['en-US'])).toMatchObject({ descriptions: 'de', controls: 'en' });
    expect(isLanguageAvailable('descriptions', 'de')).toBe(true);
    expect(isLanguageAvailable('controls', 'de')).toBe(false);
  });
});

describe('addControlsStrings', () => {
  it('lets a page supply the controls\' text, falling back to English', () => {
    addControlsStrings('de', (path) => path === 'cpanel.tabs.controls.help' ? 'Hilfe' : undefined);
    expect(resolveLanguages(on('de'), ['en-US']).controls).toBe('de');
    const l10n = new Localization(() => 'de');
    expect(l10n.localize('cpanel.tabs.controls.help')).toBe('Hilfe');
    expect(l10n.localize('cpanel.tabs.controls.fullscreen')).toBe('fullscreen');
    expect(new Localization().localize('cpanel.tabs.controls.help')).toBe('help');
  });
});

describe('choices in dropdowns and radio groups', () => {
  beforeAll(() => addControlsStrings('de', (path) => ({
    'cpanel.choices.box_with_arrow': 'Kasten mit Pfeil', 'cpanel.choices.auto': 'Automatisch',
  } as Record<string, string>)[path]));
  const german = new Localization(() => 'de');
  const options = ['box', 'box with arrow'];

  it('are found by their English, and set the same values', () => {
    expect(localizeChoices({ options }, options, german)).toEqual(
      { options: ['box', 'Kasten mit Pfeil'], values: options });
    expect(localizeChoices({ buttons: { auto: { label: 'Auto' } } }, undefined, german)).toEqual(
      { buttons: { auto: { label: 'Automatisch' } } });
  });

  it('are left alone in English, and when they\'re names', () => {
    const names = { options: ['Box with arrow'], values: ['mine'] };
    expect(localizeChoices(names, options, german)).toBe(names);
    const english = { options };
    expect(localizeChoices(english, options, new Localization())).toBe(english);
  });

  it('are in the language file as the config has them', () => {
    const english = new Localization();
    const notTranslated = /(^|\.)(fontFamily|language|tactilePageSize|itemOrder|contents|displayAxis|fontSize|popupFontSize|tactileBrailleGrade|style)$/;
    for (const [group, { settings }] of Object.entries(configMetadata)) {
      for (const [name, { controlOptions }] of Object.entries(settings ?? {})) {
        if (notTranslated.test(name)) continue;
        const { options = [], buttons = {} } = (controlOptions ?? {}) as
          { options?: string[]; buttons?: Record<string, { label: string; title?: string }> };
        for (const text of [...options, ...Object.values(buttons).flatMap(({ label, title }) => title ? [label, title] : [label])]) {
          expect(english.localize(choicePath(text))?.toLowerCase(), `${group}.${name}`).toBe(text.toLowerCase());
        }
      }
    }
  });
});
