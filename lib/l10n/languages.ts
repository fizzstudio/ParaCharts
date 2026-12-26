// LANGUAGE OPTIONS: which language chart descriptions, the chart, the
// controls and the voice use.
//
// The Language Settings dialog (Controls tab) offers every language in
// LANGUAGE_NAMES, applied to any of the four parts. A language a part doesn't
// support yet falls back to English for that part. With Custom language off,
// or for a part left unchecked, the part follows the browser's languages
// instead (the first one it supports, else English). The voice is the
// exception: unchecked, it follows the description language, so speech
// matches the text it reads.

import { type LangTag } from '@fizz/chartsignal-internal';

/** The languages offered in the Language Settings dialog. */
// The type must match ui.language's type in lib/config/ui/index.json.
export type Language = 'en' | 'es' | 'de' | 'zh' | 'ja';

/** The parts the chosen language can apply to. */
export type LanguagePart = 'descriptions' | 'chart' | 'controls' | 'voice';
export const LANGUAGE_PARTS: readonly LanguagePart[] = ['descriptions', 'chart', 'controls', 'voice'];

/** Each language's name in its own language, as the menu shows it. */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = {
  en: 'English',
  es: 'Español',
  de: 'Deutsch',
  zh: '中文',
  ja: '日本語',
};

/**
 * Languages charts are described in. Typed against ChartSignal's LangTag, so
 * a language it doesn't have is a type error. Not every language it has is
 * finished, though: German is mostly still in English, so it isn't here.
 */
export const DESCRIPTION_LANGUAGES = ['en', 'es'] as const satisfies readonly LangTag[];
export type DescriptionLanguage = LangTag;

const addedDescriptionLanguages: DescriptionLanguage[] = [];

/**
 * Let charts on this page be described in a language that isn't finished, so
 * that its translators can see it in a chart (demo-site/tools/localization/).
 * Only the page's own code can call this: a manifest or a setting can't.
 */
export function addDescriptionLanguage(language: DescriptionLanguage): void {
  if (!descriptionLanguages().includes(language)) addedDescriptionLanguages.push(language);
}

function descriptionLanguages(): readonly DescriptionLanguage[] {
  return [...DESCRIPTION_LANGUAGES, ...addedDescriptionLanguages];
}

/**
 * Languages the chart's own text is available in. Only English for now: the
 * chart's built-in text (its accessible name, popups, threshold wording) isn't
 * in the string tables yet.
 */
export const CHART_LANGUAGES = ['en'] as const;
export type ChartLanguage = typeof CHART_LANGUAGES[number];

/** Languages with a Control Panel string table (lib/assets/locales). */
export const CONTROLS_LANGUAGES = ['en', 'ja'] as const satisfies readonly Language[];
export type ControlsLanguage = Language;

const addedControlsLanguages: ControlsLanguage[] = [];

/**
 * Let controls on this page use a language that has no string table. Call
 * addControlsStrings() (l10n.ts), which gives its strings too, and not this.
 */
export function addControlsLanguage(language: ControlsLanguage): void {
  if (!controlsLanguages().includes(language)) addedControlsLanguages.push(language);
}

function controlsLanguages(): readonly ControlsLanguage[] {
  return [...CONTROLS_LANGUAGES, ...addedControlsLanguages];
}

/**
 * The speech locale for each language. English stays 'en-US', the speech
 * language before this, so voices users saved still apply. Whether a voice
 * actually speaks it depends on the device (or the downloaded voices).
 */
export const SPEECH_LOCALES: Readonly<Record<Language, string>> = {
  en: 'en-US',
  es: 'es-ES',
  de: 'de-DE',
  zh: 'zh-CN',
  ja: 'ja-JP',
};

/**
 * Whether a part has the language, for the parts that know it without the
 * device. The voice depends on the voices available, so it isn't here.
 */
export function isLanguageAvailable(part: Exclude<LanguagePart, 'voice'>, language: Language): boolean {
  const supported: readonly string[] = part === 'descriptions' ? descriptionLanguages()
    : part === 'chart' ? CHART_LANGUAGES
    : controlsLanguages();
  return supported.includes(language);
}

/** Setting paths that can change the languages in effect. */
// BaseChartInfo.noticePosted() checks setting changes against this list, so
// a new language setting needs adding here
export const LANGUAGE_SETTINGS: readonly string[] = [
  'ui.isCustomLanguageEnabled', 'ui.language',
  'ui.isDescriptionLanguageEnabled', 'ui.isChartLanguageEnabled',
  'ui.isControlsLanguageEnabled', 'ui.isVoiceLanguageEnabled',
];

/** The settings the resolution reads (ui.* in the config). */
export interface LanguageSettings {
  readonly isCustomLanguageEnabled: boolean;
  readonly language: Language;
  /** The parts the chosen language applies to */
  readonly parts: Readonly<Record<LanguagePart, boolean>>;
}

/**
 * The languages in effect for each part. Whether a part could use the chosen
 * language isn't recorded here; the dialog checks with isLanguageAvailable().
 */
// `chart` is resolved, but nothing reads it yet.
export interface ResolvedLanguages {
  readonly descriptions: DescriptionLanguage;
  readonly chart: ChartLanguage;
  readonly controls: ControlsLanguage;
  readonly speechLocale: string;
}

/** The primary subtag of a language tag, lowercased ('es-MX' → 'es'). */
export function primaryLanguage(tag: string): string {
  return tag.toLowerCase().split(/[-_]/)[0];
}

// One part's language from the languages it supports. Chosen (Custom
// language on and the part checked): the chosen language if supported, else
// English, without trying the browser's. Not chosen: the first browser
// language the part supports, matched on the primary subtag, else English.
function pick<T extends string>(
  supported: readonly T[],
  isChosen: boolean,
  chosen: Language,
  browserLanguages: readonly string[],
): T {
  if (isChosen) {
    return supported.find(s => s === chosen) ?? 'en' as T;
  }
  for (const tag of browserLanguages) {
    const lang = supported.find(s => s === primaryLanguage(tag));
    if (lang) return lang;
  }
  return 'en' as T;
}

/**
 * Work out the description, controls and speech languages from the settings
 * and the browser's languages (navigator.languages, in preference order).
 */
export function resolveLanguages(
  settings: LanguageSettings,
  browserLanguages: readonly string[],
): ResolvedLanguages {
  const custom = settings.isCustomLanguageEnabled;
  const chosen = settings.language;
  const applies = (part: LanguagePart) => custom && settings.parts[part];
  // Worked out first: the voice falls back to it
  const descriptions = pick(descriptionLanguages(), applies('descriptions'), chosen, browserLanguages);
  return {
    descriptions,
    chart: pick(CHART_LANGUAGES, applies('chart'), chosen, browserLanguages),
    controls: pick(controlsLanguages(), applies('controls'), chosen, browserLanguages),
    // No supported list for the voice: any language gets its locale, and
    // whether a voice speaks it is up to the device
    speechLocale: SPEECH_LOCALES[applies('voice') ? chosen : descriptions],
  };
}

/** The browser's languages, in preference order (empty outside a browser). */
export function browserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  // Older browsers may lack navigator.languages or leave it empty; then use
  // navigator.language, the single preferred language
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}
