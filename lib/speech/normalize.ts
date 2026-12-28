// SPEECH NORMALIZER: rewrites text into
// a form a speech engine reads correctly, and keeps a map from the spoken text
// back to the source text, so word highlights still land on the right
// characters of what the reader sees.
//
// Application-agnostic: it doesn't change the source text, and it works on any
// text (chart descriptions, annotations, content ParaCharts didn't generate).
// Engines that normalize internally (Web Speech) don't need it; engines that
// phonemize raw text (such as Paradee, with misaki's English G2P) do.
//
// Language data comes from Intl wherever Intl has it: number separators and
// the minus sign, month names, the field order of numeric dates, the spoken
// long form of a date, ordinal categories, and long unit names. Only what Intl
// lacks is tabulated here: the word that joins a range, and English ordinal
// suffixes.
//
// Rules, in priority order (an earlier rule wins where matches overlap):
// 1. Dates: ISO (2024-03-15), numeric in the locale's field order
//    (02/28/2024 in en-US, 28/02/2024 in en-GB), and month-name dates
//    (Jan 5, 2023; 5 January 2023; Jan 5; January 2023), spoken in Intl's
//    long form, with an ordinal day where the language uses one.
// 2. Number ranges: an en or em dash between two numbers, or a hyphen between
//    two plain numbers with no spaces (5-10, not 555-123-4567), get the
//    language's range word: "2005 to 2018".
// 3. Money magnitudes: a currency symbol, a number, and a magnitude suffix
//    ($5m, €3.5bn, £200k) get Intl's long compact form, with the symbol
//    kept for the voice to read: "$5 million", which voices (misaki's
//    English G2P among them) read as "five million dollars".
// 4. Units: a number followed by a unit symbol (120 km/h, 22 °C) gets Intl's
//    long unit name ("120 kilometers per hour").
// 5. Minus sign: U+2212 (or the locale's minus sign) before a digit becomes
//    ASCII "-", which G2P front ends read as "minus".
// Anything not recognized is left unchanged. Field order is never guessed
// from the values.

/** A piece of the spoken text and the source text it came from */
export interface NormalizedSegment {
  /** UTF-16 range in the spoken text */
  from: number;
  to: number;
  /** UTF-16 range in the source text */
  sourceFrom: number;
  sourceTo: number;
  /** True if copied unchanged (offsets inside it map one to one) */
  identity: boolean;
}

export class NormalizedText {
  constructor(
    readonly source: string,
    readonly spoken: string,
    readonly segments: readonly NormalizedSegment[],
  ) {}

  /**
   * The source range for spoken range [start, end). Inside copied text the
   * mapping is exact; a rewritten piece maps to its whole source token (so
   * every spoken word of a date marks the whole written date).
   */
  toSource(start: number, end: number): { start: number; end: number } {
    // The segments the range overlaps; an empty range counts as one
    // character wide, so it still finds its segment
    const hit = this.segments.filter(s => s.to > start && s.from < Math.max(end, start + 1));
    if (!hit.length) {
      const pos = Math.min(start, this.source.length);
      return { start: pos, end: pos };
    }
    const first = hit[0];
    const last = hit[hit.length - 1];
    const sourceStart = first.identity ? first.sourceFrom + (Math.max(start, first.from) - first.from) : first.sourceFrom;
    const sourceEnd = last.identity ? last.sourceFrom + (Math.min(end, last.to) - last.from) : last.sourceTo;
    return { start: sourceStart, end: Math.max(sourceStart, sourceEnd) };
  }
}

// ---------------------------------------------------------------------------
// The only tables: what Intl doesn't provide
// ---------------------------------------------------------------------------

/** The word joining the ends of a range, by primary language. No entry: ranges are left as written. */
const RANGE_WORD: Record<string, string> = {
  en: 'to', fr: 'à', es: 'a', it: 'a', pt: 'a', de: 'bis', nl: 'tot', hi: 'से',
};

/** Ordinal suffixes by Intl.PluralRules ordinal category, for languages that write dates with ordinal days */
const ORDINAL_SUFFIX: Record<string, Partial<Record<Intl.LDMLPluralRule, string>>> = {
  en: { one: 'st', two: 'nd', few: 'rd', other: 'th' },
};

/**
 * Unit symbols, which are international, mapped to Intl's unit identifiers.
 * Intl supplies the long, localized names. Ambiguous symbols are left out:
 * "in" (a word), "M" (million), "s" and "h" alone.
 */
