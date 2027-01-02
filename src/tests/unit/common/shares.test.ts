// SHARES OF A WHOLE, for 100% bar charts (lib/common/shares.ts)
import { describe, it, expect } from 'vitest';
import { formatPartOfTotal, formatShare, percentShares } from '../../../../lib/common/shares';

describe('percentShares', () => {
  it("gives each amount's share of the total", () => {
    expect(percentShares([1, 3])).toEqual([25, 75]);
    expect(percentShares([5, 0])).toEqual([100, 0]);
  });

  it('gives none for amounts that are not parts of a whole', () => {
    expect(percentShares([0, 0])).toBeNull();
    expect(percentShares([])).toBeNull();
    expect(percentShares([5, -1])).toBeNull();
  });
});

describe('formatShare', () => {
  it('gives two digits', () => {
    expect([62.46, 6.786, 0.6103, 0, 100].map(share => formatShare(share, 'en')))
      .toEqual(['62', '6.8', '0.61', '0', '100']);
  });

  it('never says 100 for less than the whole', () => {
    expect(formatShare(99.7, 'en')).toBe('99.7');
    expect(formatShare(99.96, 'en')).toBe('99.96');
  });

  it("uses the language's own number format", () => {
    expect(formatShare(6.786, 'de')).toBe('6,8');
  });
});

describe('formatPartOfTotal', () => {
  const format = (amount: number, total: number, language = 'en') =>
    formatPartOfTotal(amount, total, language).join(' of ');

  it('gives every digit below a million, and shortens the rest', () => {
    expect(format(203, 69090)).toBe('203 of 69,090');
    expect(format(300303, 4083805)).toBe('300,303 of 4.08 million');
  });

  it('never says 0 for a small amount, or for a small total', () => {
    expect(format(0.001, 0.001 + 0.002)).toBe('0.001 of 0.003');
    expect(format(0.00012, 0.5)).toBe('0.00012 of 0.5');
    expect(format(0.001, 2500000)).toBe('0.001 of 2.5 million');
    expect(format(0, 0.003)).toBe('0 of 0.003');
  });

  it('gives both the same decimal places', () => {
    expect(format(0.0012, 12.3456)).toBe('0.0012 of 12.3456');
    expect(format(1.234, 5.678)).toBe('1.23 of 5.68');
  });

  it("leaves out a computer sum's stray digits", () => {
    expect(format(0.1, 0.1 + 0.2)).toBe('0.1 of 0.3');
  });

  it('says 0 when there is nothing', () => {
    expect(format(0, 0)).toBe('0 of 0');
  });

  it("uses the language's own number format", () => {
    expect(format(0.001, 0.003, 'de')).toBe('0,001 of 0,003');
  });
});
