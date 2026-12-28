// WHICH LANGUAGE IS BEING TRANSLATED, from the page's address
// (?language=es-MX), so that a translator can be sent a link to theirs.
//
// Its own module, imported before ParaCharts, so that the language is ready
// before the first chart starts. Changing it loads the page again, since
// ChartSignal's phrases are changed in memory.
import { type LangTag } from '@fizz/chartsignal-internal';
import { addDescriptionLanguage, primaryLanguage } from '../../../lib/l10n/languages';
import { addControlsStrings } from '../../../lib/l10n/l10n';
import { controlTextInUse, usableControls } from './controls';
import { loadWork } from './drafts';
import { earlierTexts } from './earlier';

/** A language in the menus: its English name, and its kinds, by subtag */
interface MenuLanguage {
  name: string;
  /** Regions, or scripts. None if one translation is for everyone. The first is used if an address has none. */
  subtags?: Readonly<Record<string, string>>;
}

/** The languages in the first menu, by code. The second has the subtags of the one that's chosen. */
// To add a language or a subtag, add it here
export const LANGUAGES: Readonly<Record<string, MenuLanguage>> = {
  nl: { name: 'Dutch' },
  en: {
    name: 'English',
    subtags: {
      US: 'US', GB: 'UK', CA: 'Canada', AU: 'Australia',
      IN: 'India', IE: 'Ireland', NZ: 'New Zealand', ZA: 'South Africa',
    },
  },
  fr: { name: 'French', subtags: { FR: 'France', CA: 'Canada' } },
  de: { name: 'German' },
  it: { name: 'Italian' },
  ja: { name: 'Japanese' },
  zh: { name: 'Mandarin', subtags: { Hans: 'Simplified characters' } },
  pl: { name: 'Polish' },
  pt: { name: 'Portuguese', subtags: { BR: 'Brazil', PT: 'Portugal' } },
  es: {
    name: 'Spanish',
    subtags: {
      // Everywhere but Spain starts from this one (sharedBy()). JavaScript
      // puts a number first, wherever it's written.
      419: 'Latin America',
      ES: 'Spain',
      AR: 'Argentina', BO: 'Bolivia', CL: 'Chile', CO: 'Colombia', CR: 'Costa Rica', CU: 'Cuba',
      DO: 'Dominican Republic', EC: 'Ecuador', SV: 'El Salvador', GT: 'Guatemala', HN: 'Honduras',
      MX: 'Mexico', NI: 'Nicaragua', PA: 'Panama', PY: 'Paraguay', PE: 'Peru', PR: 'Puerto Rico',
      US: 'US', UY: 'Uruguay', VE: 'Venezuela',
    },
  },
};

/** The menus' choices as one code: 'es' and 'MX' are 'es-MX' */
export const tagFor = (language: string, subtag = ''): string => subtag ? `${language}-${subtag}` : language;

/** Every language that can be chosen */
export const TAGS: readonly string[] = Object.entries(LANGUAGES).flatMap(([language, { subtags }]) =>
  subtags ? Object.keys(subtags).map((subtag) => tagFor(language, subtag)) : [language]);

/**
 * The language in an address's query. One without a subtag gets the
 * language's first, and one that isn't in the menus is German.
 */
export function languageFrom(search: string): string {
  const asked = new URLSearchParams(search).get('language') ?? '';
  return TAGS.find((tag) => tag === asked) ?? TAGS.find((tag) => tag.split('-')[0] === asked) ?? 'de';
}

/** Its name, for headings: "Spanish (Mexico)" */
export function nameOf(tag: string): string {
  const [language, subtag] = tag.split('-');
  const { name, subtags } = LANGUAGES[language];
  return subtag ? `${name} (${subtags![subtag]})` : name;
}

/**
 * The language ChartSignal describes charts in for this one: every kind of
 * Spanish uses its "es", and every English its "en". Undefined if it has none, which is most of them.
 */
export function describedIn(language: string): LangTag | undefined {
  // ChartSignal's list is only a type (LangTag), so it's repeated here
  return (['en', 'es', 'de'] as const).find((tag) => tag === primaryLanguage(language));
}

/**
 * The language this one starts from, and has only its differences from:
 * Latin American Spanish, for everywhere but Spain. Undefined if it's on its own.
 */
export const sharedBy = (language: string): string | undefined =>
  /^es-(?!419$|ES$)/.test(language) ? 'es-419' : undefined;

/** The settings that put a chart in this language, whatever the browser's is */
export const chartConfig = (language: string) =>
  ({ 'ui.isCustomLanguageEnabled': true, 'ui.language': language });

export const LANGUAGE = languageFrom(location.search);
export const LANGUAGE_NAME = nameOf(LANGUAGE);
/** Whether it's a kind of English: then a text that's the same as the English is right, not untranslated */
export const IS_ENGLISH = primaryLanguage(LANGUAGE) === 'en';
export const DESCRIBED_IN = describedIn(LANGUAGE);

/**
 * What the translator has changed, and which texts are right as they are,
 * though they're the same as the English, or from earlier work. The Control
 * Panel's text is read from here as it's shown.
 */
export const { changed: drafts, right } = loadWork(LANGUAGE);
/**
 * What's changed in the language this one starts from, in this browser, and
 * what's right in it as it is. Checked before it's used, like anything saved.
 */
export const SHARED_LANGUAGE = sharedBy(LANGUAGE);
export const { changed: shared, right: sharedRight } =
  SHARED_LANGUAGE ? loadWork(SHARED_LANGUAGE) : { changed: {}, right: {} };
/** The controls' text under the translator's own: from before this tool, and over that, the shared language's */
export const earlier = { ...earlierTexts(LANGUAGE), ...usableControls(shared) };

if (DESCRIBED_IN) addDescriptionLanguage(DESCRIBED_IN);
addControlsStrings(LANGUAGE, (path) => controlTextInUse(path, drafts, earlier));
// The page has the chart already, but ParaCharts hasn't started it
document.querySelector('para-chart')?.setAttribute('config', JSON.stringify(chartConfig(LANGUAGE)));
