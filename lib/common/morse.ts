// MORSE CODE, as the lengths of marks and gaps, for a line's dashes
// (view/line_pattern.ts), and for sound (audio/threshold_names.ts).
//
// Lengths are in units: a dot is 1, a dash is 3, and the gap between the marks
// of a letter is 1. Those between letters and words are 3 and 7 in proper Morse
// code, but can be others.
//
// The codes are from Fizz Studio's re-morse repo, which draws them with dashes
// too.

const CODES: Readonly<Record<string, string>> = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---',
  k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-',
  u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  ',': '--..--', '.': '.-.-.-', ':': '---...', ';': '-.-.-.', '!': '-.-.--', '?': '..--..', '\'': '.----.', '-': '-....-',
  _: '..--.-', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '"': '.-..-.', '=': '-...-', '+': '.-.-.', '&': '.-...',
  '@': '.--.-.', $: '...-..-',
};

const DASH = 3;

export interface MorseGaps {
  /** Between letters */
  letter: number;
  /** Between words */
  word: number;
}
const PROPER: MorseGaps = { letter: 3, word: 7 };

/**
 * Text in Morse code, as the lengths of its marks and gaps in turn, starting
 * and ending with a mark. Letters lose their accents, and characters that have
 * no code are left out. Empty if none of them has one.
 */
export function morseLengths(text: string, gaps = PROPER): number[] {
  const lengths: number[] = [];
  const words = text.normalize('NFD').toLowerCase().split(/\s+/)
    .map(word => [...word].map(character => CODES[character]).filter(code => code !== undefined))
    .filter(codes => codes.length);
  words.forEach((codes, i) => {
    if (i) lengths.push(gaps.word);
    codes.forEach((code, j) => {
      if (j) lengths.push(gaps.letter);
      [...code].forEach((mark, k) => {
        if (k) lengths.push(1);
        lengths.push(mark === '.' ? 1 : DASH);
      });
    });
  });
  return lengths;
}

/** The first character of a text that has a code, for where the whole text is too long: "M" for "“Maximum” cows" */
export function morseInitial(text: string): string {
  return [...text.normalize('NFC')].find(character => morseLengths(character).length) ?? '';
}
