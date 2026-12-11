// FUZZY MATCHING for finding keyboard controls by what people call them,
// not by their exact names. A query matches a text when every word of the
// query matches some word of the text, in any order. A query word matches a
// text word when:
// - the text word starts with it ("son" → "sonification"),
// - they share a long stem ("annotate" → "annotation": the shared start is
//   at least 4 letters and most of the shorter word), or
// - it's one typo away, for words of 5 letters or more ("sonfication" →
//   "sonification"; a typo is a letter added, dropped, changed or two
//   letters swapped).
// Case and accents don't matter; punctuation keys ("[", ";") are words too.
//
// Everyday words for an action (keywords) are stricter: only the whole
// word, the word with one typo (5 letters or more), or a longer form of it
// ("highlighted" for "highlight") match, not its start ("high"), so a few
// letters don't pull in loosely related actions.

/** Lowercase, accents removed, split into words (single punctuation marks are words) */
export function fuzzyWords(text: string): string[] {
  return text
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}+,]/gu) ?? [];
}

// At most one edit apart (insertion, deletion, substitution, or swapping
// two neighbors)
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diffs: number[] = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) diffs.push(i);
    if (diffs.length === 1) return true;
    return diffs.length === 2 && diffs[1] === diffs[0] + 1
      && a[diffs[0]] === b[diffs[1]] && a[diffs[1]] === b[diffs[0]];
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.slice(i) === long.slice(i + 1);
}

/** Whether one query word matches one text word */
export function wordMatches(query: string, word: string): boolean {
  if (word.startsWith(query)) return true;
  let shared = 0;
  while (shared < query.length && shared < word.length && query[shared] === word[shared]) shared++;
  if (shared >= 4 && shared >= 0.7 * Math.min(query.length, word.length)) return true;
  if (query.length >= 5) {
    // One typo, against the whole word or against its start (the user may
    // not have finished typing)
    if (withinOneEdit(query, word)) return true;
    if (word.length > query.length && withinOneEdit(query, word.slice(0, query.length))) return true;
  }
  return false;
}

/** Whether one query word matches one keyword (see the top of this file) */
export function keywordMatches(query: string, keyword: string): boolean {
  if (query === keyword) return true;
  if (keyword.length >= 4 && query.startsWith(keyword)) return true;
  return query.length >= 5 && withinOneEdit(query, keyword);
}

/**
 * Whether every word of the query matches some word of the text (by
 * wordMatches) or of the keywords (by keywordMatches)
 */
export function fuzzyMatches(query: string, text: string | string[], keywords: string | string[] = []): boolean {
  const queryWords = fuzzyWords(query);
  if (!queryWords.length) return true;
  const words = (Array.isArray(text) ? text : [text]).flatMap(fuzzyWords);
  const keywordWords = (Array.isArray(keywords) ? keywords : [keywords]).flatMap(fuzzyWords);
  return queryWords.every(q => words.some(w => wordMatches(q, w)) || keywordWords.some(k => keywordMatches(q, k)));
}
