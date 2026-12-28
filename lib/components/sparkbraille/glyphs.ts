// SparkBraille's logic, with no DOM or Lit: data to braille characters, and
// which keys the strip blocks. Pure functions, so they can be unit-tested.
import { nabccToUnicode } from '../../braille/nabcc_to_unicode';
import { type Config } from '../../config/config_types';
import { DataBinner } from './binner';
import { BinsToBraille } from './bins2braille';
import { ProportionalDataBinner } from './propBinner';

const BRAILLE_UNICODE_BLOCK = 0x2800;

type SparkBrailleConfig = Config['controlPanel'];
/** How values fit into cells (controlPanel.sparkBrailleCellLayout). */
export type CellLayout = SparkBrailleConfig['sparkBrailleCellLayout'];
/** Where the series label goes (controlPanel.sparkBrailleLabelPosition). */
export type LabelPosition = SparkBrailleConfig['sparkBrailleLabelPosition'];

/**
 * The number settings' limits and defaults, the same as their fields' in the
 * dialog (config/controlPanel/index.json).
 */
export const LABEL_GAP = { min: 0, max: 5, default: 1 };
export const CELL_COUNT = { min: 14, max: 160, default: 20 };

/**
 * The whole number the strip uses for one of the settings above: the nearest
 * one within its limits, or its default if it isn't a number at all. Settings
 * from a manifest or a script don't go through the dialog's fields, and a bad
 * one could freeze the page, or put clicks on the wrong cells.
 */
export function wholeNumber(value: number, limits: { min: number, max: number, default: number }): number {
  if (!Number.isFinite(value)) return limits.default;
  return Math.min(limits.max, Math.max(limits.min, Math.round(value)));
}

/**
 * Converts an array of dot specifications to a string of (Unicode) braille.
 * Each dot specification is an array of integers (1-8); [] represents a braille space character.
 */
export function convertCells(cells: readonly (readonly number[])[]): string {
  return cells.reduce((accumulator, cell) => {
    if (typeof(cell) === 'undefined' || cell === null)
      throw new Error("Invalid dot specification");
    let dots = BRAILLE_UNICODE_BLOCK;
    for (const dot of cell) {
      if (dot < 1 || dot > 8)
        throw new Error(`Dot out of range: ${dot}`);
      dots |= 1 << (dot - 1);
    }
    return accumulator + String.fromCharCode(dots);
  }, '');
}

/**
 * Numbers from SparkBraille's `data` attribute, which separates them with
 * single spaces. A missing value (nothing between two spaces) is NaN, so the
 * values after it keep their positions.
 */
export function parseData(text: string): number[] {
  return text === '' ? [] : text.split(' ').map(parseFloat);
}

/**
 * How many heights a value can have: one per row of dots in use. Six-dot
 * braille leaves out the bottom row, dots 7 and 8, where many braille displays
 * show their cursor (#1420).
 */
export function heightCount(isSixDot: boolean): number {
  return isSixDot ? 3 : 4;
}

/**
 * Each value's bin, from 0 (lowest) to one less than `heights`. A missing
 * value's bin is NaN.
 */
export function binData(data: number[], heights = 4): readonly number[] {
  return new DataBinner(data, heights).binnedData;
}

/**
 * Whether to fill, from the reader's setting (controlPanel.sparkBrailleFill).
 * 'auto' fills bar and column charts only.
 */
export function isFilled(
  fill: SparkBrailleConfig['sparkBrailleFill'], isBarChart: boolean
): boolean {
  return fill === 'always' || (fill === 'auto' && isBarChart);
}

/**
 * The strip's braille for binned data, one value per cell ('full', in both
 * columns, or 'left', in the left one) or two ('pair', the first in the left
 * column). `hasFill` also raises the dots below each value's own. A missing
 * value is left blank. `heights` must be the number `bins` was made with.
 */
