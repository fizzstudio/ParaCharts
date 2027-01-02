// VALUE AXIS GRIDLINES: they're drawn whether or not the axis has tick marks
// (TickStrip), and the comparison axis has none (chartTypeDefaults).
//
// Horizontal bar charts turn off the value axis's tick marks by default, and
// that took its gridlines away too, zero line and all.
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { HorizTickStrip, VertTickStrip } from '../../../../lib/view/axis/tick_strip';
import { HorizGridLine, VertGridLine } from '../../../../lib/view/axis/rule';
import { isGridlineDrawn } from '../../../../lib/view/axis/tick_indices';
import gdp from '../../../stories/stacked/gdp.json';

describe.each(['horiz', 'vert'] as const)('a value axis (%s)', orientation => {
  // From -1 to 3, with zero at the second label
  function setUp(isDrawTicks: boolean, position = orientation === 'horiz' ? 'south' : 'west') {
    const paraview: any = {
      requestUpdate: () => {}, registerView: () => {}, unregisterView: () => {},
      paraState: {
        config: {
          axis: { isTickHiddenWithLabel: true },
          grid: {
            isDrawHorizAxisOppositeLine: true, isDrawVertAxisOppositeLine: true,
            zeroLineEmphasis: 'inside', horizStrokeWidth: '1', vertStrokeWidth: '1',
          },
        },
      },
    };
    const settings: any = {
      position, labelOrder: orientation === 'horiz' ? 'westToEast' : 'southToNorth',
      ticks: { isDrawTicks, length: 5, offsetGap: 2, padding: 3, isOnDatapoint: false },
    };
    const options: any = {
      orientation, coord: 'y', length: 400, tickCount: 5, tickStep: 1,
      orthoAxisPosition: orientation === 'horiz' ? 'west' : 'south', zeroIndex: 1,
      isChartIntertick: orientation === 'horiz', isFacetIndep: false, isPrimary: true,
      restingIndices: () => null, nearLabels: () => new Map(),
    };
    const strip: any = orientation === 'horiz'
      ? new HorizTickStrip(paraview, settings, 1, options)
      : new VertTickStrip(paraview, settings, 1, options);
    strip._createTicks();
    strip.addRules(300);
    const isGridline = (rule: any) => rule instanceof HorizGridLine || rule instanceof VertGridLine;
    return {
      strip,
      ticks: strip.children.filter((rule: any) => !isGridline(rule)),
      gridlines: strip.children.filter(isGridline)
        .map(({ x, y, hidden, _isZero }: any) => ({ x, y, hidden, _isZero })),
    };
  }

  it('has the same gridlines with and without tick marks', () => {
    const [on, off] = [setUp(true), setUp(false)];
    expect([on.ticks.length, off.ticks.length]).toEqual([5, 0]);
    expect(off.gridlines).toHaveLength(5);
    expect(off.gridlines).toEqual(on.gridlines);
  });

  it('has them on the other side of the chart too', () => {
    const position = orientation === 'horiz' ? 'north' : 'east';
    expect(setUp(false, position).gridlines).toEqual(setUp(true, position).gridlines);
  });

  it('finds the gridline near the pointer without tick marks', () => {
    const { strip } = setUp(false);
    expect(strip.gridlineIdNear(101)).toBe(strip._gridLineId(1));
  });
});

// Which direction the comparison axis's gridlines go, which are off
it.each([
  ['bar', 'horiz'], ['column', 'vert'], ['lollipop', 'vert'], ['line', 'vert'], ['stepline', 'vert'],
])('%s charts have gridlines only for the value axis', async (type, comparison) => {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, {});
  const manifest = structuredClone(gdp) as any;
  manifest.jim.datasets[0].representation.subtype = type;
  await state.setManifest(manifest);
  const { horizStrokeWidth, vertStrokeWidth } = state.config.grid;
  expect({ horiz: isGridlineDrawn(horizStrokeWidth), vert: isGridlineDrawn(vertStrokeWidth) })
    .toEqual({ horiz: comparison !== 'horiz', vert: comparison !== 'vert' });
});
