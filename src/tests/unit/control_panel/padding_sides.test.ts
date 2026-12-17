// PADDING SIDES: the chart's padding setting as four sides, and back
// (lib/control_panel/padding_sides.ts).
import { describe, it, expect } from 'vitest';
import { paddingSides, paddingSetting, paddingParts } from '../../../../lib/control_panel/padding_sides';

describe('paddingSides', () => {
  it('reads one to four numbers in CSS order', () => {
    expect(paddingSides('8')).toEqual({ top: 8, right: 8, bottom: 8, left: 8 });
    expect(paddingSides('16 40')).toEqual({ top: 16, right: 40, bottom: 16, left: 40 });
    expect(paddingSides('10 20 30')).toEqual({ top: 10, right: 20, bottom: 30, left: 20 });
    expect(paddingSides('10 20 30 40')).toEqual({ top: 10, right: 20, bottom: 30, left: 40 });
  });

  it('takes a number, and extra spaces', () => {
    expect(paddingSides(12)).toEqual({ top: 12, right: 12, bottom: 12, left: 12 });
    expect(paddingSides('  8   30 ')).toEqual({ top: 8, right: 30, bottom: 8, left: 30 });
  });
});

describe('paddingSetting', () => {
  it('writes the shortest CSS form', () => {
    expect(paddingSetting({ top: 8, right: 8, bottom: 8, left: 8 })).toBe('8');
    expect(paddingSetting({ top: 16, right: 40, bottom: 16, left: 40 })).toBe('16 40');
    expect(paddingSetting({ top: 10, right: 20, bottom: 30, left: 20 })).toBe('10 20 30');
    expect(paddingSetting({ top: 10, right: 20, bottom: 30, left: 40 })).toBe('10 20 30 40');
  });

  it('round-trips the defaults and Minimal mode\'s', () => {
    for (const setting of ['8 30', '16 40', '10 20 30 40']) {
      expect(paddingSetting(paddingSides(setting))).toBe(setting);
    }
  });
});

describe('paddingParts', () => {
  const words = { top: 'top', right: 'right', bottom: 'bottom', left: 'left',
    topAndBottom: 'top and bottom', leftAndRight: 'left and right', allSides: 'all sides' };

  it('gives all sides when they match', () => {
    expect(paddingParts('8', words)).toEqual([['all sides', 8]]);
    expect(paddingParts('8 8 8 8', words)).toEqual([['all sides', 8]]);
  });

  it('gives the pairs when top matches bottom and left matches right', () => {
    expect(paddingParts('16 40', words)).toEqual([['top and bottom', 16], ['left and right', 40]]);
  });

  it('gives each side otherwise', () => {
    expect(paddingParts('16 40 14 40', words))
      .toEqual([['top', 16], ['right', 40], ['bottom', 14], ['left', 40]]);
    expect(paddingParts('10 20 30', words))
      .toEqual([['top', 10], ['right', 20], ['bottom', 30], ['left', 20]]);
  });
});
