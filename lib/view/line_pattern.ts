// THE PATTERNS A THRESHOLD'S LINE CAN HAVE (marker.linePattern): solid,
// dashed, dotted, dash-dot, or Morse code, which spells its name.
//
// Lengths go by the line's width, so that a pattern keeps its look on a
// thicker line. They're as they look, with round ends (rounded()).

import { morseLengths, type MorseGaps } from '../common/morse';
import type { MarkerConfig } from '../config/config_types';
import type { LineStroke } from './shape/path';
import { dotsFor } from './sketch/uncertain_line';

export type LinePattern = MarkerConfig['linePattern'];

// In line widths
const DASHED = [4, 4];
const DASH_DOT = [4, 2, 1, 2];
// Narrower than proper Morse code's, whose long gaps make a line look uneven.
// Still in order, so that letters and words can be told apart.
const GAPS: MorseGaps = { letter: 2, word: 3 };

const sum = (lengths: readonly number[]) => lengths.reduce((total, each) => total + each, 0);

/** Marks and gaps of these lengths, with round ends, from the start of the line */
function rounded(lengths: readonly number[], width: number): LineStroke {
  return {
    // The round ends add the line's width to a mark, and take it from the gap
    dashes: lengths.map((length, i) => i % 2 ? length + width : Math.max(0, length - width)),
    dashOffset: -width / 2,
    cap: 'round',
  };
}

/**
 * Marks and gaps that spell this text in Morse code, over and over, from one end of
 * the line to the other. The dots are made longer so that it's never cut off
 * partway. Text that doesn't fit even once is only its first letter.
 * A dot is at least as long as the line is thick.
 */
function morseMarks(text: string, length: number, width: number): number[] | undefined {
  const characters = [...text.normalize('NFC')];
  // The first that has a code: a name can start with a quotation mark that doesn't
  const first = characters.find(character => morseLengths(character).length) ?? '';
  for (const spelled of [text, first]) {
    const lengths = morseLengths(spelled, GAPS);
    if (!lengths.length) return undefined;
    // The last time through has no gap after it
    const period = sum(lengths) + GAPS.word;
    const times = Math.floor((length / width + GAPS.word) / period);
    if (times < 1) continue;
    const unit = length / (times * period - GAPS.word);
    return [...lengths, GAPS.word].map(each => each * unit);
  }
  return undefined;
}

/**
 * How to draw a line with this pattern.
 * @param length - The line's length, in pixels
 * @param text - What Morse code spells. If it can't, the line is dashed.
 */
export function patternStroke(pattern: LinePattern, length: number, width: number, text: string): LineStroke {
  switch (pattern) {
    case 'solid': return {};
    case 'dotted': return dotsFor(length, width);
    case 'dashDot': return rounded(DASH_DOT.map(each => each * width), width);
    case 'morse': {
      const marks = morseMarks(text, length, width);
      if (marks) return rounded(marks, width);
    }
  }
  return rounded(DASHED.map(each => each * width), width);
}
