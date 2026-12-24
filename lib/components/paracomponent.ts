
import { type ParaState, type GlobalState } from '../state';

import { StateReads, trackStateReads } from '../state/state_reads';

import { LitElement, type PropertyValues } from 'lit';
import { State, StateController, type StateEvent } from '@lit-app/state';

export class ParaComponent extends LitElement {
  protected _globalState!: GlobalState;
  protected _globalStateController!: StateController<GlobalState>;
  protected _paraStateController!: StateController<ParaState>;
  protected _explainerStateController!: StateController<ParaState>;

  // RENDERING ONLY FOR THE STATE A COMPONENT SHOWS. This is the reference;
  // docs/rendering.md is the guide.
  //
  // By default a ParaComponent renders again for every change to any
  // reactive property of the States it listens to (GlobalState, ParaState).
  // One of those, ParaState._visitedDatapoints, changes on every arrow key:
  // before 2026-12-20, every open Control Panel element (about 217) rendered
  // again on each key, though none of them shows it.
  //
  // A class that sets rendersOnStateReads = true renders again only when a
  // reactive state property that its last update read changes
  // (state_reads.ts explains how the reads are collected). Its own Lit
  // properties (@property(), @state()) work as always. The Control Panel's
  // components and a few others opt in; the components that draw the chart
  // don't (not checked yet).
  //
  // WHAT IS SEEN: an @property() of a State, read during the update
  // (willUpdate(), render(), or updated()). WHAT ISN'T: a plain field, a
  // getter over one (chartInfo, type, _legends), or an object or array
  // changed in place. For data like that, best first:
  //   1. Keep it in a reactive property, and replace it on every change
  //      instead of changing it in place (ParaState.palettes).
  //   2. If it lives somewhere else (another object, saved preferences),
  //      bump a reactive counter on every change, and read the counter in
  //      the getter that returns the data (keymapVersion,
  //      customStylesVersion, annotationsVersion).
  //   3. If it only ever changes along with something reactive (chartInfo
  //      changes with a chart load, which also sets config), rely on that,
  //      and say so in a comment on the class.
  //   4. Otherwise, call requestUpdate() on the component when it changes.
  //
  // A COMPONENT SHOWS SOMETHING OUT OF DATE:
  //   1. Does the value come in through one of its Lit properties? Then its
  //      parent must pass a new value: a new object, not the old one changed
  //      in place.
  //   2. Otherwise, is it in `stateReads` (what its last update read)? If
  //      not, the update read it from something that isn't seen: use the
  //      list above.
  static rendersOnStateReads = false;

  // What the last update read; undefined before the first one, when every
  // change renders. Kept through an update that didn't render (shouldUpdate()
  // said no), which read nothing.
  private _stateReads?: StateReads;
  // Counts update() calls, so performUpdate() can tell whether it rendered
  private _updates = 0;

  // A StateController for `state` that renders this only for the changes it
  // should: every change, unless the class renders only on state reads; then
  // changes to properties the last update read. Connecting (no event) always
  // renders, as StateController does by default.
  protected _stateController<T extends State>(state: T): StateController<T> {
    const callback = (event?: StateEvent) => {
      if (!event || this._stateReads === undefined
        || !(this.constructor as typeof ParaComponent).rendersOnStateReads
        || this._stateReads.has(state, event.key)) {
        this.requestUpdate();
      }
    };
    // StateController's callback type takes no argument, but it's added as
    // the State's event listener, so it gets the StateEvent
    return new StateController(this, state, callback as () => void);
  }

  protected performUpdate() {
    if (!(this.constructor as typeof ParaComponent).rendersOnStateReads) {
      return super.performUpdate();
    }
    // Collect the reads of this whole update: willUpdate(), render(), and
    // updated() all run inside performUpdate()
    const reads = new StateReads();
    const before = this._updates;
    trackStateReads(reads, () => super.performUpdate());
    // Only a real render replaces the reads. One that didn't render
    // (shouldUpdate() said no) read nothing, and must keep listening to what
    // the last render showed.
    if (this._updates !== before) this._stateReads = reads;
  }

  protected update(changedProperties: PropertyValues) {
    this._updates++;
    super.update(changedProperties);
  }

  /** What the last update read, as 'StateClass.key' (tests, debugging) */
  get stateReads(): readonly string[] {
    return this._stateReads?.list() ?? [];
  }

  get globalState() {
    return this._globalState;
  }

  set globalState(globalState: GlobalState) {
    if (!this._globalState) {
      this._globalState = globalState;
      this._globalStateController = this._stateController(globalState);
      this._paraStateController = this._stateController(globalState.paraState);
      this._explainerStateController = this._stateController(globalState.paraStates[0]);
    }
  }

  get _paraState(): ParaState {
    return this._globalState.paraState;
  }

  extractStyles(id: string) {
    const stylesheets = this.shadowRoot!.adoptedStyleSheets;
    const out: string[] = [];
    // Replace all :host and :host(...) occurrences, not just at the start of the
    // string. The anchored /^:host/ would miss :host inside @media blocks, and
    // would corrupt :host(.selector) into an invalid #id(.selector) form.
    const rewriteHost = (css: string) =>
      css.replace(/:host(?=\b|\()/g, `#${id}`);
    for (const stylesheet of stylesheets) {
      const rules = stylesheet.cssRules;
      for (let i = 0; i < rules.length; i++) {
        out.push(rewriteHost((rules.item(i) as CSSRule).cssText));
      }
    }
    return out.join('\n');
  }

}