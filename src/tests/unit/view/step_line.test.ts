// STEP LINES: which datapoint's value holds under the pointer
// (lib/view/step_line.ts), what each datapoint draws, and which navigation
// step line and lollipop charts use.
import { describe, it, expect } from 'vitest';
// Loaded first: the view classes import each other in a circle, which only
// works from here
import '../../../../lib/parachart/parachart';
import { stepIndexAt, LAST_POINT_REACH } from '../../../../lib/view/step_line';
import { StepLineSection } from '../../../../lib/view/layers/data/chart_type';
import { navSchemas } from '../../../../lib/navigation';

describe('stepIndexAt', () => {
  // Five datapoints, at 0, 100, 200, 300, and 400
  const at = (x: number) => stepIndexAt(x, 100, 5);

  it('is the datapoint whose value holds there, up to the next one', () => {
    expect([1, 99, 100, 199, 250].map(at)).toEqual([0, 0, 1, 1, 2]);
  });

  it('reaches the last datapoint from a little before it', () => {
    expect(at(400 - LAST_POINT_REACH - 1)).toBe(3);
    expect(at(400 - LAST_POINT_REACH)).toBe(4);
    expect(at(400)).toBe(4);
  });

  it('leaves at least half of a narrow last step to the one before', () => {
    expect(stepIndexAt(34, 10, 5)).toBe(3);
    expect(stepIndexAt(35, 10, 5)).toBe(4);
  });

  it('stays within the data', () => {
    expect(at(-5)).toBe(0);
    expect(at(1000)).toBe(4);
    expect(stepIndexAt(50, Infinity, 1)).toBe(0);
  });
});

describe('what a step line datapoint draws', () => {
  // Only what the geometry reads: positions, not a whole chart
  const points = (prevY: number | null, y: number, hasNext: boolean) => {
    const section = Object.create(StepLineSection.prototype, {
      y: { value: y }, width: { value: 100 }, _prev: { value: { y: prevY } },
    });
    if (prevY !== null) section._computePrev();
    if (hasNext) section._computeNext();
    return section._points.map((p: { x: number, y: number }) => [p.x, p.y]);
  };

  it('is the jump from the previous value, then its own value to the next datapoint', () => {
    expect(points(80, 50, true)).toEqual([[0, 30], [0, 0], [100, 0]]);
    expect(points(20, 50, true)).toEqual([[0, -30], [0, 0], [100, 0]]);
  });

  it('has no jump at the first datapoint, and no horizontal line at the last', () => {
    expect(points(null, 50, true)).toEqual([[0, 0], [100, 0]]);
    expect(points(80, 50, false)).toEqual([[0, 30], [0, 0]]);
  });
});

describe('navigation', () => {
  it('is the line chart\'s for step lines, and the bar chart\'s for lollipops', () => {
    expect(navSchemas.stepline).toEqual(navSchemas.line);
    expect(navSchemas.lollipop).toEqual(navSchemas.bar);
  });
});
