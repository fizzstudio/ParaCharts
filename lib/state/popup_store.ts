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
 * The rule that keeps this working: **a group that's rebuilt on render has
 * exactly one place that writes it.** If two places rebuilt the same group,
 * each would clear the other's popups. 'hover' is the exception: it's
 * written on pointer events by many places, and each removes only its own
 * popup, by id.
 *
 * - 'hover': what the pointer is over: a datapoint's popup, the crosshair's
 *   chord popup, and tooltips (axis title, tick labels, the Control Panel
 *   toggle), which behave just like hover popups. Cleared when the pointer
 *   leaves the chart.
 * - 'focus': the point(s) reached by keyboard (PopupLayer, 'onFocus' or
 *   'all'). Not cleared when the pointer leaves the chart. Under 'all',
 *   hidden while the pointer is in use (the last input wins).
 * - 'select': selected points (PopupLayer, 'onSelect' or 'all').
 * - 'annotation': annotations' popups, datapoint and sequence (PopupLayer).
 * - 'highlight': crosshairs placed by highlights and the API
 *   (HighlightsLayer). Only the crosshair store uses it.
 * - 'persistent': persistent popups, built by PopupLayer from the
 *   descriptions ParaState keeps (persistent_popups.ts). The group holds
 *   only what's built; the descriptions are what last, so clearing this
 *   group (clearPopups() does) just means they're built again next render.
 *
 * Which code writes each group, and how each of the chart's systems (the
 * Tour Guide, scrollytelling, ParaActions) uses them, is in
 * _ignore/ai/claude/popup-fixes-plan.md.
 */
// A union of string literals: a PopupOwner can only be one of these
// strings, and the compiler rejects a typo such as 'hovr'.
export type PopupOwner = 'hover' | 'focus' | 'select' | 'annotation' | 'highlight' | 'persistent';

/**
 * The order the groups are drawn in: later groups are drawn on top.
 * Persistent popups first, at the bottom, since they stay up the longest:
 * whatever the user is doing now (hovering, moving the keyboard) is drawn
 * over them. Then hover, focus and annotation popups, in the order they
 * were drawn in before the store (annotation popups were in the focus
 * list); selection last.
 */
export const POPUP_OWNERS: readonly PopupOwner[] =
  ['persistent', 'hover', 'focus', 'annotation', 'highlight', 'select'];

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
  // For each group built with rebuild(), what it was last built from (see
  // rebuild()). `readonly unknown[]`: a list of values of any type, which
  // this class only compares and never changes.
  private readonly _keys = new Map<PopupOwner, readonly unknown[]>();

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
    // clear() also forgets any rebuild() key: a group replaced by hand is no
    // longer what that key describes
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

  /**
   * Remove an owner's popups, or everyone's when no owner is given. A
   * cleared group also forgets what it was built from, so its next
   * rebuild() builds it again.
   */
  // `owner?:` makes the parameter optional; inside, it's undefined when left
  // out.
  clear(owner?: PopupOwner) {
    if (owner) {
      this._groups.get(owner)?.clear();
      this._keys.delete(owner);
    } else {
      this._groups.clear();
      this._keys.clear();
    }
  }

  /**
   * Build an owner's popups again, but only if what they're built from has
   * changed since the last build. Returns whether it built.
   *
   * Why: some popups are meant to stay up across renders (selection
   * popups, the keyboard's chord popup), and building them is slow, but the
   * popup layer runs on every render. So the caller lists everything the
   * popups depend on as `key` (the visited points and where they are, the
   * settings, and so on). If every item is the same (`===`) as last time,
   * the popups from last time are kept as they are; otherwise the group is
   * cleared and `build()` adds the new ones.
   *
   * `build()` should only add to this owner's group. Anything else that
   * changes the group (add(), remove()) isn't seen by the key, so a group
   * kept by rebuild() should be changed only through it, or cleared.
   */
  // `build: () => void` is the type of a function that takes nothing and
  // returns nothing; the caller passes the code to run, usually as an arrow
  // function: store.rebuild('focus', key, () => { ... }).
  rebuild(owner: PopupOwner, key: readonly unknown[], build: () => void): boolean {
    const last = this._keys.get(owner);
    if (last && last.length === key.length && last.every((item, i) => item === key[i])) {
      return false;
    }
    this.clear(owner);
    build();
    // After build(), so a build() that clears its own group doesn't forget
    // the key it's being built for
    this._keys.set(owner, key);
    return true;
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
