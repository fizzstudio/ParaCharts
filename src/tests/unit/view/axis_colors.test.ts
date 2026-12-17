// AXIS COLORS: the axis gray, and the gridline color that follows it unless
// the reader picks one (lib/view/axis_colors.ts).
import { describe, it, expect } from 'vitest';
import { axisLineColor, gridColor } from '../../../../lib/view/axis_colors';

describe('axisLineColor', () => {
  it('is mid-gray at no contrast', () => {
    expect(axisLineColor(false, 0)).toBe('hsl(0, 0%, 50%)');
    expect(axisLineColor(true, 0)).toBe('hsl(0, 0%, 50%)');
  });

  it('darkens on a light chart and lightens on a dark one as contrast rises', () => {
    expect(axisLineColor(false, 1)).toBe('hsl(0, 0%, 0%)');
    expect(axisLineColor(true, 1)).toBe('hsl(0, 0%, 100%)');
  });
});

describe('gridColor', () => {
  it('is the axis gray with no color chosen', () => {
    expect(gridColor('', false, 0.6)).toBe(axisLineColor(false, 0.6));
    expect(gridColor('  ', true, 0.6)).toBe(axisLineColor(true, 0.6));
  });

  it('is the chosen color when set', () => {
    expect(gridColor('#3366cc', true, 0.6)).toBe('#3366cc');
  });
});
