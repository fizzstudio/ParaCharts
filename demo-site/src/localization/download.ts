// THE FILE A TRANSLATOR SENDS US: what they changed, and what they say is
// right. Each phrase has its English, so that the file can be read on its own,
// and so that we can tell if the English has changed since.
import { type Drafts } from './drafts';
import { checkPhrase } from './phrases';

export interface TranslationFile {
  language: string;
  phrases: Record<string, {
    english?: string;
    translation: string;
    /** The translator says it's right, though it's the same as the English */
    isRight?: true;
    /** Why it can't be used yet */
    problems?: string[];
  }>;
}

/** `original` is each phrase in ChartSignal now: one that was changed back to it is left out */
export function translationFile(
  language: string,
  english: ReadonlyMap<string, string>,
  original: (id: string) => string | undefined,
  { changed, right }: { changed: Drafts; right: Drafts },
): TranslationFile {
  const phrases: TranslationFile['phrases'] = {};
  for (const id of [...new Set([...Object.keys(changed), ...Object.keys(right)])].sort()) {
    const translation = changed[id] ?? original(id);
    if (translation === undefined) continue;
    const isRight = right[id] === translation;
    if (!isRight && translation === original(id)) continue;

    const text = english.get(id);
    const problems = text === undefined ? ['ChartSignal has no such phrase now.'] : checkPhrase(text, translation);
    phrases[id] = {
      english: text,
      translation,
      ...(isRight && { isRight }),
      ...(problems.length > 0 && { problems }),
    };
  }
  return { language, phrases };
}

/** Save it on the reader's computer */
export function download(file: TranslationFile): void {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  const date = new Date();
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
  link.download = `paracharts-${file.language}-${day}.json`;
  link.click();
  // Not at once: some browsers are still reading it
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
