// RENDER GATE (lib/components/render_gate.ts, ParaComponent.shouldUpdate()):
// Control Panel components put off their renders while nobody can see them
// (panel closed, not in an open dialog), and catch up, with every property
// change they missed, once they can.
//
// What happy-dom can't show: the real panel opening (it never fires
// slotchange, so <fizz-tabs> never takes in its panels). That's measured
// in the browser: _ignore/ai/claude/perf-scripts/closed_panel_renders.mjs.
import { describe, it, expect, afterEach } from 'vitest';
import { renderGate, type GatedElement, type RenderGateRoot } from '../../../../lib/components/render_gate';
import { ParaComponent } from '../../../../lib/components/paracomponent';

// A stand-in for the Control Panel: a root that's open or closed, and keeps
// the elements whose renders were put off, as the panel does
class FakeRoot extends HTMLElement implements RenderGateRoot {
  isOpen = false;
  deferred = new Set<GatedElement>();
  deferRender(element: GatedElement) {
    this.deferred.add(element);
  }
  // As ParaControlPanel._renderDeferred(), when the panel or a dialog opens
  flush() {
    const elements = [...this.deferred];
    this.deferred.clear();
    for (const element of elements) element.requestUpdate();
  }
}
customElements.define('test-gate-root', FakeRoot);

// A ParaComponent with one property, counting its renders and remembering
// what each render was told had changed
class Counter extends ParaComponent {
  static properties = { n: { type: Number } };
  declare n: number;
  renders = 0;
  lastChanged = new Map<PropertyKey, unknown>();
  constructor() {
    super();
    this.n = 0;
  }
  protected updated(changed: Map<PropertyKey, unknown>) {
    this.renders++;
    this.lastChanged = new Map(changed);
  }
}
customElements.define('test-gate-counter', Counter);

afterEach(() => {
  document.body.replaceChildren();
});

function makeRoot() {
  const root = document.createElement('test-gate-root') as FakeRoot;
  document.body.append(root);
  return root;
}

describe('renderGate', () => {
  it('always renders outside a root', () => {
    const el = document.createElement('div');
    document.body.append(el);
    expect(renderGate(el)).toEqual({ render: true });
  });

  it('puts off an element off the page, with no root to register with', () => {
    expect(renderGate(document.createElement('div'))).toEqual({ render: false, root: null });
  });

  it('puts off an element inside a closed root, and renders it once open', () => {
    const root = makeRoot();
    const el = document.createElement('div');
    root.append(el);
    expect(renderGate(el)).toEqual({ render: false, root });
    root.isOpen = true;
    expect(renderGate(el)).toEqual({ render: true });
  });

  it('finds the root across shadow roots', () => {
    const root = makeRoot();
    const host = document.createElement('div');
    root.attachShadow({ mode: 'open' }).append(host);
    const el = document.createElement('span');
    host.attachShadow({ mode: 'open' }).append(el);
    expect(renderGate(el)).toEqual({ render: false, root });
  });

  it('renders inside an open dialog, even with the root closed', () => {
    const root = makeRoot();
    const dialog = document.createElement('dialog');
    const el = document.createElement('div');
    dialog.append(el);
    root.append(dialog);
    expect(renderGate(el).render).toBe(false);
    dialog.setAttribute('open', '');
    expect(renderGate(el)).toEqual({ render: true });
  });

  it('renders an element that holds an open <fizz-dialog> in its shadow root', () => {
    // A dialog component: its <fizz-dialog> is below it, not above
    const root = makeRoot();
    const host = document.createElement('div');
    root.append(host);
    const fizzDialog = document.createElement('fizz-dialog') as HTMLElement & { isOpen: boolean };
    fizzDialog.isOpen = false;
    host.attachShadow({ mode: 'open' }).append(fizzDialog);
    expect(renderGate(host).render).toBe(false);
    fizzDialog.isOpen = true;
    expect(renderGate(host)).toEqual({ render: true });
  });
});

describe('ParaComponent with the render gate', () => {
  it('renders the first time even when hidden', async () => {
    const root = makeRoot();
    const el = document.createElement('test-gate-counter') as Counter;
    root.append(el);
    await el.updateComplete;
    expect(el.renders).toBe(1);
  });

  it('skips renders while hidden and catches up with every missed change', async () => {
    const root = makeRoot();
    const el = document.createElement('test-gate-counter') as Counter;
    root.append(el);
    await el.updateComplete;
    // Hidden: two changes, no renders, registered with the root once
    el.n = 1;
    await el.updateComplete;
    el.n = 2;
    el.requestUpdate();
    await el.updateComplete;
    expect(el.renders).toBe(1);
    expect(root.deferred.has(el)).toBe(true);
    // Opening: one render, told n changed, from its value at the last render
    root.isOpen = true;
    root.flush();
    await el.updateComplete;
    expect(el.renders).toBe(2);
    expect(el.lastChanged.get('n')).toBe(0);
    expect(el.n).toBe(2);
    // Nothing owed any more: the next change renders as usual
    el.n = 3;
    await el.updateComplete;
    expect(el.renders).toBe(3);
    expect(el.lastChanged.get('n')).toBe(2);
  });

  it('renders on reconnecting if a render was put off while off the page', async () => {
    const root = makeRoot();
    const el = document.createElement('test-gate-counter') as Counter;
    root.append(el);
    await el.updateComplete;
    root.isOpen = true;
    // Detached, as the Control Panel's tabs are while it's closed
    el.remove();
    el.n = 5;
    await el.updateComplete;
    expect(el.renders).toBe(1);
    root.append(el);
    await el.updateComplete;
    expect(el.renders).toBe(2);
    expect(el.lastChanged.get('n')).toBe(0);
  });
});
