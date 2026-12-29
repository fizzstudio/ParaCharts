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
import { dashesFor, dotsFor, uncertainLine } from '../../../../lib/view/sketch/uncertain_line';

const { config } = new ParaState(new GlobalState({}));
const configWith = ({ isSketched = false, isLowVision = false, isTactile = false }) => ({
  ...config,
  chart: { ...config.chart, isTactileEnabled: isTactile },
  ui: { ...config.ui, isLowVisionModeEnabled: isLowVision },
  sketching: { ...config.sketching, isSketched },
}) as any;

describe('the two halves of a line', () => {
  const style = uncertainLine(configWith({}), 5, 60, 'projected', 'first').style!;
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

describe('a projected line\'s two strokes', () => {
  it('are apart in the middle, whichever line it is', () => {
    const style = uncertainLine(configWith({}), 5, 60, 'projected', 'first').style!;
    const apart: number[] = [];
    for (let i = 0; i < 200; i++) {
      const [one, other] = sketchHalfLine({ x: 0, y: 0 }, { x: 50, y: 0 }, 'first', style, `line ${i}`)
        .split('M').slice(1).map(path => Number(path.split(',').at(-1)));
      // Mostly to their own sides, though each also wobbles
      apart.push(one - other);
    }
    expect(apart.filter(gap => gap > 1).length).toBeGreaterThan(160);
  });
});

describe('dashes', () => {
  it.each([[60, 2], [97.3, 15], [10, 15], [400, 5]])('fit half a line %d long and %d wide, from half a dash to half a gap', (length, width) => {
    const first = dashesFor(length, width, 'first');
    const second = dashesFor(length, width, 'second');
    const [dash, gap] = first.dashes!;
    // Where the pattern is, a whole one being a dash and a gap, at the end of a piece
    const phaseAt = (end: number) => ((end % (dash + gap)) + dash + gap) % (dash + gap);
    expect(first.dashOffset).toBeCloseTo(dash / 2, 6);
    expect(phaseAt(first.dashOffset! + length)).toBeCloseTo(dash + gap / 2, 6);
    expect(second.dashes).toEqual(first.dashes);
    expect(second.dashOffset).toBeCloseTo(dash + gap / 2, 6);
    expect(phaseAt(second.dashOffset! + length)).toBeCloseTo(dash / 2, 6);
  });

  it('are about 10 pixels long on a line 5 wide, with gaps of about 8, counting their round ends', () => {
    const { dashes, cap } = dashesFor(94, 5, 'first');
    expect(cap).toBe('round');
    expect(Math.abs(dashes![0] + 5 - 10.5)).toBeLessThan(1);
    expect(Math.abs(dashes![1] - 5 - 7.5)).toBeLessThan(1);
  });

  it('still have gaps between their round ends on a short, thick line', () => {
    const { dashes } = dashesFor(10, 15, 'first');
    expect(dashes![1]).toBeGreaterThan(15);
  });
});

describe('dots', () => {
  it.each([[60, 2], [97.3, 15], [10, 15], [400, 5]])('fit a piece %d long and %d wide, with half a gap at each end', (length, width) => {
    const { dashes, dashOffset, cap, width: dot } = dotsFor(length, width);
    const [dash, gap] = dashes!;
    expect([dash, cap]).toEqual([0, 'round']);
    expect(length / gap).toBeCloseTo(Math.round(length / gap), 6);
    expect(dashOffset).toBeCloseTo(gap / 2, 6);
    expect(dot).toBeGreaterThanOrEqual(3);
  });
});

describe('an estimated or projected piece of a line', () => {
  // [its case, the settings, whether each is sketched: the estimated piece, and the projected one; whether that one's dotted]
  it.each<[string, Parameters<typeof configWith>[0], boolean, boolean, boolean]>([
    ['Standard', {}, false, true, false],
    ['Sketchbook', { isSketched: true }, true, true, true],
    ['low vision mode', { isLowVision: true }, false, false, true],
    ['Sketchbook in low vision mode', { isSketched: true, isLowVision: true }, false, false, true],
    ['tactile mode', { isTactile: true }, false, false, true],
  ])('is told apart from the others in %s', (_name, changes, isEstimateSketched, isProjectionSketched, isDotted) => {
    const estimated = uncertainLine(configWith(changes), 5, 60, 'estimated', 'first');
    expect(estimated.stroke).toEqual(dashesFor(60, 5, 'first'));
    expect(!!estimated.style).toBe(isEstimateSketched);
    const projected = uncertainLine(configWith(changes), 5, 60, 'projected', 'first');
    expect(!!projected.style).toBe(isProjectionSketched);
    expect(projected.stroke).toEqual(isDotted ? dotsFor(60, 5) : { width: 2 });
  });

  it('wobbles more than Sketchbook does if it\'s projected in Standard, and is never thicker than the line', () => {
    const { style, stroke } = uncertainLine(configWith({}), 1, 60, 'projected', 'first');
    expect(style!.wobble).toBeGreaterThan(config.sketching.wobble);
    expect(stroke.width).toBe(1);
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
  it('starts at the last observed value, and is projected wherever it leads to a projected one', () => {
    expect(legsOf(['observed', 'observed', 'estimated', 'projected'])).toEqual([
      ['observed', 'observed'], ['observed', 'estimated'], ['estimated', 'projected'], ['projected', 'projected'],
    ]);
  });

  it('is both sides of an uncertain value among observed ones, and none of a line without any', () => {
    expect(legsOf(['observed', 'estimated', 'observed']))
      .toEqual([['observed', 'estimated'], ['estimated', 'estimated'], ['estimated', 'observed']]);
    expect(legsOf(['observed', 'observed']).flat()).toEqual(Array(4).fill('observed'));
  });
});

describe('a later projection\'s piece of a line', () => {
  it('is sketchier, in both of its halves alike', () => {
    const sections = [0, 0, 1].map((step, i) => Object.create(LineSection.prototype, {
      _status: { value: i ? 'projected' : 'observed' },
      _projectionStep: { value: step },
      _prev: { value: null, writable: true },
      _next: { value: null, writable: true },
      _id: { value: `point-${i}` },
      seriesKey: { value: 'series' },
      index: { value: i },
      chart: { value: { effectiveLineWidth: 5 } },
      paraview: { value: { paraState: { config: configWith({}) } } },
    }));
    sections.forEach((section, i) => {
      section._prev = sections[i - 1] ?? null;
      section._next = sections[i + 1] ?? null;
    });
    const sketchOf = (i: number, side: string) => sections[i]._legOptions(side, [new Vec2(), new Vec2(60, 0)], side).sketch;
    const [toFirst, toSecond] = [0, 1].map(i => {
      const [first, second] = [sketchOf(i, 'right'), sketchOf(i + 1, 'left')];
      expect([first.half, second.half]).toEqual(['first', 'second']);
      expect(second).toMatchObject({ key: first.key, style: first.style });
      return first.style;
    });
    expect(toSecond.wobble).toBeGreaterThan(toFirst.wobble);
    expect(toSecond.bend).toBeGreaterThan(toFirst.bend);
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
    const path = draw([], { width: 2, ...dashesFor(60, 2, 'first') });
    expect(path.getAttribute('stroke-width')).toBe('2');
    expect(path.getAttribute('stroke-dasharray')).toMatch(/^[\d.]+ [\d.]+$/);
    expect(path.getAttribute('stroke-linecap')).toBe('round');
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
