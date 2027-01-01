// VALUE LABELS: which labels a value axis shows at rest, and the range and
// step that let it show them (lib/view/axis/value_labels.ts)
import { describe, it, expect } from 'vitest';
import {
  fitToLabels, isApart, isLabelHidden, isOverLabels, labelCount, labelIndexAtTick, labelsNear, labelsThatFit, nearestTick,
  restingLabels, type FitOptions, type ValueLabels,
} from '../../../../lib/view/axis/value_labels';

const range = (start: number, end: number, step: number) => ({ interval: { start, end }, step });

/** The values labeled at rest, once the range is fitted */
function shown(start: number, end: number, step: number, valueLabels: ValueLabels, options?: FitOptions) {
  const fitted = fitToLabels(range(start, end, step), valueLabels, options);
  return restingLabels(fitted, valueLabels)!.indices
    .map(i => Number((fitted.interval.start + i * fitted.step).toFixed(5)));
}

describe('labelCount', () => {
  it('counts both ends, whatever the rounding', () => {
    expect(labelCount(range(0, 100, 10))).toBe(11);
    expect(labelCount(range(0, 0.7, 0.1))).toBe(8);
  });
});

describe('all, and ends', () => {
  it('never change the range', () => {
    expect(fitToLabels(range(0, 90, 10), 'all')).toEqual(range(0, 90, 10));
    expect(fitToLabels(range(0, 90, 10), 'ends')).toEqual(range(0, 90, 10));
  });

  it('are every label, and two', () => {
    expect(restingLabels(range(0, 90, 10), 'all')).toBeNull();
    expect(shown(0, 90, 10, 'ends')).toEqual([0, 90]);
  });
});

describe('endsAndMiddle', () => {
  it('leaves a range that has a middle label', () => {
    expect(shown(0, 100, 10, 'endsAndMiddle')).toEqual([0, 50, 100]);
  });

  it('adds a step when there is none', () => {
    expect(shown(0, 90, 10, 'endsAndMiddle')).toEqual([0, 50, 100]);
    expect(shown(0, 0.7, 0.1, 'endsAndMiddle')).toEqual([0, 0.4, 0.8]);
    expect(fitToLabels(range(0, 0.7, 0.1), 'endsAndMiddle').interval.end).toBe(0.8);
  });
});

describe('endsAndThirds', () => {
  it('leaves a range that divides into thirds', () => {
    expect(shown(0, 90, 10, 'endsAndThirds')).toEqual([0, 30, 60, 90]);
  });

  it('adds one or two steps to one that does not', () => {
    expect(shown(0, 80, 10, 'endsAndThirds')).toEqual([0, 30, 60, 90]);
    expect(shown(0, 100, 10, 'endsAndThirds')).toEqual([0, 40, 80, 120]);
  });
});

describe('endsAndQuarters', () => {
  it('leaves a range that divides into quarters', () => {
    expect(shown(0, 80, 10, 'endsAndQuarters')).toEqual([0, 20, 40, 60, 80]);
    expect(fitToLabels(range(0, 80, 10), 'endsAndQuarters').step).toBe(10);
  });

  it('halves the step, and keeps the range, when that is enough', () => {
    expect(shown(0, 100, 10, 'endsAndQuarters')).toEqual([0, 25, 50, 75, 100]);
  });

  it('adds no more than one step', () => {
    expect(shown(0, 90, 10, 'endsAndQuarters')).toEqual([0, 25, 50, 75, 100]);
    expect(shown(0, 70, 10, 'endsAndQuarters')).toEqual([0, 20, 40, 60, 80]);
    for (let steps = 4; steps <= 13; steps++) {
      expect(fitToLabels(range(0, steps, 1), 'endsAndQuarters').interval.end).toBeLessThanOrEqual(steps + 1);
    }
  });
});

describe('sparseOptimal', () => {
  it('takes the thirds when only they need no extension', () => {
    expect(shown(0, 90, 10, 'sparseOptimal')).toEqual([0, 30, 60, 90]);
  });

  it('takes the middle when it needs none, or as few steps as the thirds', () => {
    expect(shown(0, 100, 10, 'sparseOptimal')).toEqual([0, 50, 100]);
    expect(shown(0, 60, 10, 'sparseOptimal')).toEqual([0, 30, 60]);
    expect(shown(0, 50, 10, 'sparseOptimal')).toEqual([0, 30, 60]);
  });

  it('never needs more than the other two', () => {
    for (let steps = 4; steps <= 13; steps++) {
      const end = (valueLabels: ValueLabels) => fitToLabels(range(0, steps, 1), valueLabels).interval.end;
      expect(end('sparseOptimal')).toBe(Math.min(end('endsAndMiddle'), end('endsAndThirds')));
    }
  });
});

