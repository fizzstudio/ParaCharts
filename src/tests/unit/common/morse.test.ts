// MORSE CODE as marks and gaps (lib/common/morse.ts).
import { describe, expect, it } from 'vitest';
import { morseLengths } from '../../../../lib/common/morse';

describe('morseLengths', () => {
  it('writes a letter as dots of 1 and dashes of 3, with gaps of 1', () => {
    expect(morseLengths('a')).toEqual([1, 1, 3]);
    expect(morseLengths('S')).toEqual([1, 1, 1, 1, 1]);
  });

  it('puts 3 between letters and 7 between words', () => {
    expect(morseLengths('et')).toEqual([1, 3, 3]);
    expect(morseLengths('e  t')).toEqual([1, 7, 3]);
    // The same marks as "p", but not the same gaps
    expect(morseLengths('an')).not.toEqual(morseLengths('p'));
  });

  it('can have other gaps between letters and words', () => {
    expect(morseLengths('et e', { letter: 2, word: 4 })).toEqual([1, 2, 3, 4, 1]);
  });

  it('writes numbers, with their points and signs', () => {
    expect(morseLengths('5')).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(morseLengths('1.5')).toEqual([...morseLengths('1'), 3, ...morseLengths('.'), 3, ...morseLengths('5')]);
    expect(morseLengths('-5')).toEqual([...morseLengths('-'), 3, ...morseLengths('5')]);
  });

  it('leaves out accents, and characters that have no code', () => {
    expect(morseLengths('é')).toEqual(morseLengths('e'));
    expect(morseLengths('a → b')).toEqual(morseLengths('a b'));
    expect(morseLengths('目標')).toEqual([]);
    expect(morseLengths('')).toEqual([]);
  });

  it('starts and ends with a mark', () => {
    for (const text of ['Sales target', ' x ', 'Station']) expect(morseLengths(text).length % 2).toBe(1);
  });
});
