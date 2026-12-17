// LINE SPACING for the chart's wrapped labels (lib/common/line_pitch.ts)
import { describe, it, expect } from 'vitest';
import { linePitch } from '../../../../lib/common/line_pitch';

describe('linePitch', () => {
  it('is the line height times the font size, as in CSS', () => {
    expect(linePitch(1.2, 20, 23, false)).toBe(24);
    expect(linePitch(2, 16, 18, false)).toBe(32);
  });

  it('adds any extra spacing', () => {
    expect(linePitch(1.5, 10, 12, false, 3)).toBe(18);
  });

  it('keeps the measured height for tactile labels, whatever the line height', () => {
    expect(linePitch(3, 20, 23, true)).toBe(23);
    expect(linePitch(3, 20, 23, true, 2)).toBe(25);
  });
});
