// TOGGLE POPUP: the Control Panel's open/close toggle shows its hover popup,
// and removes it on leaving or clicking, whichever toggle button the tabs
// are showing (ParaControlPanel._toggleIn() and the bindings on <fizz-tabs>).
//
// Why: the listeners used to be added to the toggle button itself, found by
// polling every 100 ms (which never stopped for a panel removed before it
// rendered). But <fizz-tabs> replaces the button every time it opens or
// closes, and the re-adding after a click happened before the new button
// existed, so the new button had no listeners; opening the tabs by setting
// `tabs.open` (as the panel does) replaced it with nothing re-added (found
// in review, 2026-12-20). Now the events are caught on <fizz-tabs> and
// checked for having started on the toggle.
//
// How: a real chart with its Control Panel; pointer and click events sent
// from the toggle inside <fizz-tabs>' shadow DOM, before and after the
// tabs open and close both ways.
//
// 2026-12-21: <fizz-tabs> now keeps one toggle button for good (tabs.ts), so
// the two tests that showed the popup working on the replacement button now
// show that there is no replacement: the same button, still working, after a
// click and after `tabs.open` is set.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { LitElement } from 'lit';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';
import type { ParaControlPanel } from '../../../../lib/control_panel/control_panel';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** Every Lit element under `root`, inside shadow roots too. */
function litElements(root: Element | ShadowRoot): LitElement[] {
  const found: LitElement[] = [];
  for (const element of root.querySelectorAll('*')) {
    if (element instanceof LitElement) found.push(element);
    if (element.shadowRoot) found.push(...litElements(element.shadowRoot));
  }
  return found;
}

/** A chart on the page, settled, with popups on; its panel and tabs. */
async function chartWithPanel() {
  const chart = document.createElement('para-chart') as ParaChart;
  document.body.append(chart);
  for (let pass = 0; pass < 20; pass++) {
    const elements = [chart, ...litElements(chart.shadowRoot!)];
    if ((await Promise.all(elements.map(el => el.updateComplete))).every(Boolean)) break;
  }
  // Past the old code's 100 ms polling, so the comparison with it is fair
  await new Promise(resolve => setTimeout(resolve, 250));
  const panel = chart.shadowRoot!.querySelector('para-control-panel') as ParaControlPanel;
  const tabs = panel.shadowRoot!.querySelector('fizz-tabs') as LitElement & { open: boolean };
  const paraState = (panel as any)._paraState;
  paraState.updateConfig((draft: any) => { draft.chart.isShowPopups = true; });
  const addPopup = vi.spyOn(panel, 'addPopup').mockImplementation(() => {});
  const removePopup = vi.spyOn(panel.paraChart.paraView.paraState, 'removePopup').mockImplementation(() => {});
  return { panel, tabs, addPopup, removePopup };
}

const toggleOf = (tabs: LitElement) => tabs.shadowRoot!.querySelector('button.toggle') as HTMLButtonElement;
// As a browser does when the pointer enters or leaves an element: the
// bubbling over/out event and the non-bubbling enter/leave one (the old
// code listened for the second kind, the new for the first)
function enter(target: Element) {
  target.dispatchEvent(new Event('pointerover', { bubbles: true, composed: true }));
  target.dispatchEvent(new Event('pointerenter'));
}
function leave(target: Element) {
  target.dispatchEvent(new Event('pointerout', { bubbles: true, composed: true }));
  target.dispatchEvent(new Event('pointerleave'));
}

describe('the Control Panel toggle', () => {
  it('shows its popup on hover and removes it on leaving', async () => {
    const { tabs, addPopup, removePopup } = await chartWithPanel();
    const toggle = toggleOf(tabs);
    enter(toggle);
    expect(addPopup).toHaveBeenCalledTimes(1);
    expect(addPopup.mock.calls[0][1]).toBe(toggle);
    leave(toggle);
    expect(removePopup).toHaveBeenCalledTimes(1);
  });

  it('keeps the same button after a click, and still works', async () => {
    // Before: a click replaced the button, and the new one had no listeners
    const { panel, tabs, addPopup, removePopup } = await chartWithPanel();
    const first = toggleOf(tabs);
    first.click();
    await tabs.updateComplete;
    const second = toggleOf(tabs);
    expect(second).toBe(first);
    expect(removePopup).toHaveBeenCalledWith(panel.id);
    enter(second);
    expect(addPopup).toHaveBeenCalledTimes(1);
  });

  it('keeps the same button when the tabs are opened directly, as the panel does, and still works', async () => {
    // Before: setting `tabs.open` replaced the button, with nothing re-added
    const { tabs, addPopup } = await chartWithPanel();
    const first = toggleOf(tabs);
    tabs.open = !tabs.open;
    await tabs.updateComplete;
    const second = toggleOf(tabs);
    expect(second).toBe(first);
    enter(second);
    expect(addPopup).toHaveBeenCalledTimes(1);
  });

  it('ignores pointer events that start elsewhere in the panel', async () => {
    const { tabs, addPopup, removePopup } = await chartWithPanel();
    const other = tabs.shadowRoot!.querySelector('*:not(button.toggle)')!;
    enter(other);
    leave(other);
    expect(addPopup).not.toHaveBeenCalled();
    expect(removePopup).not.toHaveBeenCalled();
  });
});
