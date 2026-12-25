// VISITED POINTS' POPUPS: a visited point gets its keyboard popup, or its
// crosshair, wherever the chart's cursor is.
//
// Why: visiting a point through the API (as a press on a SparkBraille cell
// does) leaves the cursor where it is. The popup code went by the cursor, so
// with the cursor at the top level, which has no points, every redraw failed,
// and with it on a series, the series' popup showed instead of the point's.
// Each visit now records what the points were visited as (ParaState.visitType).
//
// How: PopupLayer.addPopups() on a stand-in for the layer, with a real
// ParaState and what else the step reads.
import { describe, it, expect, vi } from 'vitest';
import '../../../../lib/parachart/parachart';
import { PopupLayer } from '../../../../lib/view/layers/popup_layer';
import { PlanePlotView } from '../../../../lib/view/layers/data/chart_type/plane_plot_view';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';

type VisitType = ParaState['visitType'];

/**
 * Draw popups with the cursor on a node of this type, which visits its point,
 * and then, unless `isCursorVisit`, the point visited on its own
 */
function drawWithVisitedPoint(isCrosshairShown: boolean, cursorType: VisitType = 'top', isCursorVisit = false) {
  const paraState = new ParaState(new GlobalState({}), {});
  paraState.updateConfig(draft => {
    draft.chart.isShowPopups = true;
    draft.popup.activation = 'onFocus';
    draft.crosshair.isShown = isCrosshairShown;
  });
  const point = { seriesKey: 'north', datapointIndex: 1 } as any;
  const cursor = { type: cursorType, datapoints: cursorType === 'top' ? [] : [point] };
  // As NavMap.visitDatapoints() does
  paraState.visit(cursor.datapoints, cursor.type);
  if (!isCursorVisit) paraState.visit([point]);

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
  const GROUPS: VisitType[] = ['chord', 'sequence', 'series'];

  it.each(GROUPS)("gets its popup, not the cursor's %s's", type => {
    const { view, groupPopups } = drawWithVisitedPoint(false, type);
    expect(view.addDatapointPopup).toHaveBeenCalledOnce();
    expect(groupPopups).not.toHaveBeenCalled();
  });

  it.each(GROUPS)("gives way to the %s's popup when the cursor visits it", type => {
    const { view, groupPopups } = drawWithVisitedPoint(false, type, true);
    expect(groupPopups).toHaveBeenCalledOnce();
    expect(view.addDatapointPopup).not.toHaveBeenCalled();
  });
});
