// ESTIMATED AND PROJECTED VALUES: which they are, what's said about them, how
// their bars are drawn, and the stories (src/stories/uncertainty.stories.ts)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extendedSummarizerFromModelAndLang, modelFromInlineManifest } from '@fizz/chartsignal-internal';
// First, since the chart types import each other
import '../../../../lib/chart_types';
import { BaseChartInfo } from '../../../../lib/chart_types/base_chart';
import { plottedFacets, pointStatus, projectionStep, withoutStatus } from '../../../../lib/common/point_status';
import { Localization } from '../../../../lib/l10n/l10n';
import { GlobalState, ParaState } from '../../../../lib/state';
import { Bar } from '../../../../lib/view/layers/data/chart_type/bar_plot_view';
import { sketchHatch } from '../../../../lib/view/sketch/sketch';
import { projectedStyle } from '../../../../lib/view/sketch/projected_style';
import { sketchStyle } from '../../../../lib/view/sketch/sketch_style';
import { uncertainBar } from '../../../../lib/view/sketch/uncertain_bar';
import * as stories from '../../../stories/uncertainty.stories';

const { config } = new ParaState(new GlobalState({}));

type Changes = { isSketched?: boolean; fillStyle?: string; isLowVision?: boolean; isTactile?: boolean };
const configWith = ({ isSketched = false, fillStyle = 'hatching', isLowVision = false, isTactile = false }: Changes) => ({
  ...config,
  chart: { ...config.chart, isTactileEnabled: isTactile },
  ui: { ...config.ui, isLowVisionModeEnabled: isLowVision },
  sketching: { ...config.sketching, isSketched, fillStyle },
}) as any;

const { default: _meta, ...charts } = stories;
const manifestOf = (address: string) => JSON.parse(readFileSync(
  resolve(__dirname, '../../../stories/uncertainty', address.split('/').at(-1)!), 'utf8'));
const modelOf = (address: string) => modelFromInlineManifest(manifestOf(address));

/** A chart's info, with only what putting its points into words needs */
function infoFor(model: ReturnType<typeof modelOf>) {
  return Object.assign(Object.create(BaseChartInfo.prototype), {
    _paraState: { config: configWith({}), globalState: { l10n: new Localization(() => 'en') }, model },
    _descriptionLanguage: 'en',
    _summarizer: extendedSummarizerFromModelAndLang(model, 'en'),
  }) as BaseChartInfo;
}

const [cap, tickets] = ['nfl-salary-cap.json', 'movie-tickets.json'].map(modelOf);
const pointsOf = (model: typeof cap) => model.series[0].datapoints;

/** The NFL chart, with its status facet changed */
function withStatus(change: (record: Record<string, string>) => void) {
  const manifest = manifestOf('nfl-salary-cap.json');
  manifest.jim.datasets[0].series[0].records.forEach(change);
  return modelFromInlineManifest(manifest);
}

describe('a point\'s status', () => {
  it('is in its data', () => {
    expect(pointsOf(tickets).map(pointStatus))
      .toEqual(['observed', 'observed', 'observed', 'observed', 'estimated', 'projected']);
  });

  it('is observed if the data has no statuses, or a facet of its own with that name', () => {
    const manifest = manifestOf('nfl-salary-cap.json');
    delete manifest.jim.datasets[0].facets.status;
    manifest.jim.datasets[0].series[0].records.forEach((record: Record<string, string>) => { delete record.status; });
    expect(pointsOf(modelFromInlineManifest(manifest)).map(pointStatus)).toEqual(Array(6).fill('observed'));

    const [point] = pointsOf(withStatus(record => { record.status = 'married'; }));
    expect(pointStatus(point)).toBe('observed');
    // Theirs is still read out
    expect(withoutStatus(point)).toBe(point);
  });

  it('isn\'t plotted, but a facet of the data\'s own with that name can be', () => {
    const facets = { x: 1, y: 2, status: 3 };
    expect(plottedFacets(facets, [{ x: '2022', y: '1', status: 'observed' }])).toEqual({ x: 1, y: 2 });
    expect(plottedFacets(facets, [{ x: '2022', y: '1', status: 'married' }])).toEqual(facets);
    expect(plottedFacets(facets, undefined)).toEqual(facets);
  });

  it('leaves the axes\' facets first', () => {
    expect(cap.independentFacetKeys).toEqual(['x']);
    expect(cap.dependentFacetKeys[0]).toBe('y');
  });
});

