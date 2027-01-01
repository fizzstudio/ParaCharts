// VALUE LABELS: which labels a value axis shows at rest, and the longer range
// that gives it a middle one (lib/view/axis/value_labels.ts)
import { describe, it, expect } from 'vitest';
import {
  extendForMiddleLabel, labelCount, labelIndexAtTick, labelsThatFit, restingLabels,
} from '../../../../lib/view/axis/value_labels';

const range = (start: number, end: number, step: number) => ({ interval: { start, end }, step });

describe('labelCount', () => {
  it('counts both ends, whatever the rounding', () => {
    expect(labelCount(range(0, 100, 10))).toBe(11);
    expect(labelCount(range(0, 0.7, 0.1))).toBe(8);
  });
});

describe('extendForMiddleLabel', () => {
  it('adds a step at the top when the number of labels is even', () => {
    expect(extendForMiddleLabel(range(0, 90, 10))).toEqual(range(0, 100, 10));
    expect(extendForMiddleLabel(range(0, 0.7, 0.1))).toEqual(range(0, 0.8, 0.1));
  });

  it('leaves a range that has a middle label', () => {
    expect(extendForMiddleLabel(range(0, 100, 10))).toEqual(range(0, 100, 10));
  });

  it('leaves a range with zero inside, which takes the middle label\'s place', () => {
    expect(extendForMiddleLabel(range(-20, 50, 10))).toEqual(range(-20, 50, 10));
  });

  it('extends negative values away from zero', () => {
    expect(extendForMiddleLabel(range(-90, 0, 10))).toEqual(range(-100, 0, 10));
  });

  it('never moves an end that was set', () => {
    expect(extendForMiddleLabel(range(0, 90, 10), false, true)).toEqual(range(0, 90, 10));
    expect(extendForMiddleLabel(range(-90, 0, 10), true, false)).toEqual(range(-90, 0, 10));
    expect(extendForMiddleLabel(range(0, 90, 10), true, false)).toEqual(range(0, 100, 10));
  });
});

describe('restingLabels', () => {
  it('is null for all of them', () => {
    expect(restingLabels(range(0, 100, 10), 'all')).toBeNull();
  });

  it('gives the ends, and the middle if there is one', () => {
    expect(restingLabels(range(0, 100, 10), 'endsAndMiddle')).toEqual({ indices: [0, 5, 10], isZeroInside: false });
    expect(restingLabels(range(0, 90, 10), 'endsAndMiddle')).toEqual({ indices: [0, 9], isZeroInside: false });
    expect(restingLabels(range(0, 100, 10), 'ends')).toEqual({ indices: [0, 10], isZeroInside: false });
  });

  it('always includes a zero inside, in place of the middle', () => {
    const expected = { indices: [0, 2, 10], isZeroInside: true };
    expect(restingLabels(range(-20, 80, 10), 'endsAndMiddle')).toEqual(expected);
    expect(restingLabels(range(-20, 80, 10), 'ends')).toEqual(expected);
  });
});

describe('labelsThatFit', () => {
  const at = (index: number, start: number) => ({ index, start, end: start + 10 });

  it('keeps them all when there is room, whichever way they run', () => {
    expect(labelsThatFit([at(0, 0), at(5, 50), at(10, 100)], 5, false)).toEqual([0, 5, 10]);
    expect(labelsThatFit([at(0, 100), at(5, 50), at(10, 0)], 5, false)).toEqual([0, 5, 10]);
  });

  it('drops a crowded middle label', () => {
    expect(labelsThatFit([at(0, 0), at(5, 12), at(10, 24)], 5, false)).toEqual([0, 10]);
  });

  it('keeps zero, and drops the end that crowds it', () => {
    expect(labelsThatFit([at(0, 0), at(1, 12), at(10, 100)], 5, true)).toEqual([1, 10]);
  });
});

describe('labelIndexAtTick', () => {
  it('counts from the other end when ticks and labels run opposite ways', () => {
    expect(labelIndexAtTick(2, 11, true)).toBe(2);
    expect(labelIndexAtTick(0, 11, false)).toBe(10);
    expect(labelIndexAtTick(10, 11, false)).toBe(0);
  });
});
