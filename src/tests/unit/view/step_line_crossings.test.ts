// CROSSINGS ON STEP LINE CHARTS: where two series cross is at a datapoint's
// jump, for its mark and crosshair, the shading after it, and the Annotations
// list. ChartSignal finds where straight lines would cross, which is usually
// between two datapoints, where the values drawn are different.
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { type PlaneModel } from '@fizz/chartsignal-internal';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { AnnotationPanel } from '../../../../lib/control_panel/tab_panels/annotation';
import { AnnotationLayer } from '../../../../lib/view/layers/annotation/annotation_layer';
import { HighlightsLayer } from '../../../../lib/view/layers/highlights_layer';
import { LinePlotView } from '../../../../lib/view/layers/data/chart_type/line_plot_view';
import { StepLinePlotView } from '../../../../lib/view/layers/data/chart_type/step_line_plot_view';
import { ComboPlotView } from '../../../../lib/view/layers/data/chart_type/combo_plot_view';
import { stepCorners } from '../../../../lib/view/step_line';

const WIDTH = 200;
const HEIGHT = 100;
type Type = 'line' | 'stepline';

/** A loaded chart, and a plot view with its datapoints placed but nothing drawn */
async function load(type: Type, a: number[], b: number[]) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, {});
  const facet = (label: string, variableType: string, measure: string, orientation: string) =>
    ({ label, variableType, measure, displayType: { type: 'axis', orientation } });
  await state.setManifest({
    jim: {
      version: '1.0.0',
      datasets: [{
        representation: { type: 'chart', subtype: type },
        title: 'Test',
        facets: {
          x: { ...facet('X', 'independent', 'interval', 'horizontal'), datatype: 'number' },
          y: { ...facet('Y', 'dependent', 'ratio', 'vertical'), datatype: 'number' },
        },
        series: Object.entries({ a, b }).map(([key, ys]) => ({
          key, records: ys.map((y, i) => ({ x: String(1960 + i * 10), y: String(y) })),
        })),
        data: { source: 'inline' },
      }],
    },
  } as any);
  const model = state.model as PlaneModel;
  const { start, end } = (state.chartInfo as any).yRangeInfo.interval;
  const yOf = (value: number) => HEIGHT - (value - start) / (end - start) * HEIGHT;
  const seriesViews = model.series.map(series => ({
    seriesKey: series.key,
    children: series.datapoints.map((dp, index) => ({
      index, x: index * WIDTH / (a.length - 1), y: yOf(dp.facetValueAsNumber('y')!),
    })),
  }));
  const crosshairs: { x: number, y: number }[] = [];
  const view = Object.create((type === 'line' ? LinePlotView : StepLinePlotView).prototype, {
    paraview: { value: { paraState: state } },
    chartInfo: { value: state.chartInfo },
    parent: { value: { logicalWidth: WIDTH, logicalHeight: HEIGHT } },
    width: { value: WIDTH }, height: { value: HEIGHT },
    datapointViews: { value: seriesViews.flatMap(series => series.children) },
    chartLandingView: { value: { getSeriesView: (key: string) => seriesViews.find(s => s.seriesKey === key) } },
    makeCrosshairsAtPixelsCoords: { value: (x: number, y: number) => crosshairs.push({ x, y }) },
  });
  const paraview = {
    paraState: state, documentView: { chartLayers: { dataLayer: view } },
    defs: {}, addDef: () => {}, registerView: () => {}, unregisterView: () => {}, requestUpdate: () => {},
  };
  return { state, model, view, yOf, crosshairs, paraview, parent: view.parent };
}

// A goes from 1 to 9, past B, which stays at 5
const CROSSING = [[1, 9, 9], [5, 5, 5]] as const;

