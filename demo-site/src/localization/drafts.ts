// THE TRANSLATOR'S CHANGES, saved in this browser. Not under "paracharts:",
// since the showcase's Reset button removes everything that starts with that.

/** Phrases, by name */
export type Drafts = Record<string, string>;

/**
 * What's saved: the phrases that were changed, or those the translator says
 * are right though they're the same as the English, or from earlier work.
 * Those are saved with their text, since only that text is right.
 */
export type DraftKind = 'changed' | 'right';

const keyFor = (language: string, kind: DraftKind) =>
  `localization-tool:${language}${kind === 'right' ? ':right' : ''}`;

export function loadDrafts(language: string, kind: DraftKind = 'changed'): Drafts {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyFor(language, kind)) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).filter((entry): entry is [string, string] =>
        typeof entry[1] === 'string' && entry[1] !== ''));
  } catch {
    // Storage may be blocked, or hold something else
    return {};
  }
}

/** Returns whether they could be saved */
export function saveDrafts(language: string, drafts: Drafts, kind: DraftKind = 'changed'): boolean {
  try {
    localStorage.setItem(keyFor(language, kind), JSON.stringify(drafts));
    return true;
  } catch {
    return false;
  }
}
