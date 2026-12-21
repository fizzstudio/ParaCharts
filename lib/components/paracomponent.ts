
import { type ParaState, type GlobalState } from '../state';

import { renderGate } from './render_gate';

import { LitElement, type PropertyValues } from 'lit';
import { State, StateController } from '@lit-app/state';

export class ParaComponent extends LitElement {
  protected _globalState!: GlobalState;
  protected _globalStateController!: StateController<GlobalState>;
  protected _paraStateController!: StateController<ParaState>;
  protected _explainerStateController!: StateController<ParaState>;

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
    // A render was put off while this was off the page (the Control Panel's
    // tabs are detached while it's closed): ask again, now it may show
    if (this._deferredChanges) this.requestUpdate();
  }

  get globalState() {
    return this._globalState;
  }

  set globalState(globalState: GlobalState) {
    if (!this._globalState) {
      this._globalState = globalState;
      this._globalStateController = new StateController(this, globalState);
      this._paraStateController = new StateController(this, globalState.paraState);
      this._explainerStateController = new StateController(this, globalState.paraStates[0]);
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