// AREA CHARTS: their own chart type, with the area between the line and zero
// filled in (AreaChartInfo, AreaPlotView, lib/view/area.ts).
import { describe, it, expect } from 'vitest';
import { render, svg } from 'lit';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { CHART_FAMILY_MAP } from '@fizz/chartsignal-internal';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { AreaChartInfo } from '../../../../lib/chart_types/area_chart';
import { manifestForChartSignal } from '../../../../lib/chart_types/chart_type';
import { chartTypeDefaults } from '../../../../lib/state/settings_defaults';
import { navSchemas } from '../../../../lib/navigation';
import { type AreaRun, cornerAt, stackAreas } from '../../../../lib/view/area';
import { AreaPlotView, AreaSection } from '../../../../lib/view/layers/data/chart_type';
import { AreaLinePath } from '../../../../lib/view/layers/data/chart_type/area_plot_view';
import { Vec2 } from '../../../../lib/common/vector';
import gdp from '../../../stories/stacked/gdp.json';
import electricity from '../../../stories/percent/electricity.json';

function manifest(subtype: string, values: number[][]) {
  const facet = (label: string, variableType: string, measure: string, orientation: string) =>
    ({ label, variableType, measure, datatype: 'number', displayType: { type: 'axis', orientation } });
  return {
    jim: {
      version: '1.0.0',
      datasets: [{
        representation: { type: 'chart', subtype },
        title: 'Test',
        facets: { x: facet('X', 'independent', 'interval', 'horizontal'), y: facet('Y', 'dependent', 'ratio', 'vertical') },
        series: values.map((ys, s) => ({
          key: 'abc'[s], records: ys.map((y, i) => ({ x: String(i), y: String(y) })),
        })),
        data: { source: 'inline' },
      }],
    },
  } as any;
}

async function load(subtype: string, values: number[][], settings = {}) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, settings);
  await state.setManifest(manifest(subtype, values));
  return { state, chart: state.chartInfo as AreaChartInfo, interval: (state.chartInfo as AreaChartInfo).yRangeInfo!.interval };
}

describe('the area chart type', () => {
  it('is an area chart everywhere but in ChartSignal\'s model', async () => {
    const { state, chart } = await load('area', [[1, 5, 3]]);
    expect([state.type, chart.type, chart.configType]).toEqual(['area', 'area', 'area']);
    expect(state.manifest!.jim.datasets[0].representation.subtype).toBe('area');
    expect(state.jimerator!.manifest.jim.datasets[0].representation.subtype).toBe('area');
    expect(state.model!.type).toBe('line');
  });

  it('leaves every other manifest as it is', () => {
    const line = manifest('line', [[1, 2]]);
    expect(manifestForChartSignal(line)).toBe(line);
  });

  it('has a line chart\'s navigation and gridlines', () => {
    expect(navSchemas.area).toEqual(navSchemas.line);
    expect(chartTypeDefaults.area).toEqual(chartTypeDefaults.line);
  });

  // If this fails, ChartSignal has area charts: see lib/chart_types/chart_type.ts
  it('TEMPORARY: is still missing from ChartSignal', () => {
    expect(CHART_FAMILY_MAP).not.toHaveProperty('area');
  });
});

describe('the value axis', () => {
  it('includes zero, which a line chart\'s need not', async () => {
    expect((await load('line', [[215, 668, 400]])).interval.start).toBeGreaterThan(0);
    expect((await load('area', [[215, 668, 400]])).interval.start).toBe(0);
    expect((await load('area', [[-668, -215, -400]])).interval.end).toBe(0);
  });

  it('has room for values on both sides of zero', async () => {
    const { start, end } = (await load('area', [[-3, 5, 2]])).interval;
    expect(start).toBeLessThanOrEqual(-3);
    expect(end).toBeGreaterThanOrEqual(5);
  });

  it('includes zero even if the chart sets a minimum or maximum without it', async () => {
    expect((await load('area', [[20, 60, 40]], { 'type.area.minYValue': 10 })).interval.start).toBe(0);
    expect((await load('area', [[-20, -60, -40]], { 'type.area.maxYValue': -10 })).interval.end).toBe(0);
    expect((await load('area', [[20, 60, 40]], { 'type.area.minYValue': -50 })).interval.start).toBe(-50);
  });
});

