# Component Rendering

This page is for people working on ParaCharts itself. It explains when the Control Panel's components render, and what to check when you add or change one. The reference is the comment on `ParaComponent.rendersOnStateReads` in `lib/components/paracomponent.ts`; this page is the short version.

## Why it matters

Every `ParaComponent` listens to the chart's state (`GlobalState` and `ParaState`) through Lit state controllers. By default, a component renders again whenever *any* reactive property of that state changes. Some properties change all the time: the visited data point changes on every arrow key. Before this work, every open Control Panel element (about 217 of them) rendered again on each key, though none of them shows the visited point. Arrow keys on the chart took about twice as long as they do now.

## The rule

A component class that sets

```ts
static rendersOnStateReads = true;
```

renders again only when a reactive state property **that its last update read** changes. ParaCharts records each reactive property a component reads while it updates (in `willUpdate()`, `render()`, and `updated()`), and ignores changes to everything else. The component's own Lit properties (`@property()` and `@state()`) work as usual.

Every component in the Control Panel opts in. Components that draw the chart itself don't opt in yet.

## What counts as a read

Only an `@property()` on a State (such as `ParaState.config`) counts. These are **not** seen:

- a plain field, or a getter over one (`chartInfo`, `type`, `_legends`);
- an object or array changed in place (`push()`, `splice()`, assigning to one of its entries).

If your component shows data like that, it won't update when the data changes. It may seem fine at first, because something else happened to re-render it; then it shows an old value after some change that nothing else follows. Pick the first of these that fits:

1. **Keep the data in a reactive property, and replace it on every change.** For example, the palettes are `ParaState.palettes`, and adding a palette assigns a new array instead of pushing onto the old one.
2. **If the data lives somewhere else** (inside another object, or in saved preferences), bump a reactive counter on every change, and read the counter in the getter that returns the data. Examples are `keymapVersion` (read by `ParaState.keymapManager`), `customStylesVersion`, and `annotationsVersion`.
3. **If it only ever changes together with something reactive**, rely on that, and say so in a comment on the class. For example, `chartInfo` changes only with a chart load, which also sets `config`.
4. **Otherwise**, call `requestUpdate()` on the component when the data changes.

## Adding a component to the Control Panel

1. Extend `ParaComponent` (or a class based on it) and set `static rendersOnStateReads = true`.
2. Check that everything it shows comes from one of these:
   - its own Lit properties;
   - reactive state properties;
   - something that calls `requestUpdate()` on it.
3. Add a one-line comment on the flag. If it relies on an exception from the list above, add one more line that names it.

## Passing values to child components

A child gets values from its parent through Lit properties. Lit re-renders the child when a property gets a different value (a new object, not the same one changed). So when a parent changes what it passes, it should pass a new object. Setting controls work this way: their container passes each one its `info`.

## When a component shows something out of date

1. **Does the value come in through one of its Lit properties?** Then check that the parent passes a new value, not the old object changed in place.
2. **Otherwise, did the component read the value from reactive state?** In the browser's console, look at the component's `stateReads`: it lists what the last update read, as `StateClass.property`. If the value's source isn't listed, the component reads it from something that isn't seen. Fix that with the list in [What counts as a read](#what-counts-as-a-read).

## Testing

`src/tests/unit/state/state_reads.test.ts` shows how to test that reading some data counts as a read: run the read inside `trackStateReads()` and check the `StateReads` list. Add a test like that whenever you add a property or counter for option 1 or 2 above.