describe('extending', () => {
  it('takes negative values away from zero', () => {
    expect(shown(-90, 0, 10, 'endsAndMiddle')).toEqual([-100, -50, 0]);
  });

  it('never moves an end that was set, and then shows only the ends', () => {
    expect(shown(0, 90, 10, 'endsAndMiddle', { isEndFixed: true })).toEqual([0, 90]);
    expect(shown(-90, 0, 10, 'endsAndMiddle', { isStartFixed: true })).toEqual([-90, 0]);
    expect(shown(0, 90, 10, 'endsAndMiddle', { isStartFixed: true })).toEqual([0, 50, 100]);
  });

  it('can be off, which still allows a halved step', () => {
    expect(shown(0, 100, 10, 'endsAndThirds', { isExtended: false })).toEqual([0, 100]);
    expect(shown(0, 100, 10, 'endsAndQuarters', { isExtended: false })).toEqual([0, 25, 50, 75, 100]);
  });
});

describe('zero inside the plot', () => {
  it('always shows, and the range is not extended', () => {
    for (const valueLabels of ['ends', 'endsAndMiddle', 'endsAndThirds', 'endsAndQuarters', 'sparseOptimal'] as const) {
      expect(shown(-20, 90, 10, valueLabels)).toEqual([-20, 0, 90]);
    }
  });

  it('is one of the divisions when it can be', () => {
    expect(shown(-50, 50, 10, 'endsAndQuarters')).toEqual([-50, -25, 0, 25, 50]);
    expect(shown(-30, 60, 10, 'endsAndThirds')).toEqual([-30, 0, 30, 60]);
    expect(shown(-30, 60, 10, 'sparseOptimal')).toEqual([-30, 0, 30, 60]);
  });
});

describe('labelsThatFit', () => {
  const at = (index: number, start: number) => ({ index, start, end: start + 10 });

  it('keeps them all when there is room, whichever way they run', () => {
    expect(labelsThatFit([at(0, 0), at(5, 50), at(10, 100)], 5, -1)).toEqual([0, 5, 10]);
    expect(labelsThatFit([at(0, 100), at(5, 50), at(10, 0)], 5, -1)).toEqual([0, 5, 10]);
  });

  it('drops a crowded middle label', () => {
    expect(labelsThatFit([at(0, 0), at(5, 12), at(10, 24)], 5, -1)).toEqual([0, 10]);
  });

  it('goes from quarters to the middle, and from thirds to the ends', () => {
    expect(labelsThatFit([at(0, 0), at(2, 12), at(4, 24), at(6, 36), at(8, 48)], 5, -1)).toEqual([0, 4, 8]);
    expect(labelsThatFit([at(0, 0), at(3, 12), at(6, 24), at(9, 36)], 5, -1)).toEqual([0, 9]);
  });

  it('keeps zero, and drops the end that crowds it', () => {
    expect(labelsThatFit([at(0, 0), at(1, 12), at(10, 100)], 5, 1)).toEqual([1, 10]);
  });

  it('copes with one label, or none', () => {
    expect(labelsThatFit([at(0, 0)], 5, -1)).toEqual([0]);
    expect(labelsThatFit([], 5, -1)).toEqual([]);
  });
});

describe('labelIndexAtTick', () => {
  it('counts from the other end when ticks and labels run opposite ways', () => {
    expect(labelIndexAtTick(2, 11, true)).toBe(2);
    expect(labelIndexAtTick(0, 11, false)).toBe(10);
    expect(labelIndexAtTick(10, 11, false)).toBe(0);
  });
});

