// ESTIMATED AND PROJECTED VALUES: which they are, what's said about them, how
// their bars are drawn, and the stories (src/stories/uncertainty.stories.ts)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extendedSummarizerFromModelAndLang, modelFromInlineManifest } from '@fizz/chartsignal-internal';
// First, since the chart types import each other
import '../../../../lib/chart_types';
import { BaseChartInfo } from '../../../../lib/chart_types/base_chart';
import { plottedFacets, pointStatus, withoutStatus } from '../../../../lib/common/point_status';
import { Localization } from '../../../../lib/l10n/l10n';
import { GlobalState, ParaState } from '../../../../lib/state';
import { Bar } from '../../../../lib/view/layers/data/chart_type/bar_plot_view';
import { sketchHatch } from '../../../../lib/view/sketch/sketch';
import { uncertainStyle, sketchStyle } from '../../../../lib/view/sketch/sketch_style';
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
      .toEqual(['actual', 'actual', 'actual', 'actual', 'estimated', 'projected']);
  });

  it('is actual if the data has no statuses, or a facet of its own with that name', () => {
    const manifest = manifestOf('nfl-salary-cap.json');
    delete manifest.jim.datasets[0].facets.status;
    manifest.jim.datasets[0].series[0].records.forEach((record: Record<string, string>) => { delete record.status; });
    expect(pointsOf(modelFromInlineManifest(manifest)).map(pointStatus)).toEqual(Array(6).fill('actual'));

    const [point] = pointsOf(withStatus(record => { record.status = 'married'; }));
    expect(pointStatus(point)).toBe('actual');
    // Theirs is still read out
    expect(withoutStatus(point)).toBe(point);
  });

  it('isn\'t plotted, but a facet of the data\'s own with that name can be', () => {
    const facets = { x: 1, y: 2, status: 3 };
    expect(plottedFacets(facets, [{ x: '2022', y: '1', status: 'actual' }])).toEqual({ x: 1, y: 2 });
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
    expect(text(cap, -1)).toMatch(/^Projected value\. 2027, 320\. Highest value\./);
    expect(text(cap, -1).match(/projected/gi)).toHaveLength(1);
    expect(text(tickets, -2)).toMatch(/^Estimated value\. 2026, 36\./);
    expect(cell(tickets, -1)).toBe('35 (projected)');
    expect(cell(tickets, -2)).toBe('35 (estimated)');
  });

  it('doesn\'t say that a value is actual', () => {
    expect(text(cap, 1)).toBe('2023, 225.');
    expect(cell(cap, 1)).toBe('35');
  });
});

describe('how an uncertain value is drawn', () => {
  it.each(['solid', 'none'])('is hatched, even if the fill is %s', (fillStyle) => {
    expect(uncertainStyle(configWith({ fillStyle }))!.fillStyle).toBe('hatching');
  });

  it('keeps any other fill', () => {
    expect(uncertainStyle(configWith({ fillStyle: 'dots' }))!.fillStyle).toBe('dots');
  });

  it('is the first pattern\'s diagonal lines in low vision mode, straight and even, whatever the sketching settings', () => {
    const style = uncertainStyle(configWith({ isLowVision: true, isSketched: true, fillStyle: 'dots' }))!;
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

  it('is only patterned in low vision mode, not in tactile mode', () => {
    expect(uncertainStyle(configWith({ isLowVision: true, isTactile: true }))).toBeNull();
  });

  // [its case, the settings, is an uncertain bar sketched, is it dashed, is another bar sketched]
  it.each<[string, Changes, boolean, boolean, boolean]>([
    ['in Standard, sketched', {}, true, false, false],
    ['in Sketchbook, sketched, with dashes', { isSketched: true }, true, true, true],
    ['in low vision mode, patterned, with dashes', { isLowVision: true }, true, true, false],
    ['in tactile mode, only dashed', { isTactile: true }, false, true, false],
    ['in Sketchbook in low vision mode, patterned, with dashes', { isSketched: true, isLowVision: true }, true, true, false],
  ])('is, %s', (_name, changes, isSketched, isDashed, isOtherSketched) => {
    const bar = (isUncertain: boolean) => Object.create(Bar.prototype, {
      paraview: { value: { paraState: { config: configWith(changes) } } },
      chart: { value: { chartInfo: { isUncertain: () => isUncertain } } },
      datapoint: { value: {} },
    });
    expect(!!bar(true)._sketchStyle).toBe(isSketched);
    expect(bar(true)._isDashed).toBe(isDashed);
    expect(!!bar(false)._sketchStyle).toBe(isOtherSketched);
    expect(bar(false)._isDashed).toBe(false);
    expect(!!sketchStyle(configWith(changes))).toBe(isOtherSketched);
  });
});

describe('the stories', () => {
  it.each(Object.entries(charts))('%s has six years, the last one projected', (_key, { args }) => {
    const points = pointsOf(modelOf(args!.filename!));
    expect(points).toHaveLength(6);
    expect(pointStatus(points.at(-1)!)).toBe('projected');
    expect(points.slice(0, 4).map(pointStatus)).toEqual(Array(4).fill('actual'));
    for (const point of points) expect(point.facetValueAsNumber('y')).toBeGreaterThan(0);
  });
});
