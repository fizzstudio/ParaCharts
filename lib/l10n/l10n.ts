
import enJson from '../assets/locales/en.json' with { type: 'json' };
import jaJson from '../assets/locales/ja.json' with { type: 'json' };
import { addControlsLanguage, type ControlsLanguage } from './languages';

export const en = enJson as any;

// LANGUAGE OPTIONS: one string table per controls language. A string missing
// from a table falls back to English.
const TABLES: Partial<Record<ControlsLanguage, any>> = {
  en: (enJson as any).en,
  ja: (jaJson as any).ja,
};

// Strings from the page's own code, which are used before the tables'
const added = new Map<ControlsLanguage, (path: string) => string | undefined>();

/**
 * Let controls and messages on this page use strings that aren't in a table
 * yet, so that a translator can see them in a chart
 * (demo-site/tools/localization/). `stringAt` is asked each time a string is
 * shown; undefined falls back to the table, then to English. Some strings go
 * on the page as HTML, so it must not return any from someone else unchecked.
 */
export function addControlsStrings(
  language: ControlsLanguage, stringAt: (path: string) => string | undefined,
): void {
  addControlsLanguage(language);
  added.set(language, stringAt);
}

// Walk a dotted path ('cpanel.tabs.annotations.title') down a string table;
// undefined, not an error, if any step is missing, so a table can lack a
// string
function lookup(table: any, path: string): any {
  let cursor = table;
  for (const part of path.split('.')) {
    if (cursor === undefined || cursor === null) return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

const CHOICES = 'cpanel.choices';
const COLOR_NAMES = 'cpanel.tabs.colors.color_names';

/**
 * Where a choice's text is: one of a setting's options ('box with arrow'), a
 * radio button's label, or its tooltip. The config files have these in
 * English, so they're found by their English, not by a path. Another `group`
 * of strings can be found the same way.
 */
export function choicePath(text: string, group = CHOICES): string {
  return `${group}.${text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
}

/** What goes in a message's {name}s. Text goes in as it is, and a number in the message's own language. */
export type MessageValues = Readonly<Record<string, string | number | RoundedNumber>>;

/** A number to round to this many significant digits */
export interface RoundedNumber {
  number: number;
  digits: number;
}

function formatValue(value: string | number | RoundedNumber, language: ControlsLanguage): string {
  if (typeof value === 'string') return value;
  const { number, digits } = typeof value === 'number' ? { number: value, digits: undefined } : value;
  // "1.2 million": the same as ChartSignal's numbers
  return new Intl.NumberFormat(language, {
    maximumSignificantDigits: digits, notation: 'compact', compactDisplay: 'long',
  }).format(number);
}

// All at once, so that a {name} in the author's data is left alone
const fill = (text: string, values: MessageValues, language: ControlsLanguage): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? formatValue(values[name], language) : whole);

export class Localization {
  /**
   * @param _language - Returns the current controls language. It's read on
   * every lookup, so a language change takes effect on the next render.
   */
  constructor(protected _language: () => ControlsLanguage = () => 'en') {}

  get language(): ControlsLanguage {
    return this._language();
  }

  /** A choice in the controls language; as it is if there's no translation, or it's a name */
  localizeChoice(text: string, group = CHOICES): string {
    if (this._language() === 'en') return text;
    const local: unknown = this.localize(choicePath(text, group));
    // English from the table could differ in capitals from the English given
    return typeof local === 'string' && local.toLowerCase() !== text.toLowerCase() ? local : text;
  }

  /** A palette color's name ("light blue"). An author's own name for a color stays as it is. */
  localizeColorName(name: string): string {
    return this.localizeChoice(name, COLOR_NAMES);
  }

  localize(path: string): string {
    // As before, English returns whatever is at the path
    return this._translation(path) ?? lookup(TABLES.en, path);
  }

  /** The string in the controls language, or undefined if that's English, or it isn't translated */
  protected _translation(path: string): string | undefined {
    const language = this._language();
    if (language === 'en') return undefined;
    // Only a string counts: a missing key, or a group of strings, falls
    // through to English
    const text = added.get(language)?.(path) ?? lookup(TABLES[language], path);
    return typeof text === 'string' ? text : undefined;
  }

  /** A message with its {name}s filled in */
  message(path: string, values: MessageValues = {}): string {
    const translation = this._translation(path);
    return translation === undefined
      ? fill(lookup(TABLES.en, path), values, 'en')
      : fill(translation, values, this._language());
  }

  /**
   * A message that depends on a count: `path` has a form for "one", and one
   * for every "other" number. The language's own rules choose the form, so
   * one that has no singular, such as Japanese, always uses "other". Its {count} is
   * filled in too, unless `values` has one.
   */
  // Some languages have more forms ("few"); they use "other" until the
  // tables have those too
  countMessage(path: string, count: number, values: MessageValues = {}): string {
    const form = (language: ControlsLanguage) =>
      `${path}.${new Intl.PluralRules(language).select(count) === 'one' ? 'one' : 'other'}`;
    const all = { count, ...values };
    const language = this._language();
    const translation = this._translation(form(language));
    return translation === undefined
      ? fill(lookup(TABLES.en, form('en')), all, 'en')
      : fill(translation, all, language);
  }
}
