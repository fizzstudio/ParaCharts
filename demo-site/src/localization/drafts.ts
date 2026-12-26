// THE TRANSLATOR'S CHANGES, saved in this browser. Not under "paracharts:",
// since the showcase's Reset button removes everything that starts with that.

/** Changed phrases, by name */
export type Drafts = Record<string, string>;

const keyFor = (language: string) => `localization-tool:${language}`;

export function loadDrafts(language: string): Drafts {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyFor(language)) ?? '{}');
    if (typeof saved !== 'object' || saved === null) return {};
    return Object.fromEntries(
      Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  } catch {
    // Storage may be blocked, or hold something else
    return {};
  }
}

/** Returns whether they could be saved */
export function saveDrafts(language: string, drafts: Drafts): boolean {
  try {
    localStorage.setItem(keyFor(language), JSON.stringify(drafts));
    return true;
  } catch {
    return false;
  }
}
