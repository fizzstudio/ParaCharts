// THE PATTERNS A THRESHOLD'S LINE CAN HAVE (marker.linePattern): solid,
// dashed, dotted, dash-dot, or Morse code, which spells its name.
//
// Lengths go by the line's width, so that a pattern keeps its look on a
// thicker line.

import { morseLengths, WORD_GAP } from '../common/morse';
import type { MarkerConfig } from '../config/config_types';
import type { LineStroke } from './shape/path';
import { dotsFor } from './sketch/uncertain_line';

export type LinePattern = MarkerConfig['linePattern'];

// In line widths
const DASHED = [4, 4];
const DASH_DOT = [4, 2, 1, 2];
// The least a Morse code dot can be: as long as the line is thick
const LEAST_UNIT = 1;

const sum = (lengths: readonly number[]) => lengths.reduce((total, each) => total + each, 0);

/**
 * Dashes that spell this text in Morse code, over and over, from one end of
 * the line to the other. The dots are made longer so that it's never cut off
 * partway. Text that doesn't fit even once is only its first letter.
 */
function morseDashes(text: string, length: number, width: number): number[] | undefined {
  const characters = [...text.normalize('NFC')];
  // The first that has a code: a name can start with a quotation mark that doesn't
  const first = characters.find(character => morseLengths(character).length) ?? '';
  for (const spelled of [text, first]) {
    const lengths = morseLengths(spelled);
    if (!lengths.length) return undefined;
    // The last time through has no gap after it
    const period = sum(lengths) + WORD_GAP;
    const times = Math.floor((length / (width * LEAST_UNIT) + WORD_GAP) / period);
    if (times < 1) continue;
    const unit = length / (times * period - WORD_GAP);
    return [...lengths, WORD_GAP].map(each => each * unit);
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
    case 'dashDot': return { dashes: DASH_DOT.map(each => each * width) };
    case 'morse': {
      const dashes = morseDashes(text, length, width);
      if (dashes) return { dashes };
    }
  }
  return { dashes: DASHED.map(each => each * width) };
}
