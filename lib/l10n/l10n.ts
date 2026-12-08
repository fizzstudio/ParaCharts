
import enJson from '../assets/locales/en.json' with { type: 'json' };
import jaJson from '../assets/locales/ja.json' with { type: 'json' };
import { type ControlsLanguage } from './languages';

export const en = enJson as any;

// LANGUAGE OPTIONS: one string table per controls language. A string missing
// from a table falls back to English.
const TABLES: Record<ControlsLanguage, any> = {
  en: (enJson as any).en,
  ja: (jaJson as any).ja,
};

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
      const text = lookup(TABLES[language], path);
      if (typeof text === 'string') return text;
    }
    // As before, English returns whatever is at the path
    return lookup(TABLES.en, path);
  }
}
