// SHORT FIRST CHUNK: a long first sentence is split so speech starts sooner.
//
// The model makes a sentence's audio all at once, so the first sound waits
// for the whole first sentence. Measured in Storybook (2026-12-18,
// paraVoices.timing()): a chart description's 109- and 127-character first
// sentences took 2.2 and 2.7 s before anything was heard; the first sentence
// after idle runs at about 0.25 s per second of audio, twice the warm rate.
// Every later sentence was ready before the one before it finished playing,
// so only the first chunk's length decides how soon speech starts. Split, the
// same descriptions started in 0.46 and 0.48 s.
//
// So the first sentence, if long, is split into a short first chunk (about 3
// s of audio), then a middle chunk short enough to be made while the first
// plays, then the rest. Later sentences are left whole, since they're made
// while earlier ones play.
//
// WHERE TO CUT: the model speaks each chunk as a whole utterance, so a cut
// mid-phrase is heard ("the numbers of passenger [pause] car sales", Doug,
// 2026-12-18). So a cut goes between phrases: after a clause break (a comma,
// semicolon, colon, or dash followed by a space), else before a word that
// starts a phrase (PHRASE_STARTS: prepositions and conjunctions), else, only
// if there's neither, between any two words. A chunk may run a little past
// its limit (STRETCH) to reach a clause or phrase break.
//
// JOINING THE PIECES (seamTrim): each chunk's audio has silence at both
// ends. Where a sentence was cut, most of it is trimmed, so the pieces join
// with about a word gap instead of a pause. The silence is measured in the
// audio (silenceAtEnds): the model's pad tokens account for only part of it
// (measured 2026-12-18: 445 ms of silence at the end of a piece, of which
// the pad was 150 ms; the rest is in the last word's own duration). The
// silence before a reading's first word is trimmed too (LEAD_KEEP).
//
// Each chunk keeps its offset in the text, so the worker's word positions
// still map back to the source text and word highlighting stays aligned.

/**
 * A piece of the normalized text, with its offset in it (UTF-16 code units).
 * `joinsNext`: the sentence was cut here, so the next piece continues it.
 */
export interface Sentence { offset: number; text: string; joinsNext?: boolean }

/**
 * The longest each chunk of the first sentence should be, in characters: the
 * first (about 3 s of audio), then the second (made while the first plays,
 * even at the first-after-idle rate). The rest of the sentence is one chunk.
 */
export const FIRST_CHUNK_LIMITS: readonly number[] = [50, 120];

/** How far past its limit a chunk may run to end at a clause or phrase break */
const STRETCH = 20;

/** A chunk shorter than this isn't split off (too short to sound natural) */
const MIN_CHUNK = 15;

// A clause break: punctuation followed by a space. Requiring the space keeps
// numbers like 1,234 and times like 10:30 whole.
const CLAUSE_BREAK = /[,;:–—](?=\s)/g;

/**
 * Words that start a phrase, by language: a cut just before one falls
 * between phrases. Prepositions and conjunctions that usually begin a new
 * phrase; not ones that bind tightly to the word before ("of", "de", "to"),
 * since "the numbers | of passenger cars" splits a phrase. Hindi's
 * postpositions follow their noun, so only its conjunctions are here.
 */
export const PHRASE_STARTS: Readonly<Record<string, readonly string[]>> = {
  en: ['in', 'on', 'at', 'from', 'over', 'with', 'without', 'during', 'between', 'across',
    'by', 'for', 'since', 'until', 'through', 'after', 'before', 'compared', 'versus',
    'and', 'or', 'but', 'while', 'which', 'where', 'when', 'because', 'although'],
  fr: ['dans', 'en', 'sur', 'avec', 'sans', 'pour', 'par', 'entre', 'depuis', 'pendant',
    'après', 'avant', 'et', 'ou', 'mais', 'qui', 'où', 'quand', 'parce'],
  es: ['en', 'con', 'sin', 'para', 'por', 'desde', 'hasta', 'entre', 'durante', 'sobre',
    'después', 'antes', 'y', 'o', 'pero', 'donde', 'cuando', 'porque', 'mientras'],
  hi: ['और', 'या', 'लेकिन', 'परंतु', 'जबकि', 'क्योंकि', 'जो', 'जब'],
};

/**
 * The best of `points` (cut positions): the last within `limit`, else the
 * first within `limit + STRETCH`. -1 if none.
 */
function pick(points: number[], limit: number): number {
  const within = points.filter(p => p <= limit);
  if (within.length) return within.at(-1)!;
  return points.find(p => p <= limit + STRETCH) ?? -1;
}

/**
 * Where to cut `text` so the first part is about `limit` characters at most:
 * after a clause break, else before a word that starts a phrase in `lang`
 * (for each, the last within the limit, else the first a little past it),
 * else at the last space within the limit. Both parts must be at least
 * MIN_CHUNK long. -1 if there's no such cut, or no need for one.
 */
