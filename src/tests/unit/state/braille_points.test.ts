// BRAILLE POINTS: a press on a SparkBraille cell highlights the cell's points
// and reads their values, without moving the chart's cursor.
import { describe, it, expect, vi } from 'vitest';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';

/** A chart's state with one series of three points and the reader's own note */
function chartState() {
  const state = new ParaState(new GlobalState({}), {});
  const points = [10, 20, 30].map((value, datapointIndex) =>
    ({ value, datapointIndex, seriesKey: 'North' }));
  const annotations = [{ id: 'note' }];
  (state as any)._model = {
    annotations,
    atKeyAndIndex: (_key: string, index: number) => points[index],
    removeAnnotation: (id: string) => {
      annotations.splice(annotations.findIndex(a => a.id === id), 1);
    },
  };
  vi.spyOn(state, 'chartInfo', 'get').mockReturnValue(
    { summarizer: { getDatapointSummary: (point: any) => `value ${point.value}` } } as any);
  vi.spyOn(state, 'highlightDatapoint').mockImplementation((_key, index) => {
    annotations.push({ id: `highlight ${index}` });
    return `highlight ${index}`;
  });
  return { state, points, ids: () => annotations.map(a => a.id) };
}

describe('readBraillePoints', () => {
  it('highlights and announces every point in the cell, and visits none', () => {
    const { state, ids } = chartState();
    state.readBraillePoints('North', [0, 1]);
    expect(ids()).toEqual(['note', 'highlight 0', 'highlight 1']);
    expect(state.announcement.text).toMatch(/value 10\b[^]*value 20\b/);
    expect(state.visitedDatapoints.size).toBe(0);
  });

  it('replaces the last press, and leaves other annotations alone', () => {
    const { state, ids } = chartState();
    state.readBraillePoints('North', [0]);
    state.readBraillePoints('North', [2]);
    expect(ids()).toEqual(['note', 'highlight 2']);
  });

  it("clears the highlight when the chart's cursor moves", () => {
    const { state, points, ids } = chartState();
    state.readBraillePoints('North', [0]);
    state.visit([points[1] as any]);
    expect(ids()).toEqual(['note']);
  });

  it('removes nothing else if the highlight was already cleared, as by Escape', () => {
    const { state, points } = chartState();
    state.readBraillePoints('North', [0]);
    const model = state.model as any;
    model.removeAnnotation('highlight 0');
    const remove = vi.spyOn(model, 'removeAnnotation');
    state.visit([points[1] as any]);
    expect(remove).not.toHaveBeenCalled();
  });

  it('does nothing for a point the chart no longer has', () => {
    const { state, ids } = chartState();
    state.readBraillePoints('North', [9]);
    expect(ids()).toEqual(['note']);
  });
});
