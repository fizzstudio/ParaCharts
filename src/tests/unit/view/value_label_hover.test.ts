// VALUE LABELS ON HOVER: with axis.valueLabels, a hidden label appears, with
// its gridline and tick mark, while the pointer is near its gridline or over
// its place on the axis.
//
// How: the real ParaView.updatePlotGridlineHover(), Axis.gridlineIdAt(), and
// VertTickStrip, on stand-ins for what they're drawn in. The labels follow the
// same ids (isLabelHidden(), in value_labels.test.ts).
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { ParaView } from '../../../../lib/paraview/paraview';
import { Axis } from '../../../../lib/view/axis/axis';
import { VertTickStrip } from '../../../../lib/view/axis/tick_strip';
import { makeDatapointId, ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';

/**
 * A plot of 300 by 400, with a vertical value axis on its left: 20 of title,
 * then 35 of labels, then 5 of tick marks. Its five labels are 100 apart, and
 * those at rest are the lowest, the middle, and the highest.
 */
function setUp({ gridlines = '1', isPrimary = true, resting = [0, 2, 4] as number[] | null } = {}) {
  const paraState = new ParaState(new GlobalState({}), { 'grid.horizStrokeWidth': gridlines });
  const near = new Map<number, number>();
  const context: any = {
    requestUpdate: () => {}, registerView: () => {}, unregisterView: () => {}, paraState,
  };
  const strip: any = new VertTickStrip(context, {
    position: 'west', labelOrder: 'southToNorth',
    ticks: { isDrawTicks: true, length: 5, offsetGap: 0, padding: 0, isOnDatapoint: false },
  } as any, 1, {
    orientation: 'vert', coord: 'y', length: 400, tickCount: 5, tickStep: 1, orthoAxisPosition: 'south',
    zeroIndex: 0, isChartIntertick: false, isFacetIndep: false, isPrimary,
    resting: resting && { indices: resting, zeroIndex: -1 }, nearLabels: () => near,
  } as any);
  strip._createTicks();
  const axis = Object.create(Axis.prototype, {
    orientation: { value: 'vert' }, _tickStrip: { value: strip },
    _tickLabelTiers: { value: [{ paddedWidth: 35 }] },
    x: { value: 0 }, width: { value: 60 },
  });
  const view = Object.create(ParaView.prototype, {
    _paraState: { value: paraState },
    _documentView: { value: { chartLayers: { x: 60, y: 0, width: 300, height: 400 }, vertAxis: axis } },
    _plotHoveredGridlines: { value: [], writable: true },
  });
  strip.addRules(300);
  const shown = (rules: any[]) => rules.filter(rule => rule.opacityNow > 0).map(rule => rule.y);
  return {
    paraState, strip, near,
    /** Move the pointer there, and get the y values of the tick marks and gridlines that show */
    moveTo(point: { x: number, y: number } | null) {
      view.updatePlotGridlineHover(point);
      const ticks = shown(strip.children.slice(0, 5));
      const lines = shown(strip.children.slice(5));
      expect(ticks).toEqual(lines);
      return lines;
    },
  };
}

const AT_REST = [0, 200, 400];

describe('a hidden label', () => {
  it('appears near its gridline, and goes away from it', () => {
    const { moveTo } = setUp();
    expect(moveTo({ x: 150, y: 50 })).toEqual(AT_REST);
    expect(moveTo({ x: 150, y: 103 })).toEqual([0, 100, 200, 400]);
    expect(moveTo({ x: 150, y: 150 })).toEqual(AT_REST);
  });

  it('appears over its place on the axis, where the nearest one always does', () => {
    const { moveTo } = setUp();
    expect(moveTo({ x: -20, y: 130 })).toEqual([0, 100, 200, 400]);
    expect(moveTo({ x: -20, y: 290 })).toEqual([0, 200, 300, 400]);
  });

  it('stays as the pointer goes from its gridline to the axis', () => {
    const { moveTo } = setUp();
    expect(moveTo({ x: 2, y: 100 })).toEqual([0, 100, 200, 400]);
    expect(moveTo({ x: -2, y: 100 })).toEqual([0, 100, 200, 400]);
  });

  it("doesn't appear over the axis's title, or outside the chart", () => {
    const { moveTo } = setUp();
    moveTo({ x: -20, y: 100 });
    expect(moveTo({ x: -50, y: 100 })).toEqual(AT_REST);
    moveTo({ x: -20, y: 100 });
    expect(moveTo(null)).toEqual(AT_REST);
  });

  it('appears only from the axis when gridlines are off', () => {
    const { paraState, moveTo } = setUp({ gridlines: '0' });
    moveTo({ x: 150, y: 100 });
    expect(paraState.hoveredGridlines).toEqual([]);
    moveTo({ x: -20, y: 100 });
    expect(paraState.hoveredGridlines).toEqual(['gridline-y-1']);
  });
});

describe('a label near a datapoint', () => {
  it('has its gridline and tick mark, as faint as it is, until it is hovered', () => {
    const { strip, near, moveTo } = setUp();
    near.set(3, 0.7);
    expect(moveTo({ x: 150, y: 50 })).toEqual([0, 100, 200, 400]);
    const at100 = () => strip.children.filter((rule: any) => rule.y === 100).map((rule: any) => rule.opacityNow);
    expect(at100()).toEqual([0.7, 0.7]);
    moveTo({ x: 150, y: 100 });
    expect(at100()).toEqual([1, 1]);
  });
});

describe('with every label shown', () => {
  it('nothing is hovered, as before, unless the hover width differs', () => {
    const { paraState, moveTo } = setUp({ resting: null });
    moveTo({ x: 150, y: 100 });
    moveTo({ x: -20, y: 100 });
    expect(paraState.hoveredGridlines).toEqual([]);
    const wider = setUp({ resting: null, gridlines: '1 3' });
    wider.moveTo({ x: 150, y: 100 });
    expect(wider.paraState.hoveredGridlines).toEqual(['gridline-y-1']);
  });
});

describe('a label and its gridline', () => {
  it('match, though they count from opposite ends', () => {
    const { strip } = setUp();
    expect(strip.gridlineIdOfLabel(3)).toBe(strip.gridlineIdOfNearestLabel(100));
  });

  it("aren't mixed up with a combo chart's second axis", () => {
    const [first, second] = [setUp(), setUp({ isPrimary: false })];
    expect(first.strip.gridlineIdOfLabel(3)).not.toBe(second.strip.gridlineIdOfLabel(3));
  });
});

describe('the datapoint that the pointer is on', () => {
  function point(config: Record<string, string | boolean>) {
    const paraState = new ParaState(new GlobalState({}), config);
    const found = { datapoint: { seriesKey: 'north', datapointIndex: 2 } };
    const pointedDatapoints = (view: typeof found | null) => view ? [view.datapoint] : [];
    const view = Object.create(ParaView.prototype, {
      _paraState: { value: paraState },
      _documentView: { value: { chartLayers: { dataLayer: { pointedDatapoints } } } },
    });
    return { paraState, view, found };
  }

  it('is kept until the pointer leaves it, or the chart', () => {
    const { paraState, view, found } = point({ 'axis.valueLabels': 'ends', 'axis.isLabelShownNearDatapoint': true });
    view.updateHoveredDatapoints(() => found);
    expect(paraState.hoveredDatapoints).toEqual([makeDatapointId('north', 2)]);
    view.updateHoveredDatapoints(() => null);
    expect(paraState.hoveredDatapoints).toEqual([]);
    view.updateHoveredDatapoints(() => found);
    view.updateHoveredDatapoints(null);
    expect(paraState.hoveredDatapoints).toEqual([]);
  });

  it("isn't looked for unless its labels can show", () => {
    for (const config of [{ 'axis.valueLabels': 'ends' }, { 'axis.isLabelShownNearDatapoint': true }]) {
      const { paraState, view, found } = point(config);
      view.updateHoveredDatapoints(() => found);
      expect(paraState.hoveredDatapoints).toEqual([]);
    }
  });
});