/** Each run's corners as [index, inner, outer] */
const plain = (runs: AreaRun[]) => runs.map(run =>
  run.map(corner => [corner.index, corner.inner, corner.outer].map(n => +n.toFixed(6) + 0)));

describe('stacking', () => {
  it('puts each area on the one before it', () => {
    const [below, above] = stackAreas([[1, 2, 3], [4, 1, 5]]);
    expect(plain(below)).toEqual([[[0, 0, 1], [1, 0, 2], [2, 0, 3]]]);
    expect(plain(above)).toEqual([[[0, 1, 5], [1, 2, 3], [2, 3, 8]]]);
  });

  it('stacks negative values down from zero, without changing the positive ones', () => {
    const [a, b, c] = stackAreas([[2, 2], [-3, -3], [-1, -1]]);
    expect(plain(a)).toEqual([[[0, 0, 2], [1, 0, 2]]]);
    expect(plain(b)).toEqual([[[0, 0, -3], [1, 0, -3]]]);
    expect(plain(c)).toEqual([[[0, -3, -4], [1, -3, -4]]]);
  });

  it('ends an area at zero, and starts it again on the other side', () => {
    const [, mixed] = stackAreas([[5, 5], [1, -1]]);
    expect(plain(mixed)).toEqual([
      [[0, 5, 6], [0.5, 5, 5]],
      [[0.5, 0, 0], [1, 0, -1]],
    ]);
  });

  it('bends an area where the one under it goes through zero', () => {
    const [, above] = stackAreas([[2, -2], [4, 4]]);
    expect(plain(above)).toEqual([[[0, 2, 6], [0.5, 0, 4], [1, 0, 4]]]);
  });

  it('keeps an area whole that touches zero and turns back, or that is always zero', () => {
    expect(stackAreas([[3, 0, 3]])[0]).toHaveLength(1);
    expect(plain(stackAreas([[5, 5], [0, 0]])[1])).toEqual([[[0, 5, 5], [1, 5, 5]]]);
    expect(plain(stackAreas([[-5, -5], [0, -1]])[1])).toEqual([[[0, -5, -5], [1, -5, -6]]]);
  });

  it('has nothing to draw for fewer than two datapoints', () => {
    expect(stackAreas([])).toEqual([]);
    expect(stackAreas([[5]])).toEqual([[]]);
  });

  // At random places, including between datapoints: no two areas overlap, and
  // the ones on each side of zero add up to the values there
  it('never overlaps, with real data that has positive and negative values', () => {
    const values = gdp.jim.datasets[0].series.map(({ records }) => records.map(({ y }) => Number(y)));
    const areas = stackAreas(values);
    const count = values[0].length;
    for (let index = 0.013; index < count - 1; index += 0.037) {
      const spans = areas.map(runs => runs.map(run => cornerAt(run, index)).find(corner => corner)!)
        .map(({ inner, outer }) => [Math.min(inner, outer), Math.max(inner, outer)])
        .sort((a, b) => a[0] - b[0]);
      spans.slice(1).forEach(([start], i) => expect(start).toBeGreaterThanOrEqual(spans[i][1] - 1e-9));
      const i = Math.floor(index);
      const sizes = values.map(ys => Math.abs(ys[i] + (ys[i + 1] - ys[i]) * (index - i)));
      expect(spans.reduce((sum, [start, end]) => sum + end - start, 0))
        .toBeCloseTo(sizes.reduce((a, b) => a + b, 0), 9);
    }
  });
});