export function cutPoint(text: string, limit: number, lang = 'en'): number {
  if (text.length <= limit) return -1;
  const fits = (at: number) => at >= MIN_CHUNK && text.length - at >= MIN_CHUNK;
  const clauses = [...text.matchAll(CLAUSE_BREAK)].map(m => m.index! + 1).filter(fits);
  const clause = pick(clauses, limit);
  if (clause >= 0) return clause;
  const starts = new Set(PHRASE_STARTS[lang.split('-')[0].toLowerCase()] ?? []);
  const spaces: number[] = [];
  for (const m of text.matchAll(/\s+/g)) if (fits(m.index!)) spaces.push(m.index!);
  const phrases = spaces.filter(at => {
    const word = text.slice(at).trimStart().split(/[\s,;:]/)[0].toLowerCase();
    return starts.has(word);
  });
  const phrase = pick(phrases, limit);
  if (phrase >= 0) return phrase;
  return spaces.filter(at => at <= limit).at(-1) ?? -1;
}

/**
 * The sentences with the first one split into chunks (FIRST_CHUNK_LIMITS).
 * Whitespace at each cut is dropped, each chunk's offset is where its text
 * starts, and each chunk but the last of the sentence has `joinsNext`.
 */
export function splitFirstSentence(sentences: Sentence[], lang = 'en',
  limits: readonly number[] = FIRST_CHUNK_LIMITS): Sentence[] {
  if (!sentences.length) return sentences;
  const chunks: Sentence[] = [];
  let { offset, text } = sentences[0];
  for (const limit of limits) {
    const at = cutPoint(text, limit, lang);
    if (at < 0) break;
    const head = text.slice(0, at).trimEnd();
    const rest = text.slice(at);
    const lead = rest.length - rest.trimStart().length;
    chunks.push({ offset, text: head, joinsNext: true });
    offset += at + lead;
    text = rest.trimStart();
  }
  chunks.push({ ...sentences[0], offset, text });
  return [...chunks, ...sentences.slice(1)];
}

/**
 * Silence kept at a join, in seconds. A third of it is kept before the next
 * piece's speech, two thirds after the last piece's, since a word's sound
 * fades out more slowly than it starts. Chosen by ear (Doug, 2026-12-18,
 * with voice_tuning.ts's development-only slider): 40 ms sounded right, 0
 * too fast, 150 barely different from no trimming.
 */
export const JOIN_GAP = 0.04;
/**
 * Silence kept before the first word of a reading, in seconds. The model
 * starts every piece with about 315 ms of silence (measured 2026-12-18), so
 * untrimmed, every reading, even a short data point, started that much
 * later than it could.
 */
export const LEAD_KEEP = 0.03;
/** Audio always kept, so a trim can never leave nothing */
const MIN_PLAYED = 0.05;
/**
 * Below this level a sample counts as silence: about -40 dB below full
 * scale, under the quietest speech sounds' level but above the model's noise
 */
const SILENCE_LEVEL = 0.01;

/**
 * Seconds of silence at the start and end of `waveform`: before the first
 * sample and after the last whose level reaches `threshold`
 */
export function silenceAtEnds(waveform: ArrayLike<number>, sampleRate: number,
  threshold = SILENCE_LEVEL): [number, number] {
  let first = 0;
  while (first < waveform.length && Math.abs(waveform[first]) < threshold) first++;
  if (first === waveform.length) return [waveform.length / sampleRate, 0];
  let last = waveform.length - 1;
  while (last > first && Math.abs(waveform[last]) < threshold) last--;
  return [first / sampleRate, (waveform.length - 1 - last) / sampleRate];
}

/**
 * How much of a piece's audio to play, in seconds: from `start`, for
 * `duration`. Where the piece continues the one before (`joinsPrev`), the
 * silence before its speech is trimmed; where the next continues it
 * (`joinsNext`), the silence after. `silence` is the silence measured at
 * each end (silenceAtEnds()); `gap` is the silence kept at a join. The
 * first piece of a reading (`opensReading`) keeps only LEAD_KEEP of the
 * silence before its speech, so speech starts sooner. Real sentence ends
 * keep their silence.
 */
export function seamTrim(audioSec: number, silence: readonly [number, number],
  joinsPrev: boolean, joinsNext: boolean, gap = JOIN_GAP,
  opensReading = false): { start: number; duration: number } {
  let start = opensReading ? Math.max(0, silence[0] - LEAD_KEEP)
    : joinsPrev ? Math.max(0, silence[0] - gap / 3) : 0;
  let end = joinsNext ? Math.max(0, silence[1] - gap * 2 / 3) : 0;
  // Never trim into the last MIN_PLAYED seconds
  const spare = audioSec - MIN_PLAYED;
  if (start + end > spare) {
    const scale = Math.max(0, spare) / (start + end);
    start *= scale;
    end *= scale;
  }
  return { start, duration: audioSec - start - end };
}
