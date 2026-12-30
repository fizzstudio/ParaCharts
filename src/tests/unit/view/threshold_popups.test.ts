// WHAT A POINT'S POPUP SAYS ABOUT THRESHOLDS (DatapointView.addDatapointPopup())
//
// Why: in a stacked chart, a popup said which side of a threshold a segment's
// own value was on, not where the segment is drawn.
//
// How: the real method, on a stand-in for a point. Only the popup's text is kept.
import { describe, expect, it, vi } from 'vitest';
// First: the chart types and the state import each other
import { GlobalState } from '../../../../lib/state';
import { DatapointView } from '../../../../lib/view/data/datapoint';

const texts = vi.hoisted((): string[] => []);
vi.mock('../../../../lib/view/popup', async original => ({
  ...await original<object>(),
  Popup: class { constructor(_paraview: unknown, { text }: { text: string }) { texts.push(text); } },
}));

function popupFor(areValuesOnAxis: boolean, value = 40) {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  const { paraState } = globalState;
  Object.defineProperties(paraState, { model: { value: { multi: false } }, type: { value: 'column' } });
  paraState.thresholds.push(
    { orientation: 'horiz', align: 32, text: 'Target' } as any,
    { orientation: 'vert', align: 2023, clipWidth: 50, text: 'Launch' } as any);
  vi.spyOn(paraState.popupStore, 'add').mockImplementation(() => {});
  const point = Object.create(DatapointView.prototype, {
    paraview: { value: { paraState } }, chart: { value: { chartInfo: { areValuesOnAxis, datapointText: () => 'Point.' } } },
    datapoint: { value: { facetValueAsNumber: () => value } }, seriesKey: { value: 'a' }, index: { value: 0 }, id: { value: 'a-0' },
    x: { value: 100 }, y: { value: 0 }, width: { value: 10 }, height: { value: 10 }, colorIndex: { value: 0 },
  });
  point.addDatapointPopup();
  return texts.at(-1);
}

describe("a point's popup", () => {
  it('says which side of each threshold it is on', () => {
    expect(popupFor(true)).toBe('Point. Above the Target threshold. Right of the Launch threshold.');
    expect(popupFor(true, 20)).toBe('Point. Below the Target threshold. Right of the Launch threshold.');
  });

  it("doesn't say above or below where values aren't drawn at their places, such as in a stacked chart", () => {
    expect(popupFor(false)).toBe('Point. Right of the Launch threshold.');
  });
});
