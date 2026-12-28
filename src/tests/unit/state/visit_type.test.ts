// VISIT TYPE: each visit records what its points were visited as
// (ParaState.visitType), which popups and halos go by.
//
// Why: they went by the navigation cursor's type, but visiting points through
// the API leaves the cursor where it is.
import { describe, it, expect } from 'vitest';
import '../../../../lib/parachart/parachart';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';
import { NavMap } from '../../../../lib/view/layers/data/navigation';

const POINT = { seriesKey: 'north', datapointIndex: 1 } as any;

describe('visitType', () => {
  it("is the cursor's type when the cursor moves", async () => {
    const paraState = new ParaState(new GlobalState({}), {});
    const north = { length: 2 };
    const chart = {
      model: { atKey: () => north, atKeyAndIndex: (seriesKey: string, datapointIndex: number) => ({ seriesKey, datapointIndex }) },
      navRunDidStart: async () => {}, didNavToNode() {}, navRunDidEnd() {},
    };
    const navMap = new NavMap(paraState, chart as any);
    const layer = navMap.newLayer('series');
    const node = layer.newNode('series', { seriesKey: 'north' });
    layer.goToNode(node);
    expect(paraState.visitType).toBe('series');
    expect(paraState.visitedDatapoints.size).toBe(2);
  });

  it("is 'datapoint' for any other visit, even after the cursor's", () => {
    const paraState = new ParaState(new GlobalState({}), {});
    paraState.visit([POINT], 'series');
    paraState.visit([POINT]);
    expect(paraState.visitType).toBe('datapoint');
  });

  it("is 'datapoint' again once the visit is cleared", () => {
    const paraState = new ParaState(new GlobalState({}), {});
    paraState.visit([POINT], 'chord');
    paraState.clearVisited();
    expect(paraState.visitType).toBe('datapoint');
  });
});
