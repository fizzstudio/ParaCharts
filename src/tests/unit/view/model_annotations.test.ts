// MODEL ANNOTATIONS: a chart selects its annotations once per dataset, and
// rebuilds leave the reader's deselections alone
// (setUpModelAnnotations() in lib/view/layers/annotation/annotation_layer.ts).
//
// Why: this set-up used to be a 'dataLayerSet' page-notice listener in each
// annotation layer. 'dataLayerSet' is posted on every document view build
// (a chart type change, adding an annotation, and so on), from any chart on
// the page, and each time the listener added every annotation's ID to the
// selection, twice (once per layer kind). So an annotation the reader had
// deselected came back with the next rebuild of any chart, and IDs piled up
// as duplicates (found in review, 2026-12-20). Now DocumentView runs it once
// per build for its own chart, and the selection happens once per model.
//
// How: call it against a small stand-in for the chart (its ParaView) with
// what the set-up reads and writes, as DocumentView does on each build.
import { describe, it, expect, vi } from 'vitest';
import { setUpModelAnnotations } from '../../../../lib/view/layers/annotation/annotation_layer';

/** A model with these annotation IDs, and no thresholds or arrows. */
function model(ids: string[]) {
  return {
    annotations: ids.map(id => ({ id, type: 'datapoint-annotation' })),
    allThresholdAnnotations: [],
    allArrowAnnotations: [],
  };
}

/** A stand-in for a chart, with a model of these annotation IDs. */
function chart(ids: string[]) {
  return {
    paraState: {
      model: model(ids) as ReturnType<typeof model> | null,
      _selectedAnnotations: [] as string[],
      clearThresholds: vi.fn(),
      clearArrows: vi.fn(),
      thresholds: [],
      arrows: [],
    },
  };
}

// One document view build, as DocumentView calls it
const build = (c: ReturnType<typeof chart>) => setUpModelAnnotations(c as any);

describe('setUpModelAnnotations', () => {
  it("selects the chart's annotations on its first build", () => {
    const c = chart(['a', 'b']);
    build(c);
    expect(c.paraState._selectedAnnotations).toEqual(['a', 'b']);
  });

  it('leaves a deselected annotation deselected when the chart rebuilds', () => {
    // Before: the next rebuild (a chart type change, adding an annotation)
    // selected it again
    const c = chart(['a', 'b']);
    build(c);
    c.paraState._selectedAnnotations = ['b']; // the reader deselects 'a'
    build(c);
    build(c);
    expect(c.paraState._selectedAnnotations).toEqual(['b']);
  });

  it('adds no duplicates of annotations already selected', () => {
    // Before: every build pushed every ID again, twice
    const c = chart(['a', 'b']);
    c.paraState._selectedAnnotations = ['a'];
    build(c);
    expect(c.paraState._selectedAnnotations).toEqual(['a', 'b']);
  });

  it('selects the annotations of new data (a new model)', () => {
    const c = chart(['a']);
    build(c);
    c.paraState._selectedAnnotations = [];
    c.paraState.model = model(['x', 'y']);
    build(c);
    expect(c.paraState._selectedAnnotations).toEqual(['x', 'y']);
  });

  it('still makes the thresholds and arrows again on every build', () => {
    // They're drawn from the plot's current size, so they're rebuilt each time
    const c = chart(['a']);
    build(c);
    build(c);
    expect(c.paraState.clearThresholds).toHaveBeenCalledTimes(2);
    expect(c.paraState.clearArrows).toHaveBeenCalledTimes(2);
  });

  it('does nothing before the chart has data', () => {
    const c = chart([]);
    c.paraState.model = null;
    build(c);
    expect(c.paraState.clearThresholds).not.toHaveBeenCalled();
  });
});
