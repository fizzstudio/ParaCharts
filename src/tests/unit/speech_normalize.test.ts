// SPEECH NORMALIZER: tests for
// lib/speech/normalize.ts. Expected strings come from Intl (Node's full ICU
// data); if an ICU update changes a long date or unit name, update them here.
import { describe, it, expect } from 'vitest';
import { normalizeForSpeech } from '../../../lib/speech/normalize';

const spoken = (text: string, lang = 'en-US') => normalizeForSpeech(text, lang).spoken;

/** The source text marked for the spoken word containing `word` */
function sourceOf(text: string, word: string, lang = 'en-US') {
  const n = normalizeForSpeech(text, lang);
  const at = n.spoken.indexOf(word);
  const { start, end } = n.toSource(at, at + word.length);
  return text.slice(start, end);
}

describe('dates', () => {
  it('reads ISO dates in the long form, with an English ordinal day', () => {
    expect(spoken('Sales peaked on 2024-03-15.')).toBe('Sales peaked on March 15th, 2024.');
    expect(spoken('2024-03-15', 'en-GB')).toBe('15th March 2024');
  });

  it('reads numeric dates in the locale\'s field order, never guessing from the values', () => {
    expect(spoken('02/28/2024')).toBe('February 28th, 2024');
    expect(spoken('28/02/2024', 'en-GB')).toBe('28th February 2024');
    // Invalid in that order: left as written
    expect(spoken('28/02/2024')).toBe('28/02/2024');
    expect(spoken('02/28/2024', 'en-GB')).toBe('02/28/2024');
  });

  it('reads month-name dates, abbreviated or not', () => {
    expect(spoken('between Jan 5, 2023 and Feb. 1')).toBe('between January 5th, 2023 and February 1st');
    expect(spoken('Sept 3rd 2021')).toBe('September 3rd, 2021');
    expect(spoken('5 January 2023', 'en-GB')).toBe('5th January 2023');
    expect(spoken('in January 2023')).toBe('in January 2023');
    expect(spoken('in Jan 2023')).toBe('in January 2023');
  });

  it('uses Intl\'s long form in other languages, without English ordinals', () => {
    expect(spoken('2024-03-15', 'fr-FR')).toBe('15 mars 2024');
    expect(spoken('2024-03-15', 'es-ES')).toBe('15 de marzo de 2024');
    expect(spoken('15/03/2024', 'fr-FR')).toBe('15 mars 2024');
  });

  it('rejects impossible dates', () => {
    expect(spoken('2023-02-30')).toBe('2023-02-30');
    expect(spoken('Feb 30, 2023')).toBe('Feb 30, 2023');
  });

  it('maps every spoken word of a date to the whole written date', () => {
    const text = 'On 02/28/2024 sales rose.';
    expect(sourceOf(text, 'February')).toBe('02/28/2024');
    expect(sourceOf(text, '2024')).toBe('02/28/2024');
    expect(sourceOf(text, 'sales')).toBe('sales');
  });
});

describe('ranges', () => {
  it('reads dash ranges with the language\'s range word', () => {
    expect(spoken('over 2005–2018.')).toBe('over 2005 to 2018.');
    expect(spoken('from 5 — 10 units')).toBe('from 5 to 10 units');
    expect(spoken('2005–2018', 'fr-FR')).toBe('2005 à 2018');
    expect(spoken('2005–2018', 'es-ES')).toBe('2005 a 2018');
  });

  it('reads a hyphen between two plain numbers as a range, but not a longer chain', () => {
    expect(spoken('5-10 items')).toBe('5 to 10 items');
    expect(spoken('call 555-123-4567')).toBe('call 555-123-4567');
    expect(spoken('Q2-Q3')).toBe('Q2-Q3');
  });

  it('leaves ranges alone in a language without a range word', () => {
    expect(spoken('2005–2018', 'ja-JP')).toBe('2005–2018');
  });

  it('maps the range ends to themselves and the range word to the dash', () => {
    const text = 'over 2005–2018.';
    expect(sourceOf(text, '2005')).toBe('2005');
    expect(sourceOf(text, 'to')).toBe('–');
    expect(sourceOf(text, '2018')).toBe('2018');
  });

  it('handles minus signs inside a range', () => {
    expect(spoken('from −2.3–−4.7')).toBe('from -2.3 to -4.7');
  });
});

