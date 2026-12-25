// CLICKS ON THE CHART: a click on a datapoint selects it, and one anywhere
// else deselects everything, unless Shift is down.
//
// Why: Shift+click adds to the selection, but one that just missed a point
// cleared it. That's easy to do in Minimal mode, whose symbols are small.
//
// How: the real PointerEventManager, on a stand-in for the chart that records
// what it's told to do.
import { describe, it, expect, vi } from 'vitest';
import { PointerEventManager } from '../../../../lib/paraview/pointermanager';

/** Click the backdrop, a tick label, or a datapoint */
function click(on: 'backdrop' | 'label' | 'datapoint', shiftKey: boolean) {
  const frame = {};
  const datapoint = { id: 'north-1-sym' };
  const targets = {
    backdrop: frame,
    label: { closest: () => null },
    datapoint: { closest: (selector: string) => selector === '[role="datapoint"]' ? datapoint : null },
  };
  const chartInfo = { didClickBackground: vi.fn(), pointerClick: vi.fn() };
  const view = { datasetIndex: 0, seriesKey: 'north', index: 1 };
  const manager = new PointerEventManager({
    frame,
    paraState: { chartInfo, config: { ui: { isTourGuideEnabled: false } } },
    documentView: { chartLayers: { dataLayer: { datapointViewForId: () => view } } },
  } as any);
  manager.handleClick({ target: targets[on], shiftKey, detail: 1 } as any);
  return chartInfo;
}

describe('a click that misses the datapoints', () => {
  it.each(['backdrop', 'label'] as const)('deselects everything, on the %s', on => {
    expect(click(on, false).didClickBackground).toHaveBeenCalledOnce();
  });

  it.each(['backdrop', 'label'] as const)('does nothing with Shift down, on the %s', on => {
    const { didClickBackground, pointerClick } = click(on, true);
    expect(didClickBackground).not.toHaveBeenCalled();
    expect(pointerClick).not.toHaveBeenCalled();
  });
});

describe('a click on a datapoint', () => {
  it.each([false, true])('selects it, with Shift down: %s', shiftKey => {
    const { didClickBackground, pointerClick } = click('datapoint', shiftKey);
    expect(pointerClick).toHaveBeenCalledExactlyOnceWith(0, 'north', 1, shiftKey);
    expect(didClickBackground).not.toHaveBeenCalled();
  });
});
