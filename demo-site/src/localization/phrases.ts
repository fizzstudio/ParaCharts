// THE PHRASES CHARTSIGNAL MAKES DESCRIPTIONS FROM, for one language: checking
// a translator's changes, putting them into use, and finding which phrases a
// piece of text came from.
//
// ChartSignal has no way to change its phrases yet, so this changes the table
// it has in memory (a summarizer's `templates`). That relies on its internals,
// which is all right for a test, and not for the finished tool
// (_ignore/ai/claude/localization-tool-plan.md).

/** Phrases by name; most are in groups, such as TREND */
export type PhraseTable = { [name: string]: string | { [name: string]: string } };

// ---------------------------------------------------------------------------
// Checking a phrase
// ---------------------------------------------------------------------------

// The code in a phrase:
//   ${name:Type} or ${name:Type#format}  a value, filled in by ChartSignal
//   @[action] … </span>                  text that highlights part of the chart
//   ${name:Tag} … </span>                the same, with an action worked out
const CODE = /\$\{([^{}]*)\}|@\[([^\[\]]*)\]|<\/span>/g;
const FORMATS = /^(cap|nocap|period|noperiod|ord|abbrev|prep|sp<|sp>|sp<>|\.\d)$/;

// Marks put around phrases while text is being traced (LivePhrases). They're
// in Unicode's private use area, so no real text has them.
const FIRST_MARK = 0xE000;
const END_MARK = 0xF8FF;
const MARKS = /[\uE000-\uF8FF]/;

/**
 * What's wrong with a translation, in words for its translator; empty if
 * nothing is.
 *
 * THIS IS A SECURITY CHECK TOO. Charts put descriptions on the page as HTML,
 * and run the actions they name. So a phrase may use only the code that its
 * English has, and no HTML. Every phrase must pass before it's used,
 * including one that was saved earlier.
 */
