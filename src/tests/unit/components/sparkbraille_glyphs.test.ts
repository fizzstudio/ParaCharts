// SPARKBRAILLE GLYPHS: data to braille, in each cell layout, with and
// without fill; labels; and which keys the strip blocks (glyphs.ts).
//
// Why: none of this had tests. The expected glyphs for 3 1 4 1 5 9 2 6 5 were
// worked out separately, from the code as it was before these functions were
// split out of the component, so they check that the split changed nothing.
import { describe, it, expect } from 'vitest';
import {
  binData, binsToGlyphs, cellPoints, convertCells, dataCellCount, dataStart, heightCount, isBlockedKey, labelToBraille, parseData, proportionalCellPoints,
  proportionalGlyphs,
  isFilled, stripText, wholeNumber, CELL_COUNT, LABEL_GAP, type CellLayout
} from '../../../../lib/components/sparkbraille/glyphs';
import { shareCells } from '../../../../lib/components/sparkbraille/propBinner';
import controlPanelConfig from '../../../../lib/config/controlPanel/index.json';

const SAMPLE = '3 1 4 1 5 9 2 6 5';

/** What the strip shows for `data` */
function strip(data: string, layout: CellLayout = 'full', hasFill = false, isSixDot = false): string {
  const heights = heightCount(isSixDot);
  return binsToGlyphs(binData(parseData(data), heights), layout, hasFill, heights);
}

describe('binning', () => {
  it('puts each value in one of 4 equal bins between the minimum and maximum', () => {
    expect(binData(parseData(SAMPLE))).toEqual([1, 0, 1, 0, 2, 3, 0, 2, 2]);
  });

  it('puts every value of a flat series in the lowest bin', () => {
    expect(binData([7, 7, 7])).toEqual([0, 0, 0]);
  });

  it('skips missing values when finding the range', () => {
    expect(binData(parseData('0  4'))).toEqual([0, NaN, 3]);
  });

  it('handles a series too long to spread as arguments', () => {
    const long = Array.from({ length: 500_000 }, (_, i) => i);
    const bins = binData(long);
    expect(bins[0]).toBe(0);
    expect(bins[bins.length - 1]).toBe(3);
  });
});

describe('glyphs', () => {
  it.each([
    ['full', false, '⠤⣀⠤⣀⠒⠉⣀⠒⠒'],
    ['full', true, '⣤⣀⣤⣀⣶⣿⣀⣶⣶'],
    ['pair', false, '⢄⢄⠊⡐⠂'],
    ['pair', true, '⣄⣄⣾⣰⡆'],
    ['left', false, '⠄⡀⠄⡀⠂⠁⡀⠂⠂'],
    ['left', true, '⡄⡀⡄⡀⡆⡇⡀⡆⡆'],
  ] as [CellLayout, boolean, string][])('layout %s, fill %s', (layout, hasFill, expected) => {
    expect(strip(SAMPLE, layout, hasFill)).toBe(expected);
  });

  it.each([
    ['full', false, '⠤⠒⠉'],
    ['full', true, '⠤⠶⠿'],
    ['pair', false, '⠔⠁'],
    ['pair', true, '⠴⠇'],
    ['left', false, '⠄⠂⠁'],
    ['left', true, '⠄⠆⠇'],
  ] as [CellLayout, boolean, string][])('six-dot: layout %s, fill %s', (layout, hasFill, expected) => {
    expect(strip('1 2 3', layout, hasFill, true)).toBe(expected);
  });

  it('never raises dots 7 or 8 in six-dot, and keeps flat series and gaps', () => {
    for (const layout of ['full', 'pair', 'left'] as CellLayout[]) {
      for (const hasFill of [true, false]) {
        const cells = [...strip(SAMPLE, layout, hasFill, true)];
        expect(cells.every(cell => (cell.charCodeAt(0) & 0xC0) === 0)).toBe(true);
      }
    }
    expect(strip('7 7', 'full', false, true)).toBe('⠤⠤');
    expect(strip('0  4', 'full', false, true)).toBe('⠤⠀⠉');
  });

  it('draws a flat series as a level line, not nothing (full) or dot 1 (pair)', () => {
    expect(strip('7 7 7 7')).toBe('⣀⣀⣀⣀');
    expect(strip('7 7 7 7', 'pair')).toBe('⣀⣀');
  });

  it('leaves a missing value blank and keeps the rest in place', () => {
    expect(strip('0  4')).toBe('⣀⠀⠉');
    expect(strip('0  4', 'left')).toBe('⡀⠀⠁');
    // 0 and the gap share a cell, then 4 alone
    expect(strip('0  4', 'pair')).toBe('⡀⠁');
  });

  it('shows nothing for no data', () => {
    expect(strip('')).toBe('');
    expect(strip('', 'left')).toBe('');
    expect(strip('', 'pair')).toBe('');
  });

  it('fills by the setting, and in auto by the chart type', () => {
    expect([isFilled('auto', true), isFilled('auto', false)]).toEqual([true, false]);
    expect([isFilled('always', true), isFilled('always', false)]).toEqual([true, true]);
    expect([isFilled('never', true), isFilled('never', false)]).toEqual([false, false]);
  });

  it('rejects dots a braille cell does not have', () => {
    expect(() => convertCells([[9]])).toThrow('Dot out of range');
  });
});