describe('the value axis of a stack', () => {
  it('goes to the largest total, on both sides of zero', async () => {
    const { interval } = await load('area', [[10, 60], [20, 50], [-5, -30]]);
    expect(interval.end).toBeGreaterThanOrEqual(110);
    expect(interval.start).toBeLessThanOrEqual(-30);
  });

  // Every series goes through zero at a different place, and each place adds a
  // corner to all of them
  it('has room for a stack with more corners than a function can have arguments', () => {
    const runs = stackAreas([1, 2, 3, 4, 5, 6].map(n =>
      Array.from({ length: 4000 }, (_, i) => i % 2 ? -1 : n)));
    expect(runs.flat(2).length).toBeGreaterThan(190_000);
    const chart = Object.create(AreaChartInfo.prototype, {
      areas: { value: new Map(runs.map((run, i) => [String(i), run])) },
      config: { value: { stacking: 'standard', minYValue: 'unset', maxYValue: 'unset' } },
      _isPercent: { value: false }, _yExtremes: { writable: true },
    });
    const { interval } = chart._numericYAxisRange('y');
    expect(chart.yExtremes).toEqual({ start: -6, end: 21 });
    expect(interval.start).toBeLessThanOrEqual(-6);
    expect(interval.end).toBeGreaterThanOrEqual(21);
    expect(Number.isFinite(interval.end - interval.start)).toBe(true);
  });

  it('measures each datapoint to where it is drawn, with the first series on top', async () => {
    const { chart } = await load('area', [[1, 2], [10, 20], [-5, -5]]);
    expect(['a', 'b', 'c'].map(key => chart.valueOnAxis(key, 1, 'y'))).toEqual([22, 20, -5]);
  });

  it('leaves what a datapoint says, and how its trend is analyzed, to its own value', async () => {
    const { state, chart } = await load('area', [[1, 2], [10, 20]]);
    expect(chart.datapointText(state.model!.series[0].datapoints[1])).toContain('2');
    expect(chart.datapointText(state.model!.series[0].datapoints[1])).not.toContain('22');
    expect(chart.analysisInterval).toEqual({ start: 0, end: 20 });
    expect(chart.yRangeInfo!.interval.end).toBeGreaterThanOrEqual(22);
  });
});

describe('100% areas', () => {
  const PERCENT = { 'type.area.stacking': 'percent' };
  const loadPercent = (values: number[][]) => load('area', values, PERCENT);

  it('fill the axis, from 0% to 100%, at every datapoint and between them', async () => {
    const { chart, interval } = await loadPercent([[1, 5, 30], [3, 5, 10], [4, 0, 20]]);
    expect(interval).toEqual({ start: 0, end: 100 });
    const labels = chart.computeAxisLabelTiers('y', false)[0].labels;
    expect([labels[0], labels.at(-1)]).toEqual(['0%', '100%']);
    for (const index of [0, 0.3, 1, 1.7, 2]) {
      expect(cornerAt(chart.areas.get('a')![0], index)!.outer).toBeCloseTo(100, 9);
    }
    expect(chart.valueOnAxis('b', 0, 'y')).toBeCloseTo(87.5, 9);
  });

  it('say the share, then the amount, and not whether the amount is high', async () => {
    const { state, chart } = await loadPercent([[1, 5, 30], [3, 5, 10]]);
    const [a] = state.model!.series;
    expect(chart.datapointText(a.datapoints[2])).toMatch(/: 75%, 30 of 40\.$/);
    expect(chart.valueLabel(a.datapoints[0])).toBe('25%');
  });

  it('are analyzed by amount', async () => {
    const values = [[1, 5, 30], [3, 5, 10]];
    expect((await loadPercent(values)).chart.analysisInterval)
      .toEqual((await load('area', values)).chart.analysisInterval);
  });

  it('are stacked by amount, axis and all, if any value is negative', async () => {
    const { state, chart } = await loadPercent([[10, 20], [-5, 5]]);
    expect(chart.isValueAxisPercent).toBe(false);
    expect(chart.computeAxisLabelTiers('y', false)[0].labels.join()).not.toContain('%');
    expect(chart.datapointText(state.model!.series[0].datapoints[0])).not.toContain('%');
    expect(chart.valueOnAxis('b', 0, 'y')).toBe(-5);
  });

  it('shrink to nothing where the values add up to 0', async () => {
    const { state, chart } = await loadPercent([[1, 0, 1], [3, 0, 1]]);
    const [a] = state.model!.series;
    expect(chart.valueOnAxis('a', 1, 'y')).toBe(0);
    expect(chart.datapointText(a.datapoints[1])).not.toContain('%');
    expect(chart.datapointText(a.datapoints[0])).toContain('25%');
  });

  it('say the same as 100% bars for the electricity chart', async () => {
    const [areas, bars] = await Promise.all(['area', 'column'].map(async type => {
      const data = structuredClone(electricity) as any;
      data.jim.datasets[0].representation.subtype = type;
      const globalState = new GlobalState({});
      globalState.init();
      const state = new ParaState(globalState, PERCENT);
      await state.setManifest(data);
      const points = state.model!.series.flatMap(({ datapoints }) => datapoints);
      return points.map(point => (state.chartInfo as AreaChartInfo).datapointText(point));
    }));
    expect(areas[0]).toBe('2015: 33%, 1.35 million of 4.08 million.');
    expect(areas).toEqual(bars);
  });

  // What the chart answers when it's asked about the datapoint the reader is on
  it.each([['percent', true], ['standard', false]])('answer a query with shares, only if stacking is %s', async (stacking, hasShares) => {
    const { state, chart } = await load('area', [[1, 5, 30], [3, 5, 10]], { 'type.area.stacking': stacking });
    const said: string[] = [];
    const series = state.model!.series[0];
    const fake = Object.create(chart, {
      _navMap: { value: { cursor: {
        isNodeType: (type: string) => type === 'datapoint', options: { seriesKey: 'a', index: 2 },
      } } },
      _paraView: { value: { documentView: { chartLayers: { dataLayer: {
        datapointView: () => ({ seriesKey: 'a', index: 2, series, datapoint: series.datapoints[2] }),
      } } } } },
      _paraState: { value: Object.create(state, {
        announce: { value: (messages: string[]) => said.push(...messages) },
      }) },
    });
    fake.queryData();
    expect(said[0].includes('75%, 30 of 40')).toBe(hasShares);
    expect(said.length).toBe(hasShares ? 2 : 3);
  });
});