describe('isLabelHidden', () => {
  const resting = [0, 5, 10];
  // Labels next to each other are too close
  const isTooClose = (a: number, b: number) => Math.abs(a - b) < 2;
  const shownNear = (near: number[], ...hovered: number[]) => Array.from({ length: 11 }, (_, i) => i)
    .filter(i => !isLabelHidden(i, resting, hovered, new Map(near.map(index => [index, 0.8])), isTooClose));
  const shownWith = (...hovered: number[]) => shownNear([], ...hovered);

  it('shows only the labels at rest when nothing is hovered', () => {
    expect(shownWith()).toEqual([0, 5, 10]);
  });

  it('adds the hovered one', () => {
    expect(shownWith(3)).toEqual([0, 3, 5, 10]);
    expect(shownWith(5)).toEqual([0, 5, 10]);
  });

  it('hides a label at rest that is too close to the hovered one', () => {
    expect(shownWith(4)).toEqual([0, 4, 10]);
  });

  it('adds the ones near a datapoint, which make way for the hovered one too', () => {
    expect(shownNear([2, 3])).toEqual([0, 2, 3, 5, 10]);
    expect(shownNear([2, 3], 8)).toEqual([0, 2, 3, 5, 8, 10]);
    expect(shownNear([7], 8)).toEqual([0, 5, 8, 10]);
  });
});

describe('isApart', () => {
  it('needs the gap, in either order', () => {
    const [low, high] = [{ index: 0, start: 0, end: 10 }, { index: 1, start: 15, end: 25 }];
    expect([isApart(low, high, 5), isApart(high, low, 5), isApart(low, high, 6)]).toEqual([true, true, false]);
  });
});

describe('isOverLabels', () => {
  it('is the part of the axis next to the plot, without the title', () => {
    // On the left: an axis from 0 to 60, with a title in the first 20
    expect([10, 30, 60].map(x => isOverLabels(x, 0, 60, 40, 60))).toEqual([false, true, true]);
    // On the right, or below: an axis from 500 to 560
    expect([490, 510, 550].map(x => isOverLabels(x, 500, 60, 40, 60))).toEqual([false, true, false]);
  });
});

describe('nearestTick', () => {
  it('is the nearest, from whichever end ticks count', () => {
    expect(nearestTick(130, 400, 5, false)).toBe(1);
    expect(nearestTick(130, 400, 5, true)).toBe(3);
  });

  it('goes a little past each end, and no more', () => {
    expect([-30, 430, -70, 470].map(along => nearestTick(along, 400, 5, false))).toEqual([0, 4, -1, -1]);
  });
});

describe('labelsNear', () => {
  // 0 to 100 in tens, with 0, 50, and 100 at rest
  function near(values: number[], { minOpacity = 0.6, closest = 1, resting = [0, 5, 10] } = {}) {
    const labels = labelsNear(values, range(0, 100, 10),
      { resting, minOpacity, isTooClose: (a, b) => Math.abs(a - b) < closest });
    return Object.fromEntries([...labels].map(([index, opacity]) => [index * 10, Number(opacity.toFixed(3))]));
  }

  it('is the labels below and above the value, the further one fainter', () => {
    expect(near([22.5])).toEqual({ 20: 1, 30: 0.8 });
    expect(near([29.9999])).toEqual({ 20: 0.6, 30: 1 });
  });

  it('is both, solid, when the value is halfway', () => {
    expect(near([25])).toEqual({ 20: 1, 30: 1 });
  });

  it('is the one label that the value is exactly at', () => {
    expect(near([30])).toEqual({ 30: 1 });
    expect(near([50])).toEqual({});
  });

  it('leaves out the ones that are there already', () => {
    expect(near([42.5])).toEqual({ 40: 1 });
  });

  it('is for the lowest and the highest of several values', () => {
    expect(Object.keys(near([12, 25, 33, 87]))).toEqual(['10', '20', '80', '90']);
  });

  it("doesn't fade at a lowest opacity of 1", () => {
    expect(near([22])).toEqual({ 20: 1, 30: 0.76 });
    expect(near([22], { minOpacity: 1 })).toEqual({ 20: 1, 30: 1 });
  });

  it('chooses from every second label when they are crowded, and never crowds one at rest', () => {
    expect(near([25], { closest: 2, resting: [0, 10] })).toEqual({ 20: 1, 40: 0.8 });
    expect(near([25], { closest: 2 })).toEqual({ 20: 1 });
  });

  it('is nothing for no values, or ones outside the axis', () => {
    expect(near([])).toEqual({});
    expect(near([-5, 120])).toEqual({});
  });
});
