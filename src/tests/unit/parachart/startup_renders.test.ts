// STARTUP RENDERS: when a chart is put on the page, each of its components
// (the chart, its view, the Control Panel, every tab, and every dialog)
// renders once, not twice.
//
// Why: three causes of double renders were found and fixed in December
// 2026, each from state changed while a component was still rendering,
// which Lit reports as "scheduled an update after an update completed":
//   - dialogs inserted their setting controls as they were attached, during
//     their tab's render, and every tab and dialog re-rendered for each one
//     (now registered beforehand: SettingControlContainer explains);
//   - <para-view> applied the reader's saved preferences as it was
//     attached, during the chart's render (now the chart applies them first:
//     ParaChart._startPreferences());
//   - each settings container could add a second state listener.
// This test is the guard for all of them, and for new ones: it counts every
// Lit element's renders, so a change that brings a double render back fails
// here, naming the element, instead of showing up only as a console warning
// in Storybook. It's also the performance measure: the count is the work.
//
// How: count calls to update() (where Lit renders) on every Lit element,
// put a real <para-chart> on the page (no data loaded: the startup the
// Control Panel and dialogs go through on every page), wait until every
// element in the tree has finished updating, and check each rendered once.
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { LitElement } from 'lit';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';

const USER_PREFS_KEY = 'paracharts:preferences:v1';

// Renders per element, counted by a wrapper around LitElement's update()
// (every Lit element's render goes through it, overridden or not, since an
// override calls super.update())
let renders = new Map<LitElement, number>();
const litUpdate = (LitElement.prototype as any).update;

beforeEach(() => {
  renders = new Map();
  (LitElement.prototype as any).update = function (this: LitElement, changed: unknown) {
    renders.set(this, (renders.get(this) ?? 0) + 1);
    return litUpdate.call(this, changed);
  };
});

afterEach(() => {
  (LitElement.prototype as any).update = litUpdate;
  document.body.replaceChildren();
  localStorage.clear();
});

/** Every Lit element under `root`, inside shadow roots too. */
function litElements(root: Element | ShadowRoot): LitElement[] {
  const found: LitElement[] = [];
  for (const element of root.querySelectorAll('*')) {
    if (element instanceof LitElement) {
      found.push(element);
    }
    if (element.shadowRoot) {
      found.push(...litElements(element.shadowRoot));
    }
  }
  return found;
}

/**
 * Wait until nothing in the chart's tree is still updating: each element's
 * updateComplete, again until a pass finds no new elements and none
 * pending (an element's render can create more elements).
 */
async function settle(chart: ParaChart) {
  for (let pass = 0; pass < 20; pass++) {
    const elements = [chart, ...litElements(chart.shadowRoot!)];
    const results = await Promise.all(elements.map(element => element.updateComplete));
    const after = [chart, ...litElements(chart.shadowRoot!)];
    if (results.every(done => done) && after.length === elements.length) {
      return elements;
    }
  }
  throw new Error('the chart kept updating');
}

/** Put a chart on the page; return each rendered element's tag and count. */
async function startupRenders() {
  const chart = document.createElement('para-chart') as ParaChart;
  document.body.append(chart);
  const elements = await settle(chart);
  return elements
    .filter(element => renders.has(element))
    .map(element => ({ tag: element.localName, renders: renders.get(element)! }));
}

describe('a chart put on the page', () => {
  it('renders each of its components once', async () => {
    const counts = await startupRenders();
    // The guard on the test itself: the whole Control Panel was there
    const tags = new Set(counts.map(count => count.tag));
    expect(tags).toContain('para-chart');
    expect(tags).toContain('para-view');
    expect(tags).toContain('para-control-panel');
    expect(tags).toContain('para-chart-panel');
    expect(tags).toContain('para-dyslexia-dialog');
    // Each one that rendered more than once, by tag (the failure names them)
    expect(counts.filter(count => count.renders > 1)).toEqual([]);
  });

  it('renders each of its components once with saved preferences', async () => {
    // Applying them used to make the chart render a second time
    localStorage.setItem(USER_PREFS_KEY, JSON.stringify({ theme: 'dark', contrast: 'higher' }));
    const counts = await startupRenders();
    expect(counts.filter(count => count.renders > 1)).toEqual([]);
  });
});
