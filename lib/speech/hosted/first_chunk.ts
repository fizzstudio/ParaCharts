// SHORT FIRST CHUNK: a long first sentence is split so speech starts sooner.
//
// The model makes a sentence's audio all at once, so the first sound waits
// for the whole first sentence. Measured in Storybook (2026-12-18,
// paraVoices.timing()): a chart description's 109- and 127-character first
// sentences took 2.2 and 2.7 s before anything was heard; the first sentence
// after idle runs at about 0.25 s per second of audio, twice the warm rate.
// Every later sentence was ready before the one before it finished playing,
// so only the first chunk's length decides how soon speech starts.
//
// So the first sentence, if long, is split into a short first chunk (about 3
// s of audio), then a middle chunk short enough to be made while the first
// plays, then the rest. Each split is at a clause break (a comma, semicolon,
// colon, or dash followed by a space) where there is one, otherwise between
// words: a clause break keeps the voice's phrasing natural. Later sentences
// are left whole, since they're made while earlier ones play.
//
// Each chunk keeps its offset in the text, so the worker's word positions
// still map back to the source text and word highlighting stays aligned.

/** A piece of the normalized text, with its offset in it (UTF-16 code units) */
export interface Sentence { offset: number; text: string }

/**
 * The longest each chunk of the first sentence may be, in characters: the
 * first (about 3 s of audio), then the second (made while the first plays,
 * even at the first-after-idle rate). The rest of the sentence is one chunk.
 */
export const FIRST_CHUNK_LIMITS: readonly number[] = [50, 120];

/** A chunk shorter than this isn't split off (too short to sound natural) */
const MIN_CHUNK = 15;

// A clause break: punctuation followed by a space. Requiring the space keeps
// numbers like 1,234 and times like 10:30 whole.
const CLAUSE_BREAK = /[,;:–—](?=\s)/g;

/**
 * Where to cut `text` so the first part is at most `limit` characters: after
 * the last clause break that fits, else at the last space that fits. -1 if
 * there's no cut that leaves both parts at least MIN_CHUNK long.
 */
export function cutPoint(text: string, limit: number): number {
  if (text.length <= limit) return -1;
  const fits = (at: number) => at >= MIN_CHUNK && at <= limit && text.length - at >= MIN_CHUNK;
  let best = -1;
  for (const m of text.matchAll(CLAUSE_BREAK)) {
    const at = m.index! + 1;
    if (fits(at)) best = at;
  }
  if (best >= 0) return best;
  for (let at = text.lastIndexOf(' ', limit); at >= MIN_CHUNK; at = text.lastIndexOf(' ', at - 1)) {
    if (fits(at)) return at;
  }
  return -1;
}

/**
 * The sentences with the first one split into chunks (FIRST_CHUNK_LIMITS).
 * Whitespace at each cut is dropped, and each chunk's offset is where its
 * text starts.
 */
export function splitFirstSentence(sentences: Sentence[],
  limits: readonly number[] = FIRST_CHUNK_LIMITS): Sentence[] {
  if (!sentences.length) return sentences;
  const chunks: Sentence[] = [];
  let { offset, text } = sentences[0];
  for (const limit of limits) {
    const at = cutPoint(text, limit);
    if (at < 0) break;
    const head = text.slice(0, at).trimEnd();
    const rest = text.slice(at);
    const lead = rest.length - rest.trimStart().length;
    chunks.push({ offset, text: head });
    offset += at + lead;
    text = rest.trimStart();
  }
  chunks.push({ offset, text });
  return [...chunks, ...sentences.slice(1)];
}
