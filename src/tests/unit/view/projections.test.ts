// PROJECTIONS (chart.projections): which points are, what's said about them,
// how their bars are drawn, and the stories (src/stories/uncertainty.stories.ts)
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extendedSummarizerFromModelAndLang, modelFromInlineManifest } from '@fizz/chartsignal-internal';
// First, since the chart types import each other
import '../../../../lib/chart_types';
import { BaseChartInfo } from '../../../../lib/chart_types/base_chart';
import { isProjectedLabel, projectedLabels } from '../../../../lib/common/projections';
import { Localization } from '../../../../lib/l10n/l10n';
import { GlobalState, ParaState } from '../../../../lib/state';
import { isPerChartSetting } from '../../../../lib/state/preference_manager';
import { Bar } from '../../../../lib/view/layers/data/chart_type/bar_plot_view';
import { sketchHatch } from '../../../../lib/view/sketch/sketch';
import { projectionStyle, sketchStyle } from '../../../../lib/view/sketch/sketch_style';
import * as stories from '../../../stories/uncertainty.stories';

const { config } = new ParaState(new GlobalState({}));

type Changes = { isSketched?: boolean; fillStyle?: string; isLowVision?: boolean; isTactile?: boolean; projections?: string };
const configWith = ({ isSketched = false, fillStyle = 'hatching', isLowVision = false, isTactile = false, projections = '2027' }: Changes) => ({
  ...config,
  chart: { ...config.chart, isTactileEnabled: isTactile, projections },
  ui: { ...config.ui, isLowVisionModeEnabled: isLowVision },
  sketching: { ...config.sketching, isSketched, fillStyle },
}) as any;

const { default: _meta, ...charts } = stories;
const modelOf = (address: string) => modelFromInlineManifest(JSON.parse(readFileSync(
  resolve(__dirname, '../../../stories/uncertainty', address.split('/').at(-1)!), 'utf8')));

/** A chart's info, with only what telling its projections needs */
function infoFor(model: ReturnType<typeof modelOf>, changes: Changes) {
  return Object.assign(Object.create(BaseChartInfo.prototype), {
    _paraState: { config: configWith(changes), globalState: { l10n: new Localization(() => 'en') }, model },
    _summarizer: extendedSummarizerFromModelAndLang(model, 'en'),
  }) as BaseChartInfo;
}

describe('the list of projections', () => {
  it('is separated by semicolons, so labels can have commas and colons', () => {
    expect(projectedLabels('')).toEqual([]);
    expect(projectedLabels(' Jan 5, 2027 ;10:30;; ')).toEqual(['Jan 5, 2027', '10:30']);
  });

  it('matches whole labels', () => {
    expect(isProjectedLabel('2026; 2027', '2027')).toBe(true);
    expect(isProjectedLabel('2027', '202')).toBe(false);
    expect(isProjectedLabel('', '')).toBe(false);
    expect(isProjectedLabel('2027', undefined)).toBe(false);
  });

  it('is the chart\'s, not the reader\'s', () => {
    expect(isPerChartSetting('chart.projections')).toBe(true);
  });
});

describe('what\'s said about a point', () => {
  const model = modelOf('nfl-salary-cap.json');
  const { datapoints } = model.series[0];

  it('says that a projection is one', () => {
    expect(infoFor(model, {}).datapointText(datapoints.at(-1)!)).toMatch(/^Projected value\. 2027, 320\./);
    expect(infoFor(model, {}).cellText(datapoints.at(-1)!, '320')).toBe('320 (projected)');
  });

  it('adds nothing to the others, or with no projections', () => {
    expect(infoFor(model, {}).datapointText(datapoints[0])).toMatch(/^2022, 208\./);
    expect(infoFor(model, {}).cellText(datapoints[0], '208.2')).toBe('208.2');
    expect(infoFor(model, { projections: '' }).datapointText(datapoints.at(-1)!)).toMatch(/^2027, 320\./);
  });
});

describe('how a projection is drawn', () => {
  it.each(['solid', 'none'])('is hatched, even if the fill is %s', (fillStyle) => {
    expect(projectionStyle(configWith({ fillStyle }))!.fillStyle).toBe('hatching');
  });

  it('keeps any other fill', () => {
    expect(projectionStyle(configWith({ fillStyle: 'dots' }))!.fillStyle).toBe('dots');
  });

  it('is the first pattern\'s diagonal lines in low vision mode, straight and even, whatever the sketching settings', () => {
    const style = projectionStyle(configWith({ isLowVision: true, isSketched: true, fillStyle: 'dots' }))!;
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
    expect(projectionStyle(configWith({ isLowVision: true, isTactile: true }))).toBeNull();
  });

  // [its case, the settings, is a projection sketched, is it dashed, is another bar sketched]
  it.each<[string, Changes, boolean, boolean, boolean]>([
    ['in Standard, sketched', {}, true, false, false],
    ['in Sketchbook, sketched, with dashes', { isSketched: true }, true, true, true],
    ['in low vision mode, patterned, with dashes', { isLowVision: true }, true, true, false],
    ['in tactile mode, only dashed', { isTactile: true }, false, true, false],
    ['in Sketchbook in low vision mode, patterned, with dashes', { isSketched: true, isLowVision: true }, true, true, false],
  ])('is, %s', (_name, changes, isSketched, isDashed, isOtherSketched) => {
    const bar = (isProjected: boolean) => Object.create(Bar.prototype, {
      paraview: { value: { paraState: { config: configWith(changes) } } },
      chart: { value: { chartInfo: { isProjected: () => isProjected } } },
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
  it.each(Object.entries(charts))('%s has six years, with the last ones projected', (_key, { args }) => {
    const model = modelOf(args!.filename!);
    const projections = (args!.config as any)['chart.projections'] as string;
    const { datapoints } = model.series[0];
    const info = infoFor(model, { projections });
    const projected = datapoints.filter(point => info.isProjected(point));
    expect(datapoints).toHaveLength(6);
    expect(projected).toHaveLength(projectedLabels(projections).length);
    expect(projected.at(-1)).toBe(datapoints.at(-1));
    for (const point of datapoints) expect(point.facetValueAsNumber('y')).toBeGreaterThan(0);
  });
});
