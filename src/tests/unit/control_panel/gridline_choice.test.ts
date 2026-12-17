// GRIDLINE WIDTHS: gridline width settings as Axes and Grid Options shows
// them, two widths at rest and on hover, and back
// (lib/control_panel/gridline_choice.ts).
import { describe, it, expect } from 'vitest';
import {
  gridlineWidths, gridlineSetting, gridlineSummary,
} from '../../../../lib/control_panel/gridline_choice';

describe('gridlineWidths', () => {
  it('reads one width as the same at rest and on hover, and two as each', () => {
    expect(gridlineWidths('1')).toEqual({ width: 1, hover: 1 });
    expect(gridlineWidths('0')).toEqual({ width: 0, hover: 0 });
    expect(gridlineWidths('1 3')).toEqual({ width: 1, hover: 3 });
    expect(gridlineWidths('0, 3')).toEqual({ width: 0, hover: 3 });
  });
});

describe('gridlineSetting', () => {
  it('writes one width where they\'re the same, else both', () => {
    expect(gridlineSetting(1, 1)).toBe('1');
    expect(gridlineSetting(0, 0)).toBe('0');
    expect(gridlineSetting(1, 3)).toBe('1 3');
    expect(gridlineSetting(0, 3)).toBe('0 3');
  });

  it('round-trips the settings Minimal and the defaults use', () => {
    for (const setting of ['0', '0 2', '1', '1 3']) {
      const { width, hover } = gridlineWidths(setting);
      expect(gridlineSetting(width, hover)).toBe(setting);
    }
  });
});

describe('gridlineSummary', () => {
  const words = { hidden: 'hidden', hover: 'on hover' };

  it('says one width, or both, hidden where it\'s 0', () => {
    expect(gridlineSummary('0', words)).toBe('hidden');
    expect(gridlineSummary('1', words)).toBe('1px');
    expect(gridlineSummary('1 3', words)).toBe('1px, 3px on hover');
    expect(gridlineSummary('0 2', words)).toBe('hidden, 2px on hover');
    expect(gridlineSummary('2 0', words)).toBe('2px, hidden on hover');
  });
});
