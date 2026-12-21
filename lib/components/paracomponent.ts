
import { type ParaState, type GlobalState } from '../state';

import { renderGate } from './render_gate';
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
  // change renders. Kept through a skipped update (the render gate), which
  // read nothing.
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
    // Only a real render replaces the reads. A skipped one (render gate)
    // read nothing, and must keep listening to what the last render showed.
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

  // RENDERS PUT OFF WHILE HIDDEN (Control Panel performance, 2026-12-20).
  // The state controllers above make every component render on every state
  // change, including the Control Panel's ~216 elements while the panel is
  // closed and nobody can see them. shouldUpdate() below skips those renders
  // (render_gate.ts says when) and catches up once the element can be seen.
  //
  // Set while a render is owed: the property changes the skipped renders
  // would have seen, each with its oldest value (empty if they were only
  // requestUpdate() calls, as the state controllers make). Undefined when
  // nothing is owed.
  private _deferredChanges?: Map<PropertyKey, unknown>;

  protected shouldUpdate(changedProperties: PropertyValues): boolean {
    // The first render always happens, hidden or not: startup stays the same
    // (startup_renders.test.ts), and every dialog's <fizz-dialog> and every
    // ref exist before anything calls show() or reads them
    if (this.hasUpdated) {
      const verdict = renderGate(this);
      if (!verdict.render) {
        // Lit forgets changedProperties when shouldUpdate() says no, but
        // willUpdate()/updated() in some components check them. Keep them,
        // oldest value first, for the render that catches up.
        this._deferredChanges ??= new Map();
        for (const [key, oldValue] of changedProperties) {
          if (!this._deferredChanges.has(key)) this._deferredChanges.set(key, oldValue);
        }
        // The Control Panel calls requestUpdate() on this when it opens or a
        // dialog in it opens. With no root (off the page), connectedCallback()
        // below does it instead.
        verdict.root?.deferRender(this);
        return false;
      }
    }
    // Catching up: this render sees every change since the last one. The
    // kept values are older than any in this round, so they win.
    if (this._deferredChanges) {
      for (const [key, oldValue] of this._deferredChanges) {
        changedProperties.set(key, oldValue);
      }
      this._deferredChanges = undefined;
    }
    return super.shouldUpdate(changedProperties);
  }

  connectedCallback() {
    super.connectedCallback();
    // A render was put off while this was off the page (taken off by code;
    // the closed Control Panel's tabs used to be, until 2026-12-21, and now
    // stay on the page: tabs.ts): ask again, now it may show
    if (this._deferredChanges) this.requestUpdate();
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