// POPUP SIDES: where each of several popups on the same datapoint goes, so
// they sit around the point instead of on top of each other.
//
// A point can have several popups at once with different content: its value
// on hover, an annotation's text, a persistent popup, a selection popup.
// Each is built above its point (below, if there's no room above), so
// without this they're drawn in the same place, one over the other. Here,
// the most immediate one keeps its own place, and each of the others takes
// the next free side that fits inside the plot: above, right, left, or
// below. A point has room for two to four, depending on how near it is to
// the plot's edges; a popup with no side free stays where it was built,
// overlapping, as before.
//
// Pure functions, with no views, so the choice can be unit-tested
// (src/tests/unit/view/popup_sides.test.ts). PopupLayer gathers each
// point's popups and asks Popup to move to a side (Popup.placeAt()).

import { type PopupOwner } from '../state/popup_store';

/** A side of its point that a popup can sit on. */
export type PopupSide = 'above' | 'below' | 'left' | 'right';

/**
 * The order free sides are tried in. Above first, where popups usually
 * go; then beside, where a short popup takes the least room from its
 * neighbors; below last, where it may cover the data under the point.
 */
export const SIDE_ORDER: readonly PopupSide[] = ['above', 'right', 'left', 'below'];

/**
 * Which popup on a point is the most immediate, and keeps its own place:
 * what the user is doing now (hover, then the keyboard), then what they
 * chose (selection), then what the chart or its author put there. Earlier
 * in this list is placed first.
 */
export const SIDE_PRIORITY: readonly PopupOwner[] =
  ['hover', 'focus', 'select', 'highlight', 'annotation', 'persistent'];

/**
 * The side each popup on one point takes.
 *
 * @param ownSide - where the first popup was built (above, or below when
 *   there was no room above); it keeps that side
 * @param fits - for each popup, in priority order, whether it fits inside
 *   the plot on a given side. The first popup's isn't asked.
 * @returns for each popup, its side, or null for one with no free side
 *   that fits, which stays where it was built
 */
export function assignSides(
  ownSide: PopupSide,
  fits: readonly ((side: PopupSide) => boolean)[],
): (PopupSide | null)[] {
  const taken = new Set<PopupSide>([ownSide]);
  return fits.map((fitsOn, i) => {
    if (i === 0) {
      return ownSide;
    }
    // `find` gives the first side in SIDE_ORDER that's free and fits, or
    // undefined; `?? null` turns undefined into null
    const side = SIDE_ORDER.find(candidate => !taken.has(candidate) && fitsOn(candidate)) ?? null;
    if (side) {
      taken.add(side);
    }
    return side;
  });
}

/**
 * Popups in priority order (SIDE_PRIORITY), keeping their order within
 * each owner. `ownerOf` says whose each one is.
 */
export function byPriority<T>(items: readonly T[], ownerOf: (item: T) => PopupOwner): T[] {
  // `sort` is stable: items with the same owner keep their order
  return [...items].sort((a, b) =>
    SIDE_PRIORITY.indexOf(ownerOf(a)) - SIDE_PRIORITY.indexOf(ownerOf(b)));
}
