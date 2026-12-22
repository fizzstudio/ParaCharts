
import { type ParaState, type GlobalState } from '../state';

import { StateReads, trackStateReads } from '../state/state_reads';

import { LitElement, type PropertyValues } from 'lit';
import { State, StateController, type StateEvent } from '@lit-app/state';

export class ParaComponent extends LitElement {
  protected _globalState!: GlobalState;
  protected _globalStateController!: StateController<GlobalState>;
  protected _paraStateController!: StateController<ParaState>;
  protected _explainerStateController!: StateController<ParaState>;

  // RENDER ONLY FOR STATE IT SHOWS (Control Panel performance, 2026-12-20).
  // Without this, the state controllers render a component again for every
  // change to any reactive property of the States it listens to: on every
  // arrow key, every open Control Panel element rendered again (about 217),
  // for a change (ParaState._visitedDatapoints) none of them shows.
  //
  // A class that sets this to true renders again only for changes to the
  // reactive state properties its last update read (state_reads.ts explains
  // how they're found). Its own Lit properties work as always.
  //
  // Opt-in while the Control Panel is checked tab by tab; meant to become
  // the default. TO OPT A COMPONENT IN: check that everything its render
  // shows comes from its own properties, from reactive state properties
  // (@property() on a State), or from something that calls requestUpdate()
  // on it when it changes. A plain field or a getter over one (chartInfo,
  // type, _legends) is not seen: render it from a reactive property that
  // changes with it. _ignore/ai/claude/perf-scripts/stale_renders.mjs finds
  // components whose shown state went stale.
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