export function binsToGlyphs(
  bins: readonly number[], layout: CellLayout, hasFill: boolean, heights = 4
): string {
  /** Cells for `values`, two values in each */
  const cells = (values: readonly number[]) =>
    new BinsToBraille(values, hasFill, heights).cells;
  if (layout === 'pair') {
    return convertCells(cells(bins));
  }
  // One value per cell: alone, which leaves the right column blank, or, for
  // 'full', the same in both columns
  return convertCells(bins.map(bin => cells(layout === 'left' ? [bin] : [bin, bin])[0]));
}

/**
 * Print text as uncontracted computer braille (NABCC), one cell per
 * character. It's what ParaChart.translateBraille(text, 1) returns, without
 * needing the chart.
 */
export function labelToBraille(text: string): string {
  return nabccToUnicode(text);
}

/**
 * The strip's whole text: its glyphs and the series label, if there is one,
 * in the order the reader chose. `gap` empty cells between them keep the label
 * from reading as more data (#269); with 0, they touch.
 */
export function stripText(
  glyphs: string, label = '', position: LabelPosition = 'after', gap = 1
): string {
  if (!label || position === 'none') return glyphs + ' ';
  const parts = [glyphs, labelToBraille(label)];
  if (position === 'before') parts.reverse();
  return parts.join('\u2800'.repeat(Math.max(0, gap)));
}

/**
 * How many of the display's `cellCount` cells are left for the data, after the
 * series label and its gap (the same arguments as stripText()). The data keeps
 * at least half, or a long label would leave no room to show proportions; the
 * strip is then longer than the display.
 */
export function dataCellCount(
  cellCount: number, label = '', position: LabelPosition = 'after', gap = 1
): number {
  if (!label || position === 'none') return cellCount;
  const labelCells = labelToBraille(label).length + Math.max(0, gap);
  return Math.max(Math.ceil(cellCount / 2), cellCount - labelCells);
}

/**
 * The strip's braille for a pie, donut, gauge, or Venn chart: a letter per
 * label, repeated for its share of `cellCount` cells, which it may not fill
 * (shareCells()). Every part gets at least one, so more parts than cells make
 * a longer strip. `labeledData` is JSON.
 */
export function proportionalGlyphs(labeledData: string, cellCount = 20): string {
  return labelToBraille(new ProportionalDataBinner(labeledData, cellCount).returnString);
}

/**
 * The points each cell of binsToGlyphs() shows, as indices into the data: one,
 * or up to two in the 'pair' layout. Missing values are left out, so a cell
 * can have none.
 */
export function cellPoints(bins: readonly number[], layout: CellLayout): number[][] {
  const perCell = layout === 'pair' ? 2 : 1;
  const cells: number[][] = [];
  bins.forEach((bin, i) => {
    if (i % perCell === 0) cells.push([]);
    if (!Number.isNaN(bin)) cells.at(-1)!.push(i);
  });
  return cells;
}

/** The point each cell of proportionalGlyphs() shows: the same arguments. */
export function proportionalCellPoints(labeledData: string, cellCount = 20): number[][] {
  return new ProportionalDataBinner(labeledData, cellCount).cellIndices.map(index => [index]);
}

/**
 * Where the data starts in stripText()'s text: after the series label and its
 * gap, when the label is first.
 */
export function dataStart(label = '', position: LabelPosition = 'after', gap = 1): number {
  return label && position === 'before' ? labelToBraille(label).length + Math.max(0, gap) : 0;
}

/**
 * Whether the strip should block a key's default action. The strip is an
 * editable textbox (so that braille displays give it a cursor), but nobody
 * types in it, and most keys pressed in it are chart shortcuts.
 *
 * Not blocked: the arrow keys; Tab, or the reader couldn't leave the strip
 * (WCAG 2.1.2); function keys; and Ctrl or Cmd combinations, such as copy.
 * The strip cancels `beforeinput` too, so none of these can change its text.
 */
export function isBlockedKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>
): boolean {
  if (event.ctrlKey || event.metaKey) return false;
  return !/^(Arrow(Up|Down|Left|Right)|Tab|F\d+)$/.test(event.key);
}
