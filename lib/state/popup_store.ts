// POPUP STORE: every popup on the chart, grouped by who owns it, keyed by id.
//
// Why this exists: popups used to live in plain arrays on ParaState
// (popups, focusPopups, selectPopups, crossHairs) that any code could push
// onto or splice out of. Nothing knew which popups were its own, so the only
// way to tidy up was clearPopups(), which removed everyone's; popups rebuilt
// on each render stacked up, because nothing removed last render's copies;
// and removing a popup that wasn't there removed a different one, because
// splice(findIndex(...), 1) with -1 removes the *last* item.
//
// The store fixes those by design:
// - Each part of the chart that shows popups owns one group and changes only
//   that group (see PopupOwner).
// - Popups are keyed by id, so adding one with an id that's already there
//   replaces it: copies can't stack.
// - Removing an id that isn't there does nothing.
//
// It's plain TypeScript, with no Lit and no DOM, so it can be unit-tested
// without drawing anything (src/tests/unit/state/popup_store.test.ts).
//
// Design: _ignore/ai/claude/popup-store-proposal.md

/**
 * Who a popup belongs to. Each part of the chart that shows popups owns one
 * group, and only changes its own.
 *
 * For now the groups match the arrays they replace: 'hover' holds what
 * ParaState.popups held (hover popups, but also tooltips, a single point
 * reached by keyboard, and sequence annotations), 'focus' what focusPopups
 * held (chord, sequence and series popups, and annotation popups), 'select'
 * what selectPopups held. The next commit moves each of those to its real
 * owner and adds the owners still missing.
 */
// A union of string literals: a PopupOwner can only be one of these three
// strings, and the compiler rejects a typo such as 'hovr'.
export type PopupOwner = 'hover' | 'focus' | 'select';

/**
 * The order the groups are drawn in: later groups are drawn on top. The same
 * order as the arrays were drawn in before.
 */
export const POPUP_OWNERS: readonly PopupOwner[] = ['hover', 'focus', 'select'];

/**
 * Popups by owner, then by id.
 *
 * `T` is the kind of item stored: anything with a string `id`. ParaState
 * keeps two stores, one of `Popup`s and one of crosshairs (a crosshair is
 * its lines plus its value labels, so it isn't a single Popup). Making the
 * class generic lets both share this code, and lets the tests store small
 * plain objects instead of real Popups.
 */
// `<T extends { id: string }>` is a type parameter: whoever creates a store
// says what T is (`new PopupStore<Popup>()`), and the compiler then checks
// that only that kind of item goes in and comes out. `extends { id: string }`
// means "whatever T is, it must have a string id", which is all the store
// needs to know about it.
export class PopupStore<T extends { id: string }> {
  // A Map of Maps: owner -> (id -> item). A Map keeps its keys in the order
  // they were added, which is what keeps the draw order stable. `private`
  // means only this class can reach it, so every change goes through the
  // methods below. `readonly` means the field can't be pointed at a
  // different Map (the Map's contents can still change).
  private readonly _groups = new Map<PopupOwner, Map<string, T>>();

  /**
   * An owner's popups, in the order they were added.
   *
   * Returns a new array each time, so a caller that changes it (push, splice)
   * changes only its copy, never the store behind the store's back.
   */
  get(owner: PopupOwner): T[] {
    // `?.` stops and gives undefined if the group hasn't been made yet;
    // `?? []` then turns that undefined into an empty array.
    return [...(this._groups.get(owner)?.values() ?? [])];
  }

  /** Whether an owner has a popup with this id. */
  has(owner: PopupOwner, id: string): boolean {
    return this._groups.get(owner)?.has(id) ?? false;
  }

  /**
   * Add one popup to an owner's group. A popup with the same id in that
   * group is replaced, so adding the same popup again can't stack a copy.
   * The new one goes to the end, so it's drawn on top, as push() did.
   */
  add(owner: PopupOwner, item: T) {
    const group = this._group(owner);
    // Map.set() on an existing key keeps the key's old place in the order,
    // so delete first to move the new item to the end.
    group.delete(item.id);
    group.set(item.id, item);
  }

  /**
   * Replace all of an owner's popups with these: for a group that's rebuilt
   * as a whole (on each render, for example), so last time's popups can't
   * be left behind.
   */
  set(owner: PopupOwner, items: T[]) {
    this.clear(owner);
    for (const item of items) {
      this.add(owner, item);
    }
  }

  /**
   * Remove one popup from an owner's group. Does nothing if it isn't there
   * (unlike splice(findIndex(...), 1), which then removed the last popup).
   */
  remove(owner: PopupOwner, id: string) {
    this._groups.get(owner)?.delete(id);
  }

  /** Remove an owner's popups, or everyone's when no owner is given. */
  // `owner?:` makes the parameter optional; inside, it's undefined when left
  // out.
  clear(owner?: PopupOwner) {
    if (owner) {
      this._groups.get(owner)?.clear();
    } else {
      this._groups.clear();
    }
  }

  /**
   * Every popup to draw, group by group in POPUP_OWNERS order (later groups
   * on top), or only the given owners' popups, still in that order.
   */
  all(owners: readonly PopupOwner[] = POPUP_OWNERS): T[] {
    // Walk POPUP_OWNERS rather than `owners`, so the draw order is the same
    // whatever order the caller lists the owners in.
    return POPUP_OWNERS
      .filter(owner => owners.includes(owner))
      .flatMap(owner => this.get(owner));
  }

  /** An owner's group, made the first time it's needed. */
  private _group(owner: PopupOwner): Map<string, T> {
    let group = this._groups.get(owner);
    if (!group) {
      group = new Map();
      this._groups.set(owner, group);
    }
    return group;
  }
}
