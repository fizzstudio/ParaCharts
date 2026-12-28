// HAND-DRAWN LINES (lib/view/sketch/hand_line.ts)
import { describe, it, expect } from 'vitest';
import { stroke } from '../../../../lib/view/sketch/hand_line';
import { randomFor, type SketchStyle } from '../../../../lib/view/sketch/sketch';

const STYLE: SketchStyle = {
  roughness: 1, bowing: 1, isDoubleStroke: true, fillStyle: 'hachure', hatchGap: 6, hatchWidth: 1,
};
const KEYS = Array.from({ length: 100 }, (_, i) => `line-${i}`);
const FREE = { ends: 0, middle: Infinity };

/** A level line's points: its start, then two control points and an end for each curve */
function level(length: number, style: Partial<SketchStyle>, key: string, limits = FREE) {
  const d = stroke({ x: 0, y: 0 }, { x: length, y: 0 }, { ...STYLE, ...style }, randomFor(key), limits);
  return d.slice(1).split(/[C ]/).map(pair => pair.split(',').map(Number));
}

describe('a hand-drawn line', () => {
  it('is straight with no roughness, and starts and ends on its points with no slack', () => {
    expect(level(200, { roughness: 0 }, 'a').every(([, y]) => y === 0)).toBe(true);
    for (const key of KEYS) {
      const points = level(200, { roughness: 4, bowing: 5 }, key);
      expect([points[0], points.at(-1)]).toEqual([[0, 0], [200, 0]]);
    }
  });

  it('never goes past its limits, control points and all', () => {
    for (const key of KEYS) {
      const points = level(300, { roughness: 4, bowing: 5 }, key, { ends: 1, middle: 1 });
      for (const [, y] of points) expect(Math.abs(y)).toBeLessThanOrEqual(1.01);
      expect(Math.hypot(...points[0])).toBeLessThanOrEqual(1.01);
    }
  });

  it('always goes forward, so it has no loops', () => {
    for (const length of [2, 10, 50, 600]) {
      for (const key of KEYS) {
        const xs = level(length, { roughness: 4, bowing: 5 }, key).map(([x]) => x);
        expect(xs).toEqual([...xs].sort((a, b) => a - b));
      }
    }
  });

  it('is corrected more often the longer it is, and strays by less for its length', () => {
    const curves = (length: number) => (level(length, {}, 'a').length - 1) / 3;
    expect([20, 90, 450].map(curves)).toEqual([2, 2, 10]);
    const part = (length: number) => Math.max(...KEYS.flatMap(key => level(length, {}, key).map(([, y]) => Math.abs(y)))) / length;
    expect(part(500)).toBeLessThan(part(50));
  });

  it('copes with having no length', () => {
    expect(stroke({ x: 1, y: 1 }, { x: 1, y: 1 }, STYLE, randomFor('a'), FREE)).not.toMatch(/NaN|Infinity/);
  });
});