export function checkPhrase(english: string, translation: string): string[] {
  if (translation.trim() === '') return ['It\'s empty.'];
  const problems: string[] = [];

  const expected = codeIn(english);
  const found = codeIn(translation);
  for (const code of new Set([...expected.names, ...found.names])) {
    const difference = count(found.names, code) - count(expected.names, code);
    if (difference < 0) problems.push(`${code} is missing.`);
    if (difference > 0) {
      problems.push(expected.names.includes(code)
        ? `${code} is there too many times.`
        : `${code} isn't in the English.`);
    }
  }
  for (const format of found.formats) {
    if (!FORMATS.test(format)) problems.push(`#${format} isn't a format.`);
  }
  if (!found.isBalanced) problems.push('Each highlight needs one </span>, after its text.');
  if (/[<>&]|\$\{|@\[/.test(found.text)) {
    problems.push('Apart from the code in the English, it can\'t have <, >, &, ${, or @[.');
  }
  if (MARKS.test(translation)) problems.push('It has a character that isn\'t text.');
  return problems;
}

/**
 * What a translator has to fix: what checkPhrase() finds, but not code that
 * the translation ChartSignal has already was missing too. Some of its Spanish
 * lacks its highlights, which would keep a translator from fixing a word.
 * Only a "missing" is let through, which can't be unsafe.
 */
export function problemsToFix(english: string, original: string, translation: string): string[] {
  const known = checkPhrase(english, original).filter((problem) => problem.endsWith(' is missing.'));
  return checkPhrase(english, translation).filter((problem) => !known.includes(problem));
}

/** Whether a phrase has words to translate, and isn't only code */
export const hasWords = (phrase: string): boolean => /\p{L}/u.test(codeIn(phrase).text);

/**
 * Whether a phrase still has the English's words. Some are right as they are, such as "in" in German.
 */
export function isStillEnglish(english: string, translation: string): boolean {
  return translation === english && hasWords(english);
}

const count = (list: string[], item: string) => list.filter((other) => other === item).length;

function codeIn(phrase: string) {
  const names: string[] = [];
  const formats: string[] = [];
  let depth = 0;
  let isBalanced = true;
  const text = phrase.replace(CODE, (code, value?: string, action?: string) => {
    if (value !== undefined) {
      const [name, ...format] = value.split('#');
      names.push(`\${${name}}`);
      if (format.length > 0) formats.push(format.join('#'));
      if (name.endsWith(':Tag')) depth++;
    } else if (action !== undefined) {
      names.push(code);
      depth++;
    } else {
      depth--;
    }
    // Highlights can't be inside each other, or end before they start
    if (depth < 0 || depth > 1) isBalanced = false;
    return ' ';
  });
  return { names, formats, text, isBalanced: isBalanced && depth === 0 };
}

// ---------------------------------------------------------------------------
// Using and tracing phrases
// ---------------------------------------------------------------------------

/** Where a phrase's text is, in a description */
export interface PhraseRange {
  id: string;
  /** The phrase it's directly inside, if any */
  parent?: string;
  start: number;
  end: number;
}

/** A description, and the phrases it's made of */
export interface TracedText {
  text: string;
  /** In order of appearance. Phrases can be inside each other. */
  ranges: PhraseRange[];
  /** Whether the ranges' positions are known (placeRanges()). Which phrases they are always is. */
  isPlaced: boolean;
  /** Phrases ChartSignal looked up that aren't in the text */
  unused: string[];
}

/** Phrases, each with the one it's listed under: undefined if that's none */
export type Outline = Map<string, string | undefined>;

/**
 * Add a description's phrases to an outline of how they're made of each other.
 * Each is there once, under the first phrase it was found in, even if others
 * use it too. A plural is part of its singular. Those already there stay
 * where they are.
 */
export function addToOutline(outline: Outline, ranges: PhraseRange[]): void {
  for (const { id, parent } of ranges) {
    const mainId = mainIdOf(id);
    if (!outline.has(mainId)) outline.set(mainId, parent);
  }
}

/** The phrases listed directly under this one, or under none */
export function childrenIn(outline: Outline, parent?: string): string[] {
  return [...outline].filter(([, other]) => other === parent).map(([id]) => id);
}

/**
 * What a phrase says in these descriptions, with its code filled in, such as
 * "the median age". Each wording once, whatever its capitals.
 */
export function examplesOf(id: string, texts: Iterable<TracedText>): string[] {
  const examples = new Map<string, string>();
  for (const { text, ranges, isPlaced } of texts) {
    if (!isPlaced) continue;
    for (const range of ranges) {
      const example = text.slice(range.start, range.end).trim();
      const key = example.toLowerCase();
      if (range.id === id && example !== '' && !examples.has(key)) examples.set(key, example);
    }
  }
  return [...examples.values()];
}

/** Every phrase in a table, by name: 'TREND.RISES', or 'COPULA' if it's in no group */
export function phrasesIn(table: PhraseTable): Map<string, string> {
  return new Map(Object.entries(table).flatMap(([name, value]) => typeof value === 'string'
    ? [[name, value] as const]
    : Object.entries(value).map(([inner, text]) => [`${name}.${inner}`, text] as const)));
}

// ---------------------------------------------------------------------------
// Counted phrases: "1 record", "21 records"
// ---------------------------------------------------------------------------

// ChartSignal has only the singular of a noun, and makes the plural by English
// rules in every language. So here the plural is a phrase of its own, named
// after the singular ("RECORD#other"), and is checked, changed, and saved like
// any other. "other" is the plural in Intl.PluralRules: all that English and
// German need. Spanish has another, for millions, and Mandarin has no plural.

/** The phrases that are counted. Only this one for now: other nouns come from the chart's data. */
export const COUNTED = ['RECORD'];

const PLURAL = '#other';
export const pluralIdOf = (id: string) => id + PLURAL;
/** The phrase that this is a form of, or itself */
const mainIdOf = (id: string) => id.endsWith(PLURAL) ? id.slice(0, -PLURAL.length) : id;

/** One language's phrases in ChartSignal, which can be changed while the page is open */
export class LivePhrases {
  private readonly _original: Map<string, string>;
  private readonly _current: Map<string, string>;
  private readonly _ids: string[];
  private _isMarking = false;
  private _read = new Set<string>();

  /** `plurals` are the counted phrases' plurals now, by the singular's name */
  constructor(table: PhraseTable, plurals: Readonly<Record<string, string>> = {}) {
    this._original = phrasesIn(table);
    for (const [id, plural] of Object.entries(plurals)) this._original.set(pluralIdOf(id), plural);
    this._current = new Map(this._original);
    this._ids = [...this._original.keys()];
    // ChartSignal keeps the table itself, in several places, so each phrase
    // is replaced where it is by one that asks here for its text
    for (const [name, value] of Object.entries(table)) {
      if (typeof value === 'string') {
        this._replace(table, name, name);
      } else {
        for (const inner of Object.keys(value)) this._replace(value, inner, `${name}.${inner}`);
      }
    }
  }

  private _replace(group: object, name: string, id: string): void {
    Object.defineProperty(group, name, {
      enumerable: true,
      configurable: true,
      get: () => {
        if (this._isMarking) this._read.add(id);
        return this._textOf(id);
      },
    });
  }

  /** A phrase's text, as ChartSignal gets it: marked, while tracing */
  private _textOf(id: string): string {
    const text = this._current.get(id)!;
    return this._isMarking
      ? String.fromCharCode(FIRST_MARK + this._ids.indexOf(id)) + text + String.fromCharCode(END_MARK)
      : text;
  }

  /** The plural of a word ChartSignal is about to count, if it's one of the counted phrases */
  pluralOf(word: string): string | undefined {
    const id = COUNTED.find((id) => this._original.has(pluralIdOf(id)) && this._textOf(id) === word);
    return id && this._textOf(pluralIdOf(id));
  }

  get(id: string): string | undefined {
    return this._current.get(id);
  }

  /** Its text before any changes */
  original(id: string): string | undefined {
    return this._original.get(id);
  }

  /** Start from this text instead, as if ChartSignal had it. Check it first. */
  startFrom(id: string, text: string): void {
    this.set(id, text);
    this._original.set(id, text);
  }

  /** Use this text. Check it first (checkPhrase()). */
  set(id: string, text: string): void {
    if (!this._original.has(id)) throw new Error(`No phrase is named ${id}`);
    this._current.set(id, text);
  }

  /**
   * Find which phrases a description comes from, by making it twice: as it
   * is, and with each phrase marked. `describe` has to make a new summarizer
   * each time, since a summarizer keeps some text from when it's made.
   *
   * Nothing else may make descriptions meanwhile, or they'd have marks too.
   */
  async trace(describe: () => Promise<string>): Promise<TracedText> {
    const text = await describe();
    this._read = new Set();
    this._isMarking = true;
    let marked: string;
    try {
      marked = await describe();
    } finally {
      this._isMarking = false;
    }
    const { text: unmarked, ranges } = readMarks(marked, this._ids);
    const placed = placeRanges(ranges, unmarked, text);
    const used = new Set(ranges.map(({ id }) => id));
    return {
      text,
      ranges: placed ?? ranges,
      isPlaced: placed !== undefined,
      unused: [...this._read].filter((id) => !used.has(id)),
    };
  }
}

/** Take the marks out of a description, and say where they were */
export function readMarks(marked: string, ids: string[]): { text: string; ranges: PhraseRange[] } {
  let text = '';
  const ranges: PhraseRange[] = [];
  const open: PhraseRange[] = [];
  for (const char of marked) {
    const code = char.charCodeAt(0);
    if (code === END_MARK) {
      const range = open.pop();
      if (range) range.end = text.length;
    } else if (code >= FIRST_MARK && code < FIRST_MARK + ids.length) {
      const range: PhraseRange = {
        id: ids[code - FIRST_MARK], parent: open.at(-1)?.id, start: text.length, end: text.length,
      };
      ranges.push(range);
      open.push(range);
    } else {
      text += char;
    }
  }
  for (const range of open) range.end = text.length;
  return { text, ranges };
}

/**
 * Move ranges from the text that was marked to the same places in the real
 * text. The two can differ within a word: ChartSignal doesn't always make a
 * marked word plural, or capitalize it. So they're matched word by word, and
 * an ending added to a phrase's last word becomes part of its range.
 * Undefined if they don't have the same number of words.
 */
export function placeRanges(ranges: PhraseRange[], from: string, to: string): PhraseRange[] | undefined {
  const words = (text: string) => [...text.matchAll(/\S+/g)]
    .map(({ 0: word, index }) => ({ start: index, end: index + word.length }));
  const fromWords = words(from);
  const toWords = words(to);
  if (fromWords.length !== toWords.length) return undefined;

  // A start is counted from its word's start, and an end from its word's end
  const place = (position: number, edge: 'start' | 'end') => {
    const index = edge === 'start'
      ? fromWords.findIndex((word) => position < word.end)
      : fromWords.findLastIndex((word) => position > word.start);
    if (index === -1) return edge === 'start' ? to.length : 0;
    const placed = toWords[index][edge] + position - fromWords[index][edge];
    return Math.min(Math.max(placed, 0), to.length);
  };
  return ranges.map(({ start, end, ...phrase }) => {
    const placedStart = place(start, 'start');
    return { ...phrase, start: placedStart, end: Math.max(placedStart, place(end, 'end')) };
  });
}
