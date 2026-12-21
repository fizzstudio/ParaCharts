// STATE READS (Control Panel performance, 2026-12-20): which state
// properties a component's render read, so it renders again only when one
// of those changes.
//
// THE PROBLEM IT SOLVES. A component listens to a whole State (ParaState,
// GlobalState, SettingControlManager) with a StateController, which renders
// it again whenever *any* reactive property of that State changes. Moving
// through the chart changes one property, ParaState._visitedDatapoints, on
// every arrow key, and that alone re-rendered about 217 Control Panel
// elements per key while the panel was open, though none of them shows it.
//
// HOW. The same idea as signals in other frameworks, done in two places:
// - TrackedState (below) is the base of every State here. Its reactive
//   properties' getters report each read to the StateReads being collected
//   (if any): which State, which property.
// - ParaComponent collects a StateReads around each of its updates
//   (willUpdate(), render(), updated()), and its StateControllers then
//   render it again only for a change to a property in that set. Each
//   render collects afresh, so a property read only in some branch counts
//   exactly when that branch ran: a change that could make the branch run
//   again is itself a read property.
//
// WHAT IT DOESN'T SEE: anything that isn't a reactive @property of a
// State: plain fields and getters over them (chartInfo, type, _legends,
// l10n...). A render that shows those needs a reactive property that
// changes with them, or someone to call requestUpdate(). Before this, such
// renders were often refreshed by accident, by an unrelated change (each
// arrow key); now they aren't, so check for them when a component opts in
// (ParaComponent.rendersOnStateReads).

import { State, type property } from '@lit-app/state';

// @lit-app/state doesn't export its PropertyOptions type; this is it
type PropertyOptions = Parameters<typeof property>[0];

/** The reactive state properties read during one update, by State */
export class StateReads {
  private _reads = new Map<State, Set<string>>();

  add(state: State, key: string) {
    let keys = this._reads.get(state);
    if (!keys) this._reads.set(state, keys = new Set());
    keys.add(key);
  }

  /** Whether `key` of `state` was read */
  has(state: State, key: string): boolean {
    return this._reads.get(state)?.has(key) ?? false;
  }

  /** Every read, as 'StateClass.key', sorted (for tests and debugging) */
  list(): string[] {
    return [...this._reads].flatMap(([state, keys]) =>
      [...keys].map(key => `${state.constructor.name}.${key}`)).sort();
  }
}

// The StateReads being collected now, if any. A stack, in effect: each
// collection puts back the one before (trackStateReads()), in case one
// component's update ever runs inside another's.
let current: StateReads | null = null;

/** Run `fn`, adding every reactive state property it reads to `reads` */
export function trackStateReads<T>(reads: StateReads, fn: () => T): T {
  const previous = current;
  current = reads;
  try {
    return fn();
  } finally {
    current = previous;
  }
}

/**
 * The base of every State in ParaCharts: a State whose reactive
 * properties report their reads to trackStateReads(). Otherwise exactly a
 * State: the getter returns the same value, and setting works as before.
 */
export class TrackedState extends State {
  // @lit-app/state builds each @property()'s getter and setter here (it's
  // its hook for this); the getter is wrapped to report the read
  protected static getPropertyDescriptor(
    name: string, key: PropertyKey, options?: PropertyOptions
  ): PropertyDescriptor {
    const descriptor = super.getPropertyDescriptor(name, key, options);
    const get = descriptor.get!;
    return {
      ...descriptor,
      get(this: State) {
        current?.add(this, name);
        return get.call(this);
      },
    };
  }
}