describe('drawing', () => {
  const WIDTH = 200;
  const HEIGHT = 100;

  /** A chart's plot view, 200 by 100, with real datapoint views in it */
  async function draw(values: number[][], { dimmed = false, clip = false, progress = 1, settings = {} } = {}) {
    const { state, chart } = await load('area', values, settings);
    const view = Object.create(AreaPlotView.prototype, {
      paraview: { value: { paraState: state } }, model: { value: state.model },
      _chartInfo: { value: chart }, width: { value: WIDTH }, height: { value: HEIGHT },
    });
    const seriesViews = state.model!.series.map((series, s) => {
      const children: any[] = series.datapoints.map((_, index) => Object.create(AreaSection.prototype, {
        paraview: { value: view.paraview }, chart: { value: view }, seriesKey: { value: series.key },
        index: { value: index }, shouldClip: { value: clip },
        _animStartState: { value: {} }, _animEndState: { value: {} },
        _x: { writable: true }, _y: { writable: true }, _progress: { writable: true },
        x: { get() { return this._x; } }, y: { get() { return this._y; } },
      }));
      const seriesView = {
        seriesKey: series.key, children,
        classInfo: { series: true, [`series-${s}`]: true, lowlighted: dimmed, hidden: false },
      };
      children.forEach(child => {
        Object.defineProperty(child, '_parent', { value: seriesView });
        child.computeLocation();
        if (progress < 1) {
          child._progress = progress;
          child._y = child._animStartState.y * (1 - progress) + child._animEndState.y * progress;
        } else {
          child._progress = 1;
          child._y = child.computeY();
        }
      });
      return seriesView;
    });
    Object.defineProperty(view, '_chartLandingView', { value: { children: seriesViews } });
    const svgElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    render(svg`${view._fills()}`, svgElement as unknown as HTMLElement);
    return {
      view, seriesViews,
      groups: [...svgElement.querySelectorAll('g')], paths: [...svgElement.querySelectorAll('path')],
    };
  }
  const corners = (d: string) => [...d.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => [+x, +y]);

  it('fills from the line to zero, in the series\' color, apart from its datapoints', async () => {
    const { groups, paths } = await draw([[2, 10, 4]]);
    expect(groups.map(group => group.getAttribute('class')!.trim())).toEqual(['series-0']);
    expect(paths.map(path => path.getAttribute('class')!.trim())).toEqual(['area-fill']);
    expect(corners(paths[0].getAttribute('d')!))
      .toEqual([[0, 80], [100, 0], [200, 60], [200, 100], [100, 100], [0, 100]]);
  });

  it('fills on both sides of zero', async () => {
    const { view, paths } = await draw([[-5, 5, 5]]);
    expect(view.yOf(0)).toBeCloseTo(50, 6);
    expect(paths).toHaveLength(2);
    expect(corners(paths[0].getAttribute('d')!)).toEqual([[0, 100], [50, 50], [50, 50], [0, 50]]);
  });

  it('dims a fill with its series, and reveals it with its line', async () => {
    const { groups, paths } = await draw([[2, 10, 4]], { dimmed: true, clip: true });
    expect(groups[0].classList.contains('lowlighted')).toBe(true);
    expect(paths[0].getAttribute('clip-path')).toBe('url(#clip-path)');
    expect((await draw([[2, 10, 4]])).paths[0].hasAttribute('clip-path')).toBe(false);
  });

  it('draws each line along the top of its fill, in halves that meet', async () => {
    const { view, seriesViews } = await draw([[4, -4, 2], [6, 6, -6]]);
    for (const { seriesKey, children } of seriesViews) {
      const runs = view.chartInfo.areas.get(seriesKey)!;
      children.forEach((section, i) => {
        const { left, right } = section._legs;
        expect([!!left, !!right]).toEqual([i > 0, i < children.length - 1]);
        const at = (point: Vec2) => [point.x + section.x, point.y + section.y];
        for (const point of [...left ?? [], ...right ?? []]) {
          const [x, y] = at(point);
          // Just before and after too, since a run can end right there
          expect(runs.some((run: AreaRun) => [-1e-6, 0, 1e-6].some(nudge => {
            const corner = cornerAt(run, x / 100 + nudge);
            return corner && Math.abs(view.yOf(corner.outer) - y) < 1e-2;
          }))).toBe(true);
        }
        if (left) expect(at(left.at(-1)!)[0]).toBeCloseTo(section.x, 6);
        if (right && children[i + 1]) {
          const next = children[i + 1];
          const start = next._legs.left![0];
          expect(at(right.at(-1)!)[0]).toBeCloseTo(start.x + next.x, 6);
        }
      });
    }
  });

  it('leaves a gap where a stacked line goes through zero, and nowhere else', () => {
    const pathOf = (points: number[][]) => Object.create(AreaLinePath.prototype, {
      _points: { value: points.map(([x, y]) => new Vec2(x, y)) }, _loc: { value: new Vec2() },
    })._pathD.match(/[ML]/g).join('');
    expect(pathOf([[0, 0], [10, 5], [20, 0]])).toBe('MLL');
    expect(pathOf([[0, 0], [10, 5], [10, 50], [20, 60]])).toBe('MLML');
    expect(pathOf([[0, 0], [10, 5], [10, 5], [20, 60]])).toBe('MLLL');
  });

  it('is on a datapoint if the pointer is in its area, and not if only its line is nearer', async () => {
    const { view, seriesViews } = await draw([[10, 10, 10], [90, 90, 90]]);
    const points = seriesViews.map(({ children }) => children[1]);
    const at = (x: number, y: number) => view._closestInY(points, x, y).seriesKey;
    // b is from 0 to 90, and a from 90 to 100
    expect([at(100, 95), at(100, 12), at(100, 8), at(100, 2)]).toEqual(['b', 'b', 'a', 'a']);
    // Above both, the nearest line
    const short = await draw([[1, 1, 1], [10, 10, 10]]);
    expect(short.view._closestInY(short.seriesViews.map(({ children }) => children[1]), 100, 0).seriesKey).toBe('a');
  });

  it('marks no crossings, and draws trend lines where the datapoints are', async () => {
    const { view, seriesViews } = await draw([[1, 9], [5, 5]]);
    expect(view.crossingPosition({} as any)).toBeNull();
    expect(view.lineY('a', 1)).toBe(seriesViews[0].children[1].y);
  });

  it.each(['initialValue', 'baseline'])('keeps areas together while they\'re animated from %s', async origin => {
    const { paths } = await draw([[1, 9, 3], [5, 2, 5]], {
      progress: 0.4,
      settings: { 'animation.isAnimationEnabled': true, 'animation.animationType': 'yAxis', 'animation.animationOrigin': origin },
    });
    const [above, below] = paths.map(path => corners(path.getAttribute('d')!));
    // The upper one's bottom edge is the lower one's top edge
    expect(above.slice(3).reverse()).toEqual(below.slice(0, 3));
  });
});

it('stacks the electricity chart to its totals', async () => {
  const values = electricity.jim.datasets[0].series.map(({ records }) => records.map(({ y }) => Number(y)));
  const areas = stackAreas(values.toReversed());
  expect(cornerAt(areas.at(-1)![0], 0)!.outer).toBe(values.reduce((sum, ys) => sum + ys[0], 0));
});