describe('units', () => {
  it('reads unit symbols after a number with Intl\'s long unit names', () => {
    expect(spoken('It travels at 120 km/h')).toBe('It travels at 120 kilometers per hour');
    expect(spoken('weighs 1,450 kg, at 22 °C')).toBe('weighs 1,450 kilograms, at 22 degrees Celsius');
    expect(spoken('22 °C', 'fr-FR')).toBe('22 degrés Celsius');
  });

  it('keeps decimals as written', () => {
    expect(spoken('2.50 kg')).toBe('2.50 kilograms');
  });

  it('leaves units Intl can\'t name, and words that only look like units', () => {
    expect(spoken('a room of 45 m²')).toBe('a room of 45 m²');
    expect(spoken('5 in the box')).toBe('5 in the box');
  });

  it('doesn\'t read a money amount\'s magnitude as a unit', () => {
    // "m" for million after a currency symbol isn't meters
    expect(spoken('raised $5m in 2024')).toBe('raised $5 million in 2024');
    expect(spoken('€ 3.5m budget')).toBe('€ 3.5 million budget');
    // Without a currency symbol it's still a unit
    expect(spoken('a 5m drop')).toBe('a 5 meters drop');
  });

  it('maps the spoken unit to the whole measurement', () => {
    expect(sourceOf('at 120 km/h today', 'kilometers')).toBe('120 km/h');
  });
});

describe('money magnitudes', () => {
  it('reads each suffix as its word, keeping the currency symbol for the voice', () => {
    expect(spoken('$200k')).toBe('$200 thousand');
    expect(spoken('$5K')).toBe('$5 thousand');
    expect(spoken('$1.2M for the year')).toBe('$1.2 million for the year');
    expect(spoken('£40mn')).toBe('£40 million');
    expect(spoken('€3.5bn')).toBe('€3.5 billion');
    expect(spoken('$2B')).toBe('$2 billion');
    expect(spoken('$1T')).toBe('$1 trillion');
    expect(spoken('¥3tn')).toBe('¥3 trillion');
  });

  it('keeps decimals as written', () => {
    expect(spoken('$2.50k')).toBe('$2.50 thousand');
  });

  it('reads the amount in the voice\'s language', () => {
    expect(spoken('$5m', 'es')).toBe('$5 millones');
    expect(spoken('€3,5bn', 'fr')).toBe('€3,5 milliards');
  });

  it('leaves amounts without a currency symbol, and ambiguous suffixes, as they are', () => {
    expect(spoken('5k people')).toBe('5k people');
    // Lowercase b and t: too ambiguous
    expect(spoken('$5b')).toBe('$5b');
    expect(spoken('$5t')).toBe('$5t');
    // The suffix must follow the number directly
    expect(spoken('$5 T-shirts')).toBe('$5 T-shirts');
    // Nor run on into a word
    expect(spoken('$5mph')).toBe('$5mph');
  });

  it('maps the spoken amount to the whole source amount', () => {
    expect(sourceOf('raised $5m in 2024', 'million')).toBe('$5m');
  });
});

describe('minus sign', () => {
  it('turns U+2212 before a digit into "-", keeping offsets', () => {
    const n = normalizeForSpeech('falls to −4.6 degrees', 'en-US');
    expect(n.spoken).toBe('falls to -4.6 degrees');
    expect(n.spoken.length).toBe(n.source.length);
    const at = n.spoken.indexOf('-4.6');
    expect(n.toSource(at, at + 4)).toEqual({ start: at, end: at + 4 });
  });

  it('leaves a minus sign that isn\'t before a digit', () => {
    expect(spoken('a − b')).toBe('a − b');
  });
});

describe('everything else', () => {
  it('leaves text it doesn\'t recognize unchanged, with an identity map', () => {
    const text = 'Revenue increased from $12,500 to $18,200, a change of 45.6%.';
    const n = normalizeForSpeech(text, 'en-US');
    expect(n.spoken).toBe(text);
    expect(n.toSource(8, 17)).toEqual({ start: 8, end: 17 });
  });

  it('normalizes a mixed dates-and-ranges sample', () => {
    expect(spoken('Sales peaked on 2024-03-15, between Jan 5, 2023 and 02/28/2024, over 2005–2018.'))
      .toBe('Sales peaked on March 15th, 2024, between January 5th, 2023 and February 28th, 2024, over 2005 to 2018.');
  });
});
