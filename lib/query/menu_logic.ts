// How the query list moves and where it goes, as plain functions, for the list
// itself (components/query_menu.ts)

/**
 * The item that a key moves to, by its position; undefined if the key doesn't
 * move. Up and Down go around, and a letter goes to the next item that starts
 * with it, as in any menu.
 */
export function itemForKey(key: string, current: number, labels: readonly string[]): number | undefined {
  const count = labels.length;
  switch (key) {
    case 'ArrowDown': return (current + 1) % count;
    case 'ArrowUp': return (current - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
  }
  // One character, however many code units it takes
  if ([...key].length !== 1 || key === ' ') return undefined;
  const typed = key.toLocaleLowerCase();
  const after = labels.map((_, i) => (current + 1 + i) % count);
  return after.find(i => labels[i].toLocaleLowerCase().startsWith(typed));
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const GAP = 12;

/**
 * Where to put the list, inside the chart's area: beside what it's about, on
 * the right if there's room, or else on the left, or else below or above it, so
 * that it doesn't cover it. With nothing to be beside, it's at the top, in the
 * middle.
 */
export function placeMenu(about: Box | undefined, menu: { width: number; height: number }, area: Box): { left: number; top: number } {
  const within = (at: number, size: number, start: number, length: number) => Math.max(start, Math.min(at, start + length - size));
  const left = (at: number) => within(at, menu.width, area.left, area.width);
  const top = (at: number) => within(at, menu.height, area.top, area.height);
  if (!about) return { left: left(area.left + (area.width - menu.width) / 2), top: top(area.top + GAP) };
  const right = about.left + about.width;
  const bottom = about.top + about.height;
  const middle = top(about.top + (about.height - menu.height) / 2);
  if (right + GAP + menu.width <= area.left + area.width) return { left: right + GAP, top: middle };
  if (about.left - GAP - menu.width >= area.left) return { left: about.left - GAP - menu.width, top: middle };
  const center = left(about.left + (about.width - menu.width) / 2);
  const isRoomBelow = bottom + GAP + menu.height <= area.top + area.height;
  return { left: center, top: top(isRoomBelow ? bottom + GAP : about.top - GAP - menu.height) };
}
