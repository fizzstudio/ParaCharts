// SINGLE RENDER: a chart renders once when it is put on the page, even with
// saved preferences, not once with the defaults and again with the reader's
// preferences.
//
// Why: Lit warned "Element para-chart scheduled an update ... after an
// update completed" on every Storybook story. Lit marks an element updated
// just before it creates and attaches the children in its template, so
// anything a child does on being attached that changes the chart's state
// asks the chart to render a second time. <para-view>, attached in the
// chart's first render, made the saved-preferences manager there and
// applied the reader's saved preferences, changing the config the chart
// had just rendered with.
//
// How: put a real <para-chart> on the page with a saved preference (dark
// theme), count its updates, and record the stack of any update request
// that arrives while it is updating, so a failure says where it came from.
import { describe, it, expect, afterEach, vi } from 'vitest';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';

const USER_PREFS_KEY = 'paracharts:preferences:v1';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  vi.restoreAllMocks();
});

/**
 * Put a chart on the page and let it settle. Returns how many times it
 * updated, and the stacks of the update requests made while it was
 * updating (each one causes another update).
 */
async function attachChart() {
  const chart = document.createElement('para-chart') as ParaChart;
  let updates = 0;
  let isUpdating = false;
  const lateRequests: string[] = [];
  // update() is where Lit renders and attaches the children; a request made
  // inside it, after Lit has marked the chart updated, is the warning's cause
  const update = (chart as any).update.bind(chart);
  (chart as any).update = (changed: unknown) => {
    updates++;
    isUpdating = true;
    try {
      update(changed);
    } finally {
      isUpdating = false;
    }
  };
  const requestUpdate = chart.requestUpdate.bind(chart);
  chart.requestUpdate = ((...args: Parameters<typeof requestUpdate>) => {
    if (isUpdating) {
      // Deep enough to reach the child's connectedCallback(); the default
      // 10 frames stop inside the state library
      const limit = Error.stackTraceLimit;
      Error.stackTraceLimit = 40;
      lateRequests.push(new Error('update requested during update').stack ?? '');
      Error.stackTraceLimit = limit;
    }
    return requestUpdate(...args);
  }) as typeof chart.requestUpdate;
  document.body.append(chart);
  // updateComplete is false while another update is pending
  while (!(await chart.updateComplete)) {
    // wait for it
  }
  return { chart, updates, lateRequests };
}

describe('para-chart', () => {
  it('renders once when attached, with no saved preferences', async () => {
    const { updates, lateRequests } = await attachChart();
    expect(lateRequests).toEqual([]);
    expect(updates).toBe(1);
  });

  it('renders once when attached, with saved preferences, and already with them', async () => {
    localStorage.setItem(USER_PREFS_KEY, JSON.stringify({ theme: 'dark' }));
    const { chart, updates, lateRequests } = await attachChart();
    // The stacks, if any, name what asked for the second render
    expect(lateRequests).toEqual([]);
    expect(updates).toBe(1);
    // And the saved preference was applied
    expect((chart as any)._paraState.config.color.themeMode).toBe('dark');
  });
});
