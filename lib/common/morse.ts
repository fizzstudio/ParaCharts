// MORSE CODE, as the lengths of marks and gaps, for a line's dashes
// (view/line_pattern.ts).
//
// Lengths are in units: a dot is 1, a dash is 3, and the gaps are 1 between
// the marks of a letter, 3 between letters, and 7 between words.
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
const LETTER_GAP = 3;
/** The gap between words, and between one time through the text and the next */
export const WORD_GAP = 7;

/**
 * Text in Morse code, as the lengths of its marks and gaps in turn, starting
 * and ending with a mark. Letters lose their accents, and characters that have
 * no code are left out. Empty if none of them has one.
 */
export function morseLengths(text: string): number[] {
  const lengths: number[] = [];
  const words = text.normalize('NFD').toLowerCase().split(/\s+/)
    .map(word => [...word].map(character => CODES[character]).filter(code => code !== undefined))
    .filter(codes => codes.length);
  words.forEach((codes, i) => {
    if (i) lengths.push(WORD_GAP);
    codes.forEach((code, j) => {
      if (j) lengths.push(LETTER_GAP);
      [...code].forEach((mark, k) => {
        if (k) lengths.push(1);
        lengths.push(mark === '.' ? 1 : DASH);
      });
    });
  });
  return lengths;
}
