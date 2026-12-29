// THE UNCERTAIN PART OF A LINE (lib/view/sketch/uncertain_line.ts): which
// stretches of a line it is, and how they're drawn
import { describe, it, expect } from 'vitest';
import { render, svg } from 'lit';
// First, since the chart types import each other
import '../../../../lib/chart_types';
import type { PointStatus } from '../../../../lib/common/point_status';
import { Vec2 } from '../../../../lib/common/vector';
import { GlobalState, ParaState } from '../../../../lib/state';
import { LinePath, LineSection } from '../../../../lib/view/layers/data/chart_type/line_plot_view';
import { sketchHalfLine } from '../../../../lib/view/sketch/sketch';
import { dashesFor, uncertainLine } from '../../../../lib/view/sketch/uncertain_line';

const { config } = new ParaState(new GlobalState({}));
const configWith = ({ isSketched = false, isLowVision = false, isTactile = false }) => ({
  ...config,
  chart: { ...config.chart, isTactileEnabled: isTactile },
  ui: { ...config.ui, isLowVisionModeEnabled: isLowVision },
  sketching: { ...config.sketching, isSketched },
}) as any;

describe('the two halves of a line', () => {
  const style = uncertainLine(configWith({}), 5, 60, 'projected').style!;
  const [start, middle, end] = [{ x: 10, y: 80 }, { x: 70, y: 50 }, { x: 130, y: 20 }];
  // Each stroke's path, as its points
  const strokes = (d: string) => d.split('M').slice(1).map(path => path.split(/[C ]/).map(pair => pair.split(',').map(Number)));

  it.each(['a', 'b', 'c', 'd'])('meet, and run on the same way, away from the exact middle: %s', (key) => {
    const first = strokes(sketchHalfLine(start, middle, 'first', style, key));
    const second = strokes(sketchHalfLine(middle, end, 'second', style, key));
    expect(first).toHaveLength(2);
    first.forEach((stroke, i) => {
      // They start and end exactly on the data points
      expect(stroke[0]).toEqual([start.x, start.y]);
      expect(second[i].at(-1)).toEqual([end.x, end.y]);
      const [joint, next] = second[i];
      expect(stroke.at(-1)).toEqual(joint);
      // The curves on either side of the joint point the same way
      const [before] = stroke.slice(-2);
      const turn = Math.atan2(next[1] - joint[1], next[0] - joint[0]) - Math.atan2(joint[1] - before[1], joint[0] - before[0]);
      expect(Math.abs(turn)).toBeLessThan(0.02);
    });
    // The strokes aren't pinched together there
    expect(first[0].at(-1)).not.toEqual(first[1].at(-1));
  });
});

describe('dashes', () => {
  it.each([[60, 2], [97.3, 15], [10, 15], [400, 5]])('fit a piece %d long and %d wide, with half a dash at each end', (length, width) => {
    const { dashes: [dash, gap], dashOffset } = dashesFor(length, width) as { dashes: [number, number]; dashOffset: number };
    expect(length / (dash + gap)).toBeCloseTo(Math.max(1, Math.round(length / (dash + gap))), 6);
    expect(dashOffset).toBeCloseTo(dash / 2, 6);
    expect(gap).toBeGreaterThan(0);
  });
});

