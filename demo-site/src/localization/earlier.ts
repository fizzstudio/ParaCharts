// WHAT WAS TRANSLATED BEFORE THIS TOOL, so that translators can check it
// rather than start from nothing. They're under a translator's own changes,
// and aren't saved or downloaded with them.
//
// Spanish: from the fizzstudio/translation repo (branch assests_translations),
// where the English is still the same. It's Mexican in style ("agregar"), but
// it's a start for the other kinds too.
// Japanese: ParaCharts' own table, which still needs a native speaker's review.
import jaJson from '../../../lib/assets/locales/ja.json' with { type: 'json' };
import { primaryLanguage } from '../../../lib/l10n/languages';
import { englishAt, pathsIn } from './controls';
import { type Drafts } from './drafts';
import es from './earlier/es.json' with { type: 'json' };

/** By path, leaving out any for a text that's no longer there */
export function earlierTexts(language: string): Drafts {
  const texts: Drafts = { es, ja: pathsIn(jaJson.ja) }[primaryLanguage(language)] ?? {};
  return Object.fromEntries(Object.entries(texts).filter(([path]) => englishAt(path) !== undefined));
}
