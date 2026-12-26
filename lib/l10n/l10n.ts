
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

export class Localization {
  /**
   * @param _language - Returns the current controls language. It's read on
   * every lookup, so a language change takes effect on the next render.
   */
  constructor(protected _language: () => ControlsLanguage = () => 'en') {}

  get language(): ControlsLanguage {
    return this._language();
  }

  localize(path: string): string {
    const language = this._language();
    if (language !== 'en') {
      // Only a string counts: a missing key, or a group of strings, falls
      // through to English
      const text = added.get(language)?.(path) ?? lookup(TABLES[language], path);
      if (typeof text === 'string') return text;
    }
    // As before, English returns whatever is at the path
    return lookup(TABLES.en, path);
  }
}
