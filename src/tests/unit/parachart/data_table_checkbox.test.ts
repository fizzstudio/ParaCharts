// THE DATA TAB'S "DATA TABLE" CHECKBOX shows ParaChart.isDataTableVisible,
// a property of the chart, not state. The table can be shown or hidden
// without the tab (the D key, the table's own close button, ParaAPI), and
// the tab renders only for state it reads (ParaComponent.rendersOnStateReads),
// so ParaChart.willUpdate() renders the tab again when the property changes.
// Before 2026-12-21 the box caught up only when some unrelated state changed.
import { describe, it, expect, afterEach } from 'vitest';
import { LitElement } from 'lit';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';

/** Every Lit element under `root`, inside shadow roots too */
function litElements(root: Element | ShadowRoot): LitElement[] {
  const found: LitElement[] = [];
  for (const element of root.querySelectorAll('*')) {
    if (element instanceof LitElement) found.push(element);
    if (element.shadowRoot) found.push(...litElements(element.shadowRoot));
  }
  return found;
}

// Wait until nothing in the chart's tree is still updating
async function settle(chart: ParaChart) {
  for (let pass = 0; pass < 20; pass++) {
    const elements = [chart, ...litElements(chart.shadowRoot!)];
    const results = await Promise.all(elements.map(element => element.updateComplete));
    if (results.every(done => done)
      && [chart, ...litElements(chart.shadowRoot!)].length === elements.length) return;
  }
  throw new Error('the chart kept updating');
}

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe('the Data tab and isDataTableVisible', () => {
  it('renders the Data tab again when the chart shows or hides its table', async () => {
    const chart = document.createElement('para-chart') as ParaChart;
    document.body.append(chart);
    await settle(chart);
    const dataPanel = chart.controlPanel.dataPanel;
    let requests = 0;
    const requestUpdate = dataPanel.requestUpdate.bind(dataPanel);
    dataPanel.requestUpdate = ((...args: Parameters<typeof requestUpdate>) => {
      requests++;
      return requestUpdate(...args);
    }) as typeof dataPanel.requestUpdate;
    chart.isDataTableVisible = !chart.isDataTableVisible;
    await settle(chart);
    expect(requests).toBeGreaterThan(0);
    // Nothing else asks: setting it to the same value changes nothing
    requests = 0;
    chart.isDataTableVisible = chart.isDataTableVisible;
    await settle(chart);
    expect(requests).toBe(0);
  });
});