const UNIT_SYMBOLS: Record<string, string> = {
  'km/h': 'kilometer-per-hour', 'kph': 'kilometer-per-hour', 'mph': 'mile-per-hour', 'm/s': 'meter-per-second',
  '°C': 'celsius', '℃': 'celsius', '°F': 'fahrenheit', '℉': 'fahrenheit',
  // 'm' is also a lowercase "m" for million ("$5m"); unitRule() skips a
  // number after a currency symbol, so that isn't read as meters
  'km': 'kilometer', 'cm': 'centimeter', 'mm': 'millimeter', 'm': 'meter', 'mi': 'mile', 'ft': 'foot', 'yd': 'yard',
  'kg': 'kilogram', 'g': 'gram', 'lb': 'pound', 'lbs': 'pound', 'oz': 'ounce',
  'L': 'liter', 'l': 'liter', 'mL': 'milliliter', 'ml': 'milliliter', 'gal': 'gallon',
  'ms': 'millisecond', 'min': 'minute', 'hr': 'hour', 'hrs': 'hour',
  'KB': 'kilobyte', 'MB': 'megabyte', 'GB': 'gigabyte', 'TB': 'terabyte',
  'ha': 'hectare',
};

// ---------------------------------------------------------------------------
// Locale data from Intl, cached per language
// ---------------------------------------------------------------------------

/** What the rules need to know about one language, mostly read from Intl */
interface LocaleData {
  lang: string;
  /** Primary language subtag, e.g. 'en' */
  primary: string;
  /** Thousands separator, decimal mark and minus sign, as the locale writes them */
  group: string;
  decimal: string;
  minus: string;
  /** Order of day/month/year in the locale's numeric date */
  numericOrder: ('day' | 'month' | 'year')[];
  /** Lowercased month names and abbreviations (without a trailing period) -> month 1-12 */
  months: Map<string, number>;
  /** Regex source matching any key of `months` */
  monthPattern: string;
  /** Regex source matching a number as the locale writes it, e.g. -1,234.5 */
  numberPattern: string;
}