describe('what\'s said about a point', () => {
  const text = (model: typeof cap, index: number) => infoFor(model).datapointText(pointsOf(model).at(index)!);
  const cell = (model: typeof cap, index: number) => infoFor(model).cellText(pointsOf(model).at(index)!, '35');

  it('says first that it\'s estimated or projected, once', () => {
    expect(text(cap, -1)).toMatch(/^Projected value\. 2027, \$320 million\. Highest value\./);
    expect(text(cap, -1).match(/projected/gi)).toHaveLength(1);
    expect(text(tickets, -2)).toMatch(/^Estimated value\. 2026, \$3\d(\.\d+)? billion\./);
    expect(cell(tickets, -1)).toBe('35 (projected)');
    expect(cell(tickets, -2)).toBe('35 (estimated)');
  });

  it('has only the value as it is in the data, if that\'s chosen, and the rest still', () => {
    const raw = infoFor(cap) as any;
    raw._paraState = { ...raw._paraState, config: { ...raw._paraState.config, description: { isValueRaw: true } } };
    expect(raw.datapointText(pointsOf(cap).at(1)!)).toBe('2023, 224.8.');
    expect(raw.datapointText(pointsOf(cap).at(-1)!)).toMatch(/^Projected value\. 2027, 320\. Highest value\./);
  });

  it('doesn\'t say that a value is observed', () => {
    expect(text(cap, 1)).toBe('2023, $224.8 million.');
    expect(cell(cap, 1)).toBe('35');
  });
});

describe('how an estimated or projected bar is drawn', () => {
  const fillOf = (status: 'estimated' | 'projected', changes: Changes) => uncertainBar(configWith(changes), status).style.fillStyle;

  it.each(['solid', 'none'])('is hatched if it\'s projected, even if the fill is %s', (fillStyle) => {
    expect(fillOf('projected', { fillStyle })).toBe('hatching');
    expect(fillOf('projected', { fillStyle: 'dots' })).toBe('dots');
  });

  it('is the first pattern\'s diagonal lines if it\'s estimated, straight and even, whatever the sketching settings', () => {
    const { style } = uncertainBar(configWith({ isSketched: true, fillStyle: 'dots' }), 'estimated');
    expect(style).toMatchObject({ wobble: 0, bend: 0, isDoubleStroke: false, fillStyle: 'hatching' });
    // Each line's start, and how far it is from the one before
    const { d } = sketchHatch({ x: 0, y: 0, width: 60, height: 60 }, style, 'bar');
    const lines = d.split('M').slice(1).map(line => line.match(/-?[\d.]+/g)!.map(Number));
    // Going up to the right at 45 degrees, x + y is the same all along a line
    const sums = lines.map(([x, y, ...rest]) => {
      expect(rest.at(-2)! + rest.at(-1)!).toBeCloseTo(x + y, 0);
      return x + y;
    });
    expect(sums.length).toBeGreaterThan(10);
    sums.slice(1).forEach((sum, i) => expect(Math.abs(sum - sums[i])).toBeCloseTo(6, 0));
  });

  it.each(['hatching', 'crossHatch', 'zigzag', 'dots', 'mixed', 'solid', 'none'])(
    'has a fill of its own if it\'s projected in Sketchbook: %s', (fillStyle) => {
      expect(fillOf('projected', { isSketched: true, fillStyle })).not.toBe(fillStyle);
    });

  // [its case, the settings, a projected bar's outline, whether its lines are ruled]
  it.each<[string, Changes, string, boolean]>([
    ['Standard', {}, 'plain', false],
    ['Sketchbook', { isSketched: true }, 'dotted', false],
    ['low vision mode', { isLowVision: true }, 'dotted', true],
    ['tactile mode', { isTactile: true }, 'dotted', true],
    ['Sketchbook in low vision mode', { isSketched: true, isLowVision: true }, 'dotted', true],
  ])('is told apart from the others in %s', (_name, changes, outline, isRuled) => {
    const bar = (status: string) => Object.create(Bar.prototype, {
      paraview: { value: { paraState: { config: configWith(changes) } } },
      _status: { value: status },
      _projectionStep: { value: 0 },
    });
    const { _treatment: estimated, _sketchStyle } = bar('estimated');
    expect(estimated).toMatchObject({ outline: 'dashed', isRuled: true });
    expect(_sketchStyle).toBe(estimated.style);
    const projected = bar('projected')._treatment;
    expect(projected).toMatchObject({ outline, isRuled });
    expect(projected.style).not.toEqual(estimated.style);
    // An observed one is drawn as the chart is
    expect(bar('observed')._treatment).toBeUndefined();
    expect(bar('observed')._sketchStyle).toEqual(sketchStyle(configWith(changes)));
  });
});