describe('an uncertain piece of a line', () => {
  // [its case, the settings, is it sketched, is it dashed, its width if the line's is 5]
  it.each<[string, Parameters<typeof configWith>[0], boolean, boolean, number | undefined]>([
    ['in Standard, sketched, and thin enough to see it', {}, true, false, 2],
    ['in Sketchbook, sketched, with dashes', { isSketched: true }, true, true, 2],
    ['in low vision mode, only dashed', { isLowVision: true }, false, true, undefined],
    ['in Sketchbook in low vision mode, only dashed', { isSketched: true, isLowVision: true }, false, true, undefined],
    ['in tactile mode, only dashed', { isTactile: true }, false, true, undefined],
  ])('is, %s', (_name, changes, isSketched, isDashed, width) => {
    const { style, stroke } = uncertainLine(configWith(changes), 5, 60, 'projected');
    expect(!!style).toBe(isSketched);
    expect(!!stroke.dashes).toBe(isDashed);
    expect(stroke.width).toBe(width);
  });

  it('wobbles more than Sketchbook does, but only in Standard', () => {
    const styleOf = (isSketched: boolean) => uncertainLine(configWith({ isSketched }), 5, 60, 'projected').style!;
    expect(styleOf(false).wobble).toBeGreaterThan(config.sketching.wobble);
    expect(styleOf(true)).toMatchObject({ wobble: config.sketching.wobble, bend: config.sketching.bend });
  });

  it('is never thicker than the line', () => {
    expect(uncertainLine(configWith({}), 1, 60, 'projected').stroke.width).toBe(1);
  });
});

/** The statuses of the lines to the left and right of points with these statuses */
function legsOf(statuses: PointStatus[]): [PointStatus, PointStatus][] {
  const sections = statuses.map(status => Object.create(LineSection.prototype, {
    _status: { value: status },
    _prev: { value: null, writable: true },
    _next: { value: null, writable: true },
  }));
  sections.forEach((section, i) => {
    section._prev = sections[i - 1] ?? null;
    section._next = sections[i + 1] ?? null;
  });
  return sections.map(section => [section._legStatus('left'), section._legStatus('right')]);
}

describe('the uncertain part', () => {
  it('starts at the last actual value, and is as uncertain as the less certain end', () => {
    expect(legsOf(['actual', 'actual', 'estimated', 'projected'])).toEqual([
      ['actual', 'actual'], ['actual', 'estimated'], ['estimated', 'projected'], ['projected', 'projected'],
    ]);
  });

  it('is both sides of an uncertain value among actual ones, and none of a line without any', () => {
    expect(legsOf(['actual', 'estimated', 'actual']))
      .toEqual([['actual', 'estimated'], ['estimated', 'estimated'], ['estimated', 'actual']]);
    expect(legsOf(['actual', 'actual']).flat()).toEqual(Array(4).fill('actual'));
  });

  it('wobbles less for an estimate than a projection, but more than Sketchbook, in Standard only', () => {
    const wobble = (status: 'estimated' | 'projected', isSketched = false) =>
      uncertainLine(configWith({ isSketched }), 5, 60, status).style!.wobble;
    expect(wobble('estimated')).toBeLessThan(wobble('projected'));
    expect(wobble('estimated')).toBeGreaterThan(config.sketching.wobble);
    expect(wobble('estimated', true)).toBe(wobble('projected', true));
  });
});

describe('a piece of a line', () => {
  const draw = (thresholds: unknown[], lineStroke?: object) => {
    const paraview = { paraState: { thresholds, config }, defs: {} } as any;
    const place = document.createElement('div');
    render(svg`<svg>${new LinePath(paraview, { points: [new Vec2(), new Vec2(60, 0)], lineStroke }).render()}</svg>`, place);
    return place.querySelector('path')!;
  };

  it('is drawn with its own width and dashes, and a copy of it is too', () => {
    const path = draw([], { width: 2, ...dashesFor(60, 2) });
    expect(path.getAttribute('stroke-width')).toBe('2');
    expect(path.getAttribute('stroke-dasharray')).toMatch(/^[\d.]+ [\d.]+$/);
    expect(path.getAttribute('stroke-linecap')).toBe('butt');
    const paraview = { paraState: { thresholds: [], config } } as any;
    const lineStroke = { width: 2 };
    expect(new LinePath(paraview, { points: [new Vec2()], lineStroke }).clone().options.lineStroke).toBe(lineStroke);
  });

  it('is drawn as the rest of its line is, otherwise', () => {
    const path = draw([]);
    for (const name of ['stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap']) {
      expect(path.hasAttribute(name), name).toBe(false);
    }
  });
});