describe('labels', () => {
  it('translates digits and punctuation correctly', () => {
    // The old hand-made map read digits as the letters a to j, and gave both
    // parentheses the same glyph
    expect(labelToBraille('Q1 2024')).toBe('⠟⠂⠀⠆⠴⠆⠲');
    expect(labelToBraille('()')).toBe('⠷⠾');
  });

  it('puts an empty braille cell between the strip and its label', () => {
    expect(stripText('⣀⠉', 'Ab')).toBe('⣀⠉⠀⠁⠃');
    expect(stripText('⣀⠉', 'Ab', 'before')).toBe('⠁⠃⠀⣀⠉');
    expect(stripText('⣀⠉').trim()).toBe('⣀⠉');
  });

  it('puts as many empty cells between them as the reader chose', () => {
    expect(stripText('⣀⠉', 'Ab', 'after', 0)).toBe('⣀⠉⠁⠃');
    expect(stripText('⣀⠉', 'Ab', 'before', 4)).toBe('⠁⠃⠀⠀⠀⠀⣀⠉');
  });

  it('counts the label and its gap toward the cells, leaving at least half for the data', () => {
    expect(dataCellCount(20)).toBe(20);
    expect(dataCellCount(20, 'Share', 'none')).toBe(20);
    expect(dataCellCount(20, 'Share')).toBe(14);
    expect(dataCellCount(20, 'Share', 'before', 3)).toBe(12);
    expect(dataCellCount(20, 'Percentage of market share')).toBe(10);
    expect(dataCellCount(15, 'Percentage of market share')).toBe(8);
  });

  it('leaves the label out when it is off', () => {
    expect(stripText('⣀⠉', 'Ab', 'none').trim()).toBe('⣀⠉');
  });

  it('gives a proportional chart a letter per label, repeated for its share of 20 cells', () => {
    const data = JSON.stringify([{ label: 'Acme', value: 1 }, { label: 'Blobbo', value: 3 }]);
    expect(proportionalGlyphs(data)).toBe('⠃'.repeat(15) + '⠁'.repeat(5));
  });

  it('fills the number of cells given', () => {
    const data = JSON.stringify([{ label: 'Acme', value: 1 }, { label: 'Blobbo', value: 3 }]);
    expect(proportionalGlyphs(data, 16)).toBe('⠃'.repeat(12) + '⠁'.repeat(4));
    expect(proportionalGlyphs(data, 40)).toBe('⠃'.repeat(30) + '⠁'.repeat(10));
  });

  it('gives equal parts equal shares, the most that fit', () => {
    // Before: 14 equal parts of 20 cells got 7 for the first and 1 for each of
    // the others. The test only checked the total, so it passed.
    for (const cellCount of [14, 20, 40, 160]) {
      for (let count = 1; count <= cellCount; count++) {
        const share = Math.floor(cellCount / count);
        expect(shareCells(Array(count).fill(1), cellCount)).toEqual(Array(count).fill(share));
      }
    }
  });

  it.each([
    ['fills the cells when the shares come out even', [50, 25, 25], 20, [10, 5, 5]],
    ['leaves cells empty when that is much more accurate', [60, 40], 14, [6, 4]],
    ['leaves cells empty when that is much more accurate, with three parts', [50, 25, 25], 14, [6, 3, 3]],
    // 3, 2, 2, 1, 1, 1 is only 0.3 points more accurate, and merges more parts
    ['is as long as it can be when shorter is only a little more accurate',
      [28, 22, 17, 13, 11, 9], 14, [4, 3, 2, 2, 2, 1]],
    ['uses at least half of the cells, though 3 would be exact', [2, 1], 14, [8, 4]],
    ['gives a tiny part a cell', [98, 1, 1], 20, [18, 1, 1]],
    ['gives a part with nothing in it a cell', [1, 0], 14, [13, 1]],
    ['gives one cell each when there is nothing to share', [0, 0], 14, [1, 1]],
  ])('%s', (_, values, cellCount, shares) => {
    expect(shareCells(values, cellCount)).toEqual(shares);
  });

  it('never uses more cells than there are, or fewer than half, or shows a smaller part as larger', () => {
    // Numbers that look random, but are the same each time
    let seed = 1;
    const next = () => (seed = seed * 48271 % 2147483647) % 60 + 1;
    for (let i = 0; i < 300; i++) {
      const values = Array.from({ length: 2 + i % 9 }, next).sort((a, b) => b - a);
      const shares = shareCells(values, 20);
      const total = shares.reduce((sum, share) => sum + share, 0);
      expect(total).toBeLessThanOrEqual(20);
      expect(total).toBeGreaterThanOrEqual(10);
      expect(shares).toEqual([...shares].sort((a, b) => b - a));
    }
  });

  it.each([NaN, Infinity])('gives one cell each for a cell count of %s, instead of never ending', cellCount => {
    // If it did loop, this would stop it, or the whole test run would hang
    let passes = 0;
    const values = [60, 40];
    values.map = function (...args: any[]) {
      if (++passes > 1000) throw new Error('endless loop');
      return (Array.prototype.map as any).apply(this, args);
    };
    expect(shareCells(values, cellCount)).toEqual([1, 1]);
  });

  it('puts equal parts in the order given', () => {
    const parts = [...'ABCD'].map(label => ({ label, value: 1 }));
    expect(proportionalGlyphs(JSON.stringify(parts), 14)).toBe(labelToBraille('AAABBBCCCDDD'));
  });

  it('gives every part a cell when there are more parts than cells, instead of throwing', () => {
    const parts = [...'ABCDEFGHIJKLMNOPQRST'].map((label, i) => ({ label, value: 100 - i }));
    expect(proportionalGlyphs(JSON.stringify(parts), 16)).toHaveLength(20);
  });

  /** The strip for a proportional chart: a big part (15 cells), a small one (5) */
  const twoParts = (big: string, small: string) =>
    proportionalGlyphs(JSON.stringify([{ label: big, value: 3 }, { label: small, value: 1 }]));
  const cells = (big: string, small: string) => labelToBraille(big.repeat(15) + small.repeat(5));

  it("uses a label's next unused letter, or its second word's initial, when its first is taken", () => {
    expect(twoParts('Acme', 'Apex')).toBe(cells('A', 'P'));
    expect(twoParts('Acme', 'Ace Tools')).toBe(cells('A', 'T'));
  });

  it('uses "?" when a label has no unused letter, instead of throwing', () => {
    expect(twoParts('A', 'A')).toBe(cells('A', '?'));
    expect(twoParts('A', '')).toBe(cells('A', '?'));
  });

  it('gives two points with the same label different letters', () => {
    expect(twoParts('Acme', 'Acme')).toBe(cells('A', 'C'));
  });

  it('skips a letter that would take more than one cell, so each cell matches its point', () => {
    // The capital of "ß" is "SS", and an emoji is two characters long
    const parts = ['B', 'ß', '🍎 Apple'].map(label => ({ label, value: 1 }));
    const data = JSON.stringify(parts);
    expect(proportionalGlyphs(data, 15)).toBe(labelToBraille('BBBBB?????AAAAA'));
    expect(proportionalCellPoints(data, 15))
      .toEqual([...Array(5).fill([0]), ...Array(5).fill([1]), ...Array(5).fill([2])]);
  });

  it("shows nothing for a proportional chart's '0', instead of throwing", () => {
    expect(proportionalGlyphs('0')).toBe('');
    expect(proportionalGlyphs('')).toBe('');
  });
});

