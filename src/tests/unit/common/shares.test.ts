// SHARES OF A WHOLE, for 100% bar charts (lib/common/shares.ts)
import { describe, it, expect } from 'vitest';
import { formatAmount, formatShare, percentShares } from '../../../../lib/common/shares';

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

describe('formatAmount', () => {
  it('gives every digit below a million, and shortens the rest', () => {
    expect([203, 69090, 4083805].map(amount => formatAmount(amount, 'en')))
      .toEqual(['203', '69,090', '4.08 million']);
  });
});
