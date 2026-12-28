// THE SKETCH STORIES (src/stories/sketch.stories.ts): each one's data loads,
// as the right type of chart, with sketching on. (Drawing a whole chart
// takes a browser, so how they look is for Storybook.)
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modelFromInlineManifest } from '@fizz/chartsignal-internal';
import * as stories from '../../../stories/sketch.stories';

const DATA = resolve(__dirname, '../../../../node_modules/@fizz/chart-data/data');
const LOCAL = resolve(__dirname, '../../../stories/sketch');

/** The data a story's address leads to */
function manifestOf(address: string) {
  const local = resolve(LOCAL, address.split('/').at(-1)!);
  return JSON.parse(readFileSync(existsSync(local) ? local : resolve(DATA, address), 'utf8'));
}

const { default: meta, ...charts } = stories;
// Each story's type of chart, and how many series and points it has
const EXPECTED: Record<keyof typeof charts, [string, number, number]> = {
  MultiColumn: ['column', 5, 0],
  SingleColumn: ['column', 1, 5],
  SingleBar: ['bar', 1, 7],
  SingleLine: ['line', 1, 0],
  MultiLine: ['line', 2, 0],
  Pie: ['pie', 1, 7],
  Donut: ['donut', 1, 5],
  Scatter: ['scatter', 3, 50],
  Bubble: ['bubble', 6, 26],
};

describe('the sketch stories', () => {
  it('are all listed here, with sketching on', () => {
    expect(Object.keys(charts)).toEqual(Object.keys(EXPECTED));
    expect(meta.args.config['chart.styleBasis']).toBe('sketchbook');
  });

  it.each(Object.entries(EXPECTED))('%s has data of the right type', (key, [type, series, points]) => {
    const { args } = charts[key as keyof typeof charts];
    const manifest = manifestOf(args!.filename!);
    const model = modelFromInlineManifest(manifest);
    expect(args!.forcecharttype ?? manifest.jim.datasets[0].representation.subtype).toBe(type);
    expect(model.series).toHaveLength(series);
    // 0: from the shared chart data, which has its own tests
    if (points) expect(model.series[0].datapoints).toHaveLength(points);
    // Bubbles' facets have names of their own, not x and y
    if (type === 'bubble') return;
    for (const point of model.series[0].datapoints) {
      expect(point.facetValueAsNumber('y')).toBeGreaterThan(0);
    }
  });

  it.each(['us-electricity', 'ocean-areas'])('%s adds up to 100%%', (name) => {
    const { records } = manifestOf(`${name}.json`).jim.datasets[0].series[0];
    expect(records.reduce((sum: number, { y }: { y: string }) => sum + Number(y), 0)).toBeCloseTo(100, 5);
  });
});
