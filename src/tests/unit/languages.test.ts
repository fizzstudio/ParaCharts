// LANGUAGE OPTIONS: the rules in lib/l10n/languages.ts (which language each
// part uses, with Custom language off and on), the per-string fallback to
// English in Localization, and that the speech locale picks a matching
// downloaded voice. Browser languages are passed in, so no browser is needed.

import { describe, expect, it } from 'vitest';

import {
  addDescriptionLanguage, resolveLanguages, primaryLanguage, isLanguageAvailable, type LanguageSettings,
} from '../../../lib/l10n/languages';
import { addControlsStrings, Localization } from '../../../lib/l10n/l10n';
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