describe.each([['line', 50], ['stepline', 100]] as const)('a crossing between two datapoints (%s)', (type, x) => {
  const loadCrossing = () => load(type, [...CROSSING[0]], [...CROSSING[1]]);

  it('is marked where the lines drawn cross', async () => {
    const { model, view, yOf } = await loadCrossing();
    expect(model.intersections).toHaveLength(1);
    const at = view.crossingPosition(model.intersections[0]);
    expect(at.x).toBeCloseTo(x, 6);
    expect(at.y).toBeCloseTo(yOf(5), 6);
  });

  it('has its crosshair and circle there, from the API and from a highlight', async () => {
    const { state, crosshairs, paraview, parent } = await loadCrossing();
    const [keyA, keyB] = state.model!.seriesKeys;
    state.highlightIntersection(keyA, keyB, 0, true, false);
    const marks: any[] = [];
    const layer = Object.create(AnnotationLayer.prototype, {
      paraview: { value: paraview }, parent: { value: parent },
      group: { value: () => ({ clearChildren: () => {}, append: (mark: any) => marks.push(mark) }) },
    });
    layer.addIntersections();
    const highlights = Object.create(HighlightsLayer.prototype, {
      paraview: { value: paraview }, parent: { value: parent },
    });
    highlights._processIntersection(0, marks);
    expect(crosshairs.map(at => Math.round(at.x))).toEqual([x, x]);
    expect(marks.map(mark => Math.round(mark.x))).toEqual([x, x]);
  });
});

it('is described as being where it is drawn, in the Annotations list', async () => {
  const message = async (type: Type) => {
    const { state } = await load(type, [...CROSSING[0]], [...CROSSING[1]]);
    const [keyA, keyB] = state.model!.seriesKeys;
    state.highlightIntersection(keyA, keyB, 0, true, false);
    const panel = Object.create(AnnotationPanel.prototype, {
      _paraState: { value: state }, _globalState: { value: state.globalState },
    });
    return panel.getAnnotationMessage(state.model!.allIntersectionAnnotations[0]);
  };
  expect(await message('line')).toBe('Intersection between a and b between 1960 and 1970');
  expect(await message('stepline')).toBe('Intersection between a and b at 1970');
});

it('stays at the datapoint where the values are equal', async () => {
  for (const type of ['line', 'stepline'] as const) {
    const { model, view } = await load(type, [1, 5, 9], [5, 5, 5]);
    expect(model.intersections).toHaveLength(1);
    expect(view.crossingPosition(model.intersections[0]).x).toBeCloseTo(100, 6);
  }
});

it('is on both jumps when both values change', async () => {
  const { model, view, yOf } = await load('stepline', [1, 9, 9], [7, 3, 3]);
  const { y } = view.crossingPosition(model.intersections[0]);
  expect(y).toBeLessThanOrEqual(yOf(3));
  expect(y).toBeGreaterThanOrEqual(yOf(7));
});

describe('the shading between two series', () => {
  const corners = async (type: Type) => {
    const { model, view, paraview, yOf } = await load(type, [1, 9, 7], [5, 5, 3]);
    const { x, y } = view.crossingPosition(model.intersections[0]);
    const layer = Object.create(AnnotationLayer.prototype, { paraview: { value: paraview } });
    const [keyA, keyB] = model.seriesKeys;
    const shape = layer.highlightBetweenSeries(keyA, keyB, x, y);
    return { points: shape._options.points.map((p: any) => [Math.round(p.x), Math.round(p.y)]), at: (v: number) => Math.round(yOf(v)) };
  };

  it('follows the steps', async () => {
    const { points, at } = await corners('stepline');
    expect(points).toEqual([[100, at(5)], [100, at(9)], [200, at(9)], [200, at(7)],
      [200, at(3)], [200, at(5)], [100, at(5)], [100, at(5)]]);
  });

  it('still goes straight from point to point on a line chart', async () => {
    const { points, at } = await corners('line');
    expect(points).toEqual([[50, at(5)], [100, at(9)], [200, at(7)], [200, at(3)], [100, at(5)], [50, at(5)]]);
  });
});

it('stepCorners holds each value until the next point', () => {
  expect(stepCorners([{ x: 0, y: 1 }, { x: 10, y: 4 }]))
    .toEqual([{ x: 0, y: 1 }, { x: 10, y: 1 }, { x: 10, y: 4 }]);
  expect(stepCorners([])).toEqual([]);
});

// The combo chart's own view has no value axis to go by, so it asks its bars'
it('a combo chart marks a crossing where its bars\' view says', () => {
  const at = { x: 1, y: 2 };
  const combo = Object.create(ComboPlotView.prototype, {
    _barPlotView: { value: { crossingPosition: () => at, lineY: () => 3 } },
  });
  expect(combo.crossingPosition({})).toBe(at);
  expect(combo.lineY('a', 0)).toBe(3);
});
