// THE TRANSLATOR'S WORK, saved in this browser. Not under "paracharts:",
// since the showcase's Reset button removes everything that starts with that.

/** Phrases, by name */
export type Drafts = Record<string, string>;

/**
 * A translator's work in one language. It's saved as one record, so that both
 * parts are saved, or neither is.
 */
export interface Work {
  /** The phrases that were changed */
  changed: Drafts;
  /**
   * Those the translator says are right though they're the same as the
   * English, or from earlier work: with their text, since only that text is right
   */
  right: Drafts;
}
const PARTS = ['changed', 'right'] as const satisfies readonly (keyof Work)[];

export const keyFor = (language: string): string => `localization-tool:work:${language}`;

/** Only what's text, and not empty: an empty one is the same as none */
const draftsIn = (value: unknown): Drafts => typeof value !== 'object' || value === null ? {}
  : Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] =>
    typeof entry[1] === 'string' && entry[1] !== ''));

/** A copy, without empty texts */
export const copyOf = ({ changed, right }: Work): Work =>
  ({ changed: draftsIn(changed), right: draftsIn(right) });

export function loadWork(language: string): Work {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyFor(language)) ?? '{}');
    return copyOf({ changed: {}, right: {}, ...(saved as Partial<Work> | null) });
  } catch {
    // Storage may be blocked, or hold something else
    return { changed: {}, right: {} };
  }
}

/** Returns whether it could be saved. If not, what was saved before is still there. */
export function saveWork(language: string, work: Work): boolean {
  try {
    localStorage.setItem(keyFor(language), JSON.stringify(copyOf(work)));
    return true;
  } catch {
    return false;
  }
}

/** Something that another tab changed. Without text, it was removed. */
export interface OtherChange {
  part: keyof Work;
  id: string;
  text?: string;
}

/**
 * Put this tab's changes into what's saved now, which another tab may have
 * changed since this one last read it (`before`). So each tab saves only what
 * was changed in it, and removes only what was removed in it.
 */
export function mergeWork(before: Work, mine: Work, now: Work): {
  work: Work;
  /** What to change here, to match what's saved */
  others: OtherChange[];
  /** What both changed, to different texts. This tab's is used, since it's the latest. */
  conflicts: OtherChange[];
} {
  const work = copyOf(now);
  const others: OtherChange[] = [];
  const conflicts: OtherChange[] = [];
  const own = copyOf(mine);
  for (const part of PARTS) {
    for (const id of new Set([before, own, now].flatMap((each) => Object.keys(each[part])))) {
      const [old, text, saved] = [before[part][id], own[part][id], now[part][id]];
      if (text === saved) continue;
      if (text === old) {
        others.push({ part, id, text: saved });
        continue;
      }
      if (saved !== old) conflicts.push({ part, id, text: saved });
      if (text === undefined) delete work[part][id];
      else work[part][id] = text;
    }
  }
  return { work, others, conflicts };
}
