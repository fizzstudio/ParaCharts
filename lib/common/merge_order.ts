/* ParaCharts: Merging Ordered Lists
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
 * Every distinct item of several lists, in the order of the lists, though
 * each may lack items that others have: the x values of a chart's series.
 * @param lists - The lists, each without duplicates
 * @param keyOf - What makes two items the same
 * @param rankOf - An item's place on a scale (a date, say), or null if it has
 * none. If every list goes up the scale, or every list goes down it, so does
 * the result. Otherwise, an item that's new goes just before the next one in
 * its list that isn't.
 */
export function mergeInOrder<T>(
  lists: readonly (readonly T[])[],
  keyOf: (item: T) => string,
  rankOf: (item: T) => number | null = () => null
): T[] {
  const merged: T[] = [];
  const keys: string[] = [];
  for (const list of lists) {
    let place = merged.length;
    for (const item of list.toReversed()) {
      const found = keys.indexOf(keyOf(item));
      if (found === -1) {
        merged.splice(place, 0, item);
        keys.splice(place, 0, keyOf(item));
      } else {
        place = found;
      }
    }
  }
  // Two lists can each lack what the other has at the same place, and only
  // the scale tells which of those comes first
  const ranks = lists.map(list => list.map(rankOf));
  const allGo = (direction: 1 | -1) => ranks.every(list => list.every((rank, i) =>
    rank !== null && (i === 0 || (rank - list[i - 1]!) * direction >= 0)));
  for (const direction of [1, -1] as const) {
    if (allGo(direction)) {
      return merged.sort((a, b) => (rankOf(a)! - rankOf(b)!) * direction);
    }
  }
  return merged;
}