describe('a projected bar\'s value edge', () => {
  it('has a second stroke that wanders further inside than other bars\', where there is one', () => {
    expect(uncertainBar(configWith({}), 'projected').edgeUnder).toBe(3);
    expect(uncertainBar(configWith({}), 'estimated').edgeUnder).toBeUndefined();
    // One line of dots
    expect(uncertainBar(configWith({ isSketched: true }), 'projected').style.isDoubleStroke).toBe(false);
  });
});

describe('highlighting a trend from a description', () => {
  it('works even if it isn\'t one of the chart\'s own', () => {
    const { key } = tickets.series[0];
    const annotated: unknown[][] = [];
    const state = Object.assign(Object.create(ParaState.prototype), {
      _model: tickets,
      _seriesAnalyses: { [key]: { sequences: [{ start: 0, end: 2, slopeInfo: { classes: ['Rise'] } }] } },
      _globalState: { l10n: new Localization(() => 'en') },
      getFormatType: () => 'value',
      annotateSequence: (...args: unknown[]) => annotated.push(args),
    });
    state.highlightSequence(key, 2, 4);
    const [[series, start, end, text]] = annotated;
    expect([series, start, end]).toEqual([key, 2, 4]);
    expect(text).toContain(tickets.series[0].getLabel());
    expect(text).toContain('2024');
  });
});

describe('later projections', () => {
  const stepsOf = (points: typeof cap.series[0]['datapoints']) => points.map((_, i) => projectionStep(points, i));

  it('are counted from the first one in a row', () => {
    expect(stepsOf(pointsOf(modelOf('video-games.json')))).toEqual([0, 0, 0, 0, 1, 2, 3]);
    // Estimated ones don't count, and a new row starts again
    const statuses = ['projected', 'projected', 'observed', 'estimated', 'projected', 'projected'];
    expect(stepsOf(pointsOf(withStatus(record => { record.status = statuses.shift()!; })))).toEqual([0, 1, 0, 0, 0, 1]);
  });

  it('wobble and bend more and more, for the first few, from the least they can or the reader\'s own settings', () => {
    const { sketching } = configWith({});
    const wobbles = [0, 1, 2, 3, 4].map(step => projectedStyle(sketching, { wobble: 2, bend: 1 }, step));
    expect(wobbles[0]).toMatchObject({ wobble: 2, bend: 1 });
    wobbles.slice(1).forEach((style, i) => {
      expect(style.wobble).toBeGreaterThan(wobbles[i].wobble);
      expect(style.bend).toBeGreaterThan(wobbles[i].bend);
    });
    expect(projectedStyle(sketching, { wobble: 2, bend: 1 }, 20)).toEqual(wobbles[4]);
    expect(projectedStyle({ ...sketching, wobble: 5 }, { wobble: 2, bend: 1 }, 0).wobble).toBe(5);
  });

  it('are sketchier bars, except where bars are ruled', () => {
    const wobble = (changes: Changes, step: number) => uncertainBar(configWith(changes), 'projected', step).style.wobble;
    expect(wobble({}, 0)).toBeGreaterThan(config.sketching.wobble);
    for (const changes of [{}, { isSketched: true }]) expect(wobble(changes, 1)).toBeGreaterThan(wobble(changes, 0));
    for (const changes of [{ isLowVision: true }, { isTactile: true }]) expect(wobble(changes, 3)).toBe(0);
  });
});

describe('the stories', () => {
  it.each(Object.entries(charts))('%s has at least three observed years, then the rest, up to a projected one', (_key, { args }) => {
    const points = pointsOf(modelOf(args!.filename!));
    const statuses = points.map(pointStatus);
    const kinds = ['observed', 'estimated', 'projected'];
    expect(statuses).toEqual([...statuses].sort((a, b) => kinds.indexOf(a) - kinds.indexOf(b)));
    expect(statuses.slice(0, 3)).toEqual(Array(3).fill('observed'));
    expect(statuses.at(-1)).toBe('projected');
    for (const point of points) expect(point.facetValueAsNumber('y')).toBeGreaterThan(0);
  });
});
