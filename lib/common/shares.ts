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
 * Each amount's share of their total, from 0 to 100, for 100% bar charts.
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

/** An amount for people to read: every digit, or "1.4 million" from a million */
export function formatAmount(amount: number, language?: string): string {
  return new Intl.NumberFormat(language, amount >= 1e6
    ? { notation: 'compact', compactDisplay: 'long', maximumSignificantDigits: 3 }
    : { maximumFractionDigits: 2 }).format(amount);
}
