// LOADING A FILE THAT WAS DOWNLOADED FROM THIS PAGE (download.ts), so that work
// can move to another computer, or to another translator. This only reads the
// file and adds it to what's saved. The page then starts again, and checks
// each translation as it does anything saved (checkPhrase(), checkControlText()).
import { withoutRepeats } from './controls';
import { type TranslationFile } from './download';
import { type Drafts, type Work } from './drafts';

/** What's in a file. Undefined if it isn't one of ours. A translation that isn't text is left out. */
export function readTranslationFile(contents: string): TranslationFile | undefined {
  let file: unknown;
  try {
    file = JSON.parse(contents);
  } catch {
    return undefined;
  }
  const { language, phrases } = (file ?? {}) as Record<string, unknown>;
  if (typeof language !== 'string' || typeof phrases !== 'object' || phrases === null) return undefined;
  return {
    language,
    phrases: Object.fromEntries(Object.entries(phrases as Record<string, unknown>).flatMap(([id, phrase]) => {
      const { translation, isRight } = (phrase ?? {}) as Record<string, unknown>;
      return typeof translation === 'string' && translation.trim() !== ''
        ? [[id, { translation, ...(isRight === true && { isRight }) }]] : [];
    })),
  };
}

/** What to save once a file is loaded, and the saved changes it replaces with different ones */
export function withFile(
  { phrases }: TranslationFile, saved: Work, earlier: Drafts,
): { work: Work; replaced: Drafts } {
  const entries = Object.entries(phrases);
  const loaded = Object.fromEntries(entries.map(([id, { translation }]) => [id, translation]));
  return {
    work: {
      changed: withoutRepeats({ ...saved.changed, ...loaded }, Object.keys(loaded), earlier),
      right: {
        ...saved.right,
        ...Object.fromEntries(entries.flatMap(([id, { translation, isRight }]) => isRight ? [[id, translation]] : [])),
      },
    },
    // Sorted, so that the same ones always compare as the same
    replaced: Object.fromEntries(Object.keys(loaded).sort()
      .filter((id) => saved.changed[id] !== undefined && saved.changed[id] !== loaded[id])
      .map((id) => [id, saved.changed[id]])),
  };
}
