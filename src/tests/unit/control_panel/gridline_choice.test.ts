// GRIDLINE CHOICE: gridline width settings as Axes and Grid Options shows
// them, and back (lib/control_panel/gridline_choice.ts).
import { describe, it, expect } from 'vitest';
import {
  gridlineChoice, gridlineSetting, gridlineSummary, DEFAULT_GRIDLINE_WIDTH,
} from '../../../../lib/control_panel/gridline_choice';

describe('gridlineChoice', () => {
  it('reads "0" as hidden, at the default width', () => {
    expect(gridlineChoice('0')).toEqual({ show: 'hidden', width: DEFAULT_GRIDLINE_WIDTH, hover: 0 });
    expect(gridlineChoice('0 0').show).toBe('hidden');
  });

  it('reads "0 2" as on hover, 2 wide', () => {
    expect(gridlineChoice('0 2')).toEqual({ show: 'hover', width: 2, hover: 2 });
  });

  it('reads one width, or a wider hover width, as always', () => {
    expect(gridlineChoice('1')).toEqual({ show: 'always', width: 1, hover: 1 });
    expect(gridlineChoice('1, 3')).toEqual({ show: 'always', width: 1, hover: 3 });
  });
});

describe('gridlineSetting', () => {
  it('writes each choice', () => {
    expect(gridlineSetting('hidden', 2)).toBe('0');
    expect(gridlineSetting('hover', 2)).toBe('0 2');
    expect(gridlineSetting('always', 2)).toBe('2');
  });

  it('keeps a wider hover width when always', () => {
    expect(gridlineSetting('always', 1, 3)).toBe('1 3');
    expect(gridlineSetting('always', 3, 1)).toBe('3');
  });

  it('round-trips the settings Minimal mode and the defaults use', () => {
    for (const setting of ['0', '0 2', '1', '1 3']) {
      const { show, width, hover } = gridlineChoice(setting);
      expect(gridlineSetting(show, width, hover)).toBe(setting);
    }
  });
});

describe('gridlineSummary', () => {
  const words = { hidden: 'hidden', hover: 'on hover', always: 'always' };

  it('says when the gridlines show, and how wide', () => {
    expect(gridlineSummary('0', words)).toBe('hidden');
    expect(gridlineSummary('0 0', words)).toBe('hidden');
    expect(gridlineSummary('0 2', words)).toBe('on hover, 2px');
    expect(gridlineSummary('1', words)).toBe('always, 1px');
    expect(gridlineSummary('1 3', words)).toBe('always, 1px');
  });
});