const localeCache = new Map<string, LocaleData>();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function localeData(lang: string): LocaleData {
  let data = localeCache.get(lang);
  if (data) return data;
  // A sample number with a sign, groups and a fraction shows all three marks
  const parts = new Intl.NumberFormat(lang).formatToParts(-1234567.5);
  const part = (type: string, fallback: string) => parts.find(p => p.type === type)?.value ?? fallback;
  const group = part('group', ',');
  const decimal = part('decimal', '.');
  const minus = part('minusSign', '-');
  // The field order of a short numeric date, e.g. ['month', 'day', 'year']
  // for en-US
  const numericOrder = new Intl.DateTimeFormat(lang, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' })
    .formatToParts(Date.UTC(2024, 10, 22))
    .filter(p => p.type === 'day' || p.type === 'month' || p.type === 'year')
    .map(p => p.type as 'day' | 'month' | 'year');
  const months = new Map<string, number>();
  for (const style of ['long', 'short'] as const) {
    const format = new Intl.DateTimeFormat(lang, { month: style, timeZone: 'UTC' });
    for (let m = 0; m < 12; m++) {
      const name = format.format(Date.UTC(2024, m, 15)).replace(/\.$/, '').toLocaleLowerCase(lang);
      if (name && !/^\d+$/.test(name)) months.set(name, m + 1);
    }
  }
  // English also writes "Sept"
  if (primaryOf(lang) === 'en') months.set('sept', 9);
  // Longest first, so "June" is tried before "Jun"
  const monthPattern = [...months.keys()].sort((a, b) => b.length - a.length).map(escape).join('|');
  // A group separator may be a (narrow) no-break space, so accept any space-like one
  const g = /\s/.test(group) ? '[\\s\\u00a0\\u202f]' : escape(group);
  const d = escape(decimal);
  const sign = `[-\\u2212${escape(minus)}]?`;
  // Grouped digits (1,234,567) or plain digits, then an optional fraction
  const numberPattern = `${sign}(?:\\d{1,3}(?:${g}\\d{3})+|\\d+)(?:${d}\\d+)?`;
  data = { lang, primary: primaryOf(lang), group, decimal, minus, numericOrder, months, monthPattern, numberPattern };
  localeCache.set(lang, data);
  return data;
}

const primaryOf = (lang: string) => lang.toLowerCase().split(/[-_]/)[0];

/** A number as written in the locale, as a JS number (NaN if it isn't one) */
function parseNumber(text: string, data: LocaleData): number {
  let s = text.replace(/[−]/g, '-');
  if (data.minus !== '-') s = s.split(data.minus).join('-');
  s = s.split(data.group).join('').replace(/[\s  ]/g, '');
  if (data.decimal !== '.') s = s.split(data.decimal).join('.');
  return Number(s);
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

function isValidDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** A date in the language's long form, with an ordinal day where the language uses one */
function spokenDate(data: LocaleData, year: number | null, month: number, day: number | null): string {
  const options: Intl.DateTimeFormatOptions = { month: 'long', timeZone: 'UTC' };
  if (day !== null) options.day = 'numeric';
  if (year !== null) options.year = 'numeric';
  const parts = new Intl.DateTimeFormat(data.lang, options).formatToParts(Date.UTC(year ?? 2024, month - 1, day ?? 1));
  const suffixes = ORDINAL_SUFFIX[data.primary];
  const ordinal = suffixes ? new Intl.PluralRules(data.lang, { type: 'ordinal' }) : null;
  return parts.map(p => {
    if (p.type === 'day' && ordinal && day !== null) return `${day}${suffixes![ordinal.select(day)] ?? ''}`;
    return p.value;
  }).join('');
}

function spokenUnit(data: LocaleData, value: number, unit: string, numberText: string): string | null {
  const decimals = numberText.includes(data.decimal) ? numberText.split(data.decimal).pop()!.length : 0;
  try {
    return new Intl.NumberFormat(data.lang, {
      style: 'unit', unit, unitDisplay: 'long',
      minimumFractionDigits: decimals, maximumFractionDigits: decimals,
    }).format(value);
  } catch {
    return null; // a unit this Intl doesn't support
  }
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/**
 * A rewrite of source range [start, end) as one or more spoken pieces. Each
 * rule returns these; normalizeForSpeech() picks the ones that don't
 * overlap and joins them with the unchanged text between.
 */
interface Rewrite {
  start: number;
  end: number;
  pieces: { text: string; sourceFrom: number; sourceTo: number; identity: boolean }[];
}

const B = '(?<![\\p{L}\\p{N}])';   // not inside a word or number (start)
const E = '(?![\\p{L}\\p{N}])';    // (end)

// Each date form, rewritten whole as Intl's long form. Only real dates are
// rewritten (isValidDate), so "13/45/2024" stays as written.
function dateRules(text: string, data: LocaleData): Rewrite[] {
  const out: Rewrite[] = [];
  const whole = (m: RegExpMatchArray, spoken: string): Rewrite =>
    ({ start: m.index!, end: m.index! + m[0].length, pieces: [{ text: spoken, sourceFrom: m.index!, sourceTo: m.index! + m[0].length, identity: false }] });

  // ISO 8601: 2024-03-15
  for (const m of text.matchAll(new RegExp(`${B}(\\d{4})-(\\d{2})-(\\d{2})${E}`, 'gu'))) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    if (isValidDate(y, mo, d)) out.push(whole(m, spokenDate(data, y, mo, d)));
  }
  // Numeric, in the locale's field order: 02/28/2024 (en-US), 28/02/2024 (en-GB), 28.02.2024 (de)
  if (data.numericOrder.length === 3) {
    for (const m of text.matchAll(new RegExp(`${B}(\\d{1,4})([/.])(\\d{1,2})\\2(\\d{1,4})${E}`, 'gu'))) {
      const values = [m[1], m[3], m[4]];
      const field = (name: 'day' | 'month' | 'year') => values[data.numericOrder.indexOf(name)];
      const yearText = field('year');
      if (yearText.length !== 4) continue;
      const [y, mo, d] = [+yearText, +field('month'), +field('day')];
      if (isValidDate(y, mo, d)) out.push(whole(m, spokenDate(data, y, mo, d)));
    }
  }
  if (!data.monthPattern) return out;
  const month = `(${data.monthPattern})\\.?`;
  const ordinalSuffix = '(?:st|nd|rd|th)?';
  // Month first: "Jan 5, 2023", "January 5th 2023", "Jan 5"
  for (const m of text.matchAll(new RegExp(`${B}${month}\\s+(\\d{1,2})${ordinalSuffix}${E}(?:,?\\s+(\\d{4})${E})?`, 'giu'))) {
    const mo = data.months.get(m[1].toLocaleLowerCase(data.lang))!;
    const d = +m[2];
    const y = m[3] ? +m[3] : null;
    if (isValidDate(y ?? 2024, mo, d)) out.push(whole(m, spokenDate(data, y, mo, d)));
  }
  // Day first: "5 January 2023", "5 Jan", "28th February 2024". The
  // optional "de" covers Spanish "5 de enero de 2023".
  for (const m of text.matchAll(new RegExp(`${B}(\\d{1,2})${ordinalSuffix}\\s+(?:de\\s+)?${month}${E}(?:,?\\s+(?:de\\s+)?(\\d{4})${E})?`, 'giu'))) {
    const mo = data.months.get(m[2].toLocaleLowerCase(data.lang))!;
    const d = +m[1];
    const y = m[3] ? +m[3] : null;
    if (isValidDate(y ?? 2024, mo, d)) out.push(whole(m, spokenDate(data, y, mo, d)));
  }
  // Month and year: "January 2023", "Jan 2023"
  for (const m of text.matchAll(new RegExp(`${B}${month}\\s+(\\d{4})${E}`, 'giu'))) {
    const mo = data.months.get(m[1].toLocaleLowerCase(data.lang))!;
    out.push(whole(m, spokenDate(data, +m[2], mo, null)));
  }
  return out;
}

function rangeRule(text: string, data: LocaleData): Rewrite[] {
  const word = RANGE_WORD[data.primary];
  if (!word) return [];
  const out: Rewrite[] = [];
  const n = data.numberPattern;
  // Dash ranges, spaces allowed: "2005–2018", "5 — 10"
  // Hyphen ranges, no spaces, not part of a longer chain: "5-10", not "555-123-4567"
  const pattern = new RegExp(
    `${B}(${n})(\\s*[\\u2013\\u2014]\\s*)(${n})${E}|${B}(?<![-\\u2013])(\\d+(?:${escape(data.decimal)}\\d+)?)(-)(\\d+(?:${escape(data.decimal)}\\d+)?)${E}(?![-\\u2013]\\d)`,
    'gu');
  for (const m of text.matchAll(pattern)) {
    // Groups 1-3 come from the dash form, 4-6 from the hyphen form
    const [a, joint, b] = m[1] !== undefined ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
    const start = m.index!;
    const jointStart = start + a.length;
    const bStart = jointStart + joint.length;
    // Three pieces, so the two numbers keep an exact map back to the source
    // and only the joint maps as a whole
    out.push({
      start, end: bStart + b.length,
      pieces: [
        { text: minusToAscii(a, data), sourceFrom: start, sourceTo: jointStart, identity: true },
        { text: ` ${word} `, sourceFrom: jointStart, sourceTo: bStart, identity: false },
        { text: minusToAscii(b, data), sourceFrom: bStart, sourceTo: bStart + b.length, identity: true },
      ],
    });
  }
  return out;
}

/**
 * Magnitude suffixes after a money amount, by the power of ten they stand
 * for. Lowercase "b" and "t" are left out as too ambiguous; "bn" and "tn"
 * are in.
 */
const MAGNITUDES: Record<string, number> = {
  k: 3, K: 3, m: 6, M: 6, mn: 6, B: 9, bn: 9, T: 12, tn: 12,
};

/**
 * A money amount with a magnitude suffix: "$5m" as "$5 million", "€ 3.5bn"
 * as "€ 3.5 billion" (in English; "5 millones" in Spanish), from Intl's long
 * compact notation, so it's localized. The currency symbol (\p{Sc}) and any
 * space after it are kept as written, for the voice to read. The suffix
 * follows the number directly ("$5 T-shirts" isn't five trillion), and
 * mustn't run on into a letter or digit ("$5mph"). Without a currency
 * symbol, "5m" is left to the unit rule (meters): a chart's data can't tell
 * the two apart. Decimals are kept as written ("$2.50k" as "$2.50
 * thousand").
 */
function moneyRule(text: string, data: LocaleData): Rewrite[] {
  const suffixes = Object.keys(MAGNITUDES).sort((a, b) => b.length - a.length).join('|');
  const out: Rewrite[] = [];
  for (const m of text.matchAll(new RegExp(`(\\p{Sc}[\\s\\u00a0\\u202f]?)(${data.numberPattern})(${suffixes})${E}`, 'gu'))) {
    const value = parseNumber(m[2], data);
    if (!Number.isFinite(value)) continue;
    const decimals = m[2].includes(data.decimal) ? m[2].split(data.decimal).pop()!.length : 0;
    const amount = new Intl.NumberFormat(data.lang, {
      notation: 'compact', compactDisplay: 'long',
      minimumFractionDigits: decimals, maximumFractionDigits: decimals,
    }).format(value * 10 ** MAGNITUDES[m[3]]);
    const start = m.index!;
    out.push({ start, end: start + m[0].length,
      pieces: [{ text: `${m[1]}${minusToAscii(amount, data)}`, sourceFrom: start, sourceTo: start + m[0].length, identity: false }] });
  }
  return out;
}

function unitRule(text: string, data: LocaleData): Rewrite[] {
  const symbols = Object.keys(UNIT_SYMBOLS).sort((a, b) => b.length - a.length).map(escape).join('|');
  const out: Rewrite[] = [];
  // The symbol mustn't run on into a letter, digit, square, cube or "/":
  // "m²" and "m/x" aren't meters. A number after a currency symbol (\p{Sc},
  // with or without a space) is money, so its suffix is a magnitude, not a
  // unit: "$5m" is five million dollars, not five meters (moneyRule() reads
  // it, ahead of this rule). The lookbehind spans digits, separators and
  // spaces back to the symbol, so a retry partway into the amount (at the
  // "5" of "€ 3.5m") is refused too.
  for (const m of text.matchAll(new RegExp(`${B}(?<!\\p{Sc}[\\s\\p{N}.,\\u00a0\\u202f]*)(${data.numberPattern})\\s?(${symbols})(?![\\p{L}\\p{N}²³/])`, 'gu'))) {
    const value = parseNumber(m[1], data);
    if (!Number.isFinite(value)) continue;
    const spoken = spokenUnit(data, value, UNIT_SYMBOLS[m[2]], m[1]);
    if (spoken) {
      out.push({ start: m.index!, end: m.index! + m[0].length,
        pieces: [{ text: spoken, sourceFrom: m.index!, sourceTo: m.index! + m[0].length, identity: false }] });
    }
  }
  return out;
}

/** U+2212 (or the locale's minus sign) before a digit -> "-"; the same length when one UTF-16 unit */
function minusToAscii(text: string, data: LocaleData): string {
  let s = text.replace(/−(?=\d)/g, '-');
  if (data.minus !== '-' && data.minus !== '−') s = s.split(data.minus).join('-');
  return s;
}

function minusRule(text: string, data: LocaleData): Rewrite[] {
  const signs = ['−', ...(data.minus !== '-' && data.minus !== '−' ? [data.minus] : [])].map(escape).join('|');
  const out: Rewrite[] = [];
  for (const m of text.matchAll(new RegExp(`(?:${signs})(?=\\d)`, 'gu'))) {
    out.push({ start: m.index!, end: m.index! + m[0].length,
      pieces: [{ text: '-', sourceFrom: m.index!, sourceTo: m.index! + m[0].length, identity: false }] });
  }
  return out;
}

// ---------------------------------------------------------------------------

/**
 * Normalize `text` for a speech engine reading language `lang` (a BCP 47
 * tag, e.g. 'en-US'). Returns the spoken text and its map to `text`.
 */
export function normalizeForSpeech(text: string, lang: string): NormalizedText {
  const data = localeData(lang);
  // Priority order: earlier rule groups win overlaps
  const groups = [dateRules(text, data), rangeRule(text, data), moneyRule(text, data),
    unitRule(text, data), minusRule(text, data)];
  // Keep each rewrite that overlaps none already kept
  const taken: Rewrite[] = [];
  for (const group of groups) {
    for (const r of group.sort((a, b) => a.start - b.start)) {
      if (!taken.some(t => r.start < t.end && t.start < r.end)) taken.push(r);
    }
  }
  taken.sort((a, b) => a.start - b.start);

  // Build the spoken text left to right: unchanged text is copied as an
  // identity segment, and each rewrite adds its pieces
  let spoken = '';
  const segments: NormalizedSegment[] = [];
  const copy = (from: number, to: number) => {
    if (to <= from) return;
    segments.push({ from: spoken.length, to: spoken.length + (to - from), sourceFrom: from, sourceTo: to, identity: true });
    spoken += text.slice(from, to);
  };
  let pos = 0;
  for (const r of taken) {
    copy(pos, r.start);
    for (const piece of r.pieces) {
      // An identity piece whose text changed length (a minus sign in a range) isn't one to one
      const identity = piece.identity && piece.text.length === piece.sourceTo - piece.sourceFrom;
      // SPEECH NORMALIZER (spaces): Intl puts no-break spaces in some output
      // (French "22 degrés Celsius"); generated text gets ordinary spaces,
      // which every tokenizer splits on. Copied source text is left as is.
      const text = piece.identity ? piece.text : piece.text.replace(/[   ]/g, ' ');
      segments.push({ from: spoken.length, to: spoken.length + text.length,
        sourceFrom: piece.sourceFrom, sourceTo: piece.sourceTo, identity });
      spoken += text;
    }
    pos = r.end;
  }
  copy(pos, text.length);
  return new NormalizedText(text, spoken, segments);
}