describe('wholeNumber', () => {
  it('is the nearest whole number within the limits', () => {
    expect([-1, 0, 1.4, 1.5, 6].map(gap => wholeNumber(gap, LABEL_GAP))).toEqual([0, 0, 1, 2, 5]);
    expect([13, 14, 20.5, 161, 1e9].map(count => wholeNumber(count, CELL_COUNT))).toEqual([14, 14, 21, 160, 160]);
  });

  it.each([NaN, Infinity, 'abc', null, undefined])('is the default for %s', value => {
    expect(wholeNumber(value as any, LABEL_GAP)).toBe(1);
    expect(wholeNumber(value as any, CELL_COUNT)).toBe(20);
  });

  it("has the same limits and defaults as the dialog's fields", () => {
    for (const [name, limits] of [['sparkBrailleLabelGap', LABEL_GAP], ['sparkBrailleCellCount', CELL_COUNT]] as const) {
      const { controlOptions, default: defaultValue } = (controlPanelConfig as any).settings[name];
      expect({ min: controlOptions.min, max: controlOptions.max, default: defaultValue }).toEqual(limits);
    }
  });
});

describe('which points a cell shows', () => {
  const pointsIn = (data: string, layout: CellLayout) => cellPoints(binData(parseData(data)), layout);

  it('is one per cell, or two in pairs, without missing values', () => {
    expect(pointsIn('1 2 3', 'full')).toEqual([[0], [1], [2]]);
    expect(pointsIn('1 2 3', 'left')).toEqual([[0], [1], [2]]);
    expect(pointsIn('1 2 3', 'pair')).toEqual([[0, 1], [2]]);
    expect(pointsIn('1  3', 'full')).toEqual([[0], [], [2]]);
    expect(pointsIn('1  3', 'pair')).toEqual([[0], [2]]);
  });

  it("is the slice's own place in the data, though the strip puts the largest first", () => {
    const data = JSON.stringify([{ label: 'Acme', value: 1 }, { label: 'Blobbo', value: 3 }]);
    expect(proportionalCellPoints(data, 16))
      .toEqual([...Array(12).fill([1]), ...Array(4).fill([0])]);
  });

  it('starts after the label and its gap when the label is first', () => {
    expect(dataStart('Ab', 'before', 3)).toBe(5);
    expect(dataStart('Ab', 'after', 3)).toBe(0);
    expect(dataStart('', 'before', 3)).toBe(0);
  });
});

describe('isBlockedKey', () => {
  const press = (key: string, modifiers = {}) =>
    isBlockedKey({ key, ctrlKey: false, metaKey: false, ...modifiers });

  it.each(['Tab', 'ArrowLeft', 'ArrowUp', 'F5'])('lets %s through', key => {
    expect(press(key)).toBe(false);
  });

  it('lets Ctrl and Cmd combinations through', () => {
    expect(press('c', { ctrlKey: true })).toBe(false);
    expect(press('c', { metaKey: true })).toBe(false);
  });

  it.each(['a', 'F', ' ', 'Enter', 'Backspace', 'PageDown'])('blocks "%s"', key => {
    expect(press(key)).toBe(true);
  });
});
