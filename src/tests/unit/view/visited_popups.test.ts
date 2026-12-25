// VISITED POINTS' POPUPS: a visited point gets its keyboard popup, or its
// crosshair, wherever the chart's cursor is.
//
// Why: visiting a point through the API (as a press on a SparkBraille cell
// does) leaves the cursor where it is. At the top level the cursor has no
// points, and the popup code looked for the chart on the cursor's first point,
// so every redraw failed. It showed in Minimal mode, which turns on popups for
// keyboard focus.
//
// How: PopupLayer.addPopups() on a stand-in for the layer, with a real
// ParaState and what else the step reads.
import { describe, it, expect, vi } from 'vitest';
import '../../../../lib/parachart/parachart';
import { PopupLayer } from '../../../../lib/view/layers/popup_layer';
import { PlanePlotView } from '../../../../lib/view/layers/data/chart_type/plane_plot_view';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';

/**
 * Draw popups with one point visited, and the cursor at the top level or on
 * this node
 */
function drawWithVisitedPoint(
  isCrosshairShown: boolean, cursor: { type: string, datapoints: any[] } = { type: 'top', datapoints: [] }
) {
  const paraState = new ParaState(new GlobalState({}), {});
  paraState.updateConfig(draft => {
    draft.chart.isShowPopups = true;
    draft.popup.activation = 'onFocus';
    draft.crosshair.isShown = isCrosshairShown;
  });
  paraState.visit([{ seriesKey: 'north', datapointIndex: 1 } as any]);

  const makeCrosshairsLocked = vi.fn();
  const chart = Object.create(PlanePlotView.prototype, {
    makeCrosshairsLocked: { value: makeCrosshairsLocked }
  });
  const view = { id: 'north-1', seriesKey: 'north', index: 1, x: 10, y: 10, chart, addDatapointPopup: vi.fn() };
  const dataLayer = {
    chartInfo: { navMap: { cursor } },
    datapointView: (seriesKey: string, index: number) =>
      seriesKey === view.seriesKey && index === view.index ? view : undefined,
  };
  // The popups for the whole chord, sequence, or series
  const groupPopups = vi.fn(() => []);
  const layer = Object.create(PopupLayer.prototype, {
    type: { value: 'foreground' },
    paraview: { value: { paraState, documentView: { chartLayers: { dataLayer } } } },
    _parent: { value: { dataLayer } },
    addGroup: { value: () => {} },
    group: { value: () => ({ clearChildren() {}, append() {} }) },
    addChordPopups: { value: groupPopups },
    addSequencePopups: { value: groupPopups },
    addSeriesPopups: { value: groupPopups },
  });
  layer.addPopups();
  return { view, makeCrosshairsLocked, groupPopups };
}

describe('a visited point, with the cursor at the top level', () => {
  it('gets its popup', () => {
    const { view, makeCrosshairsLocked } = drawWithVisitedPoint(false);
    expect(view.addDatapointPopup).toHaveBeenCalledOnce();
    expect(makeCrosshairsLocked).not.toHaveBeenCalled();
  });

  it('gets its crosshair when crosshairs are on', () => {
    const { view, makeCrosshairsLocked } = drawWithVisitedPoint(true);
    expect(makeCrosshairsLocked).toHaveBeenCalledOnce();
    expect(makeCrosshairsLocked.mock.calls[0][0]).toEqual([view]);
  });
});

describe('a visited point, with the cursor on a group of points', () => {
  const visited = { seriesKey: 'north', datapointIndex: 1 };
  const other = { seriesKey: 'north', datapointIndex: 2 };

  it.each(['chord', 'sequence', 'series'])("gets its popup, not the cursor's %s's", type => {
    const { view, groupPopups } = drawWithVisitedPoint(false, { type, datapoints: [visited, other] });
    expect(view.addDatapointPopup).toHaveBeenCalledOnce();
    expect(groupPopups).not.toHaveBeenCalled();
  });

  it.each(['chord', 'sequence', 'series'])("leaves the %s's popup when its points are the visited ones", type => {
    const { view, groupPopups } = drawWithVisitedPoint(false, { type, datapoints: [visited] });
    expect(groupPopups).toHaveBeenCalledOnce();
    expect(view.addDatapointPopup).not.toHaveBeenCalled();
  });
});
