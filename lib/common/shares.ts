/* ParaCharts: Shares of a Whole
Copyright (C) 2026 Fizz Studio

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.*/

/**
 * Each amount's share of their total, from 0 to 100, for 100% bar and area charts.
 * @returns null if they aren't parts of a whole: they add up to 0, or some
 * are negative
 */
export function percentShares(amounts: readonly number[]): number[] | null {
  const total = amounts.reduce((a, b) => a + b, 0);
  return total > 0 && amounts.every(amount => amount >= 0)
    ? amounts.map(amount => amount / total * 100)
    : null;
}

/**
 * A share for people to read, without its percent sign: two digits ("62",
 * "6.8", "0.61"), with more only if it would say 100 for less than the whole.
 */
export function formatShare(share: number, language?: string): string {
  let digits = 2;
  while (share < 100 && Number(share.toPrecision(digits)) >= 100 && digits < 6) {
    digits++;
  }
  return new Intl.NumberFormat(language, { maximumSignificantDigits: digits }).format(share);
}

/**
 * An amount and the total it's part of, for people to read: every digit, or
 * "1.4 million" from a million. Both have the decimal places that the smaller
 * one needs, so that neither says 0 unless it is: "0.001" of "0.003".
 */
export function formatPartOfTotal(amount: number, total: number, language?: string): [string, string] {
  const smaller = Math.min(...[amount, total].filter(value => value > 0));
  // Two digits of the smaller one, and at least 2 decimal places. 20 is the
  // most that every browser takes.
  const decimals = Number.isFinite(smaller)
    ? Math.min(20, Math.max(2, 1 - Math.floor(Math.log10(smaller))))
    : 2;
  const format = (value: number) => new Intl.NumberFormat(language, value >= 1e6
    ? { notation: 'compact', compactDisplay: 'long', maximumSignificantDigits: 3 }
    : { maximumFractionDigits: decimals }).format(value);
  return [format(amount), format(total)];
}
