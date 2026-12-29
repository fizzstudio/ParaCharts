// SKETCHED LINES AND HATCHING (lib/view/sketch/sketch.ts)
import { describe, it, expect } from 'vitest';
import {
  randomFor, sketchCircle, sketchCircleHatch as circleHatch, sketchHatch as rectHatch, sketchPolygon,
  sketchPolygonHatch as polygonHatch, sketchLine, sketchRect, sketchSector, sketchSectorHatch as sectorHatch,
  type SketchFill, type SketchSector, type SketchStyle,
} from '../../../../lib/view/sketch/sketch';
import {
  cornersOfPath, diamondInfo, plusInfo, squareInfo, starInfo, triangleDownInfo, triangleUpInfo, xInfo,
} from '../../../../lib/view/symbol_geometry';

const STYLE: SketchStyle = {
  wobble: 1, bend: 1, isDoubleStroke: true, cornerOverdraw: 1.5, fillStyle: 'hatching', hatchGap: 6, hatchWidth: 1,
};
const WILD: SketchStyle = { ...STYLE, wobble: 3, bend: 6 };
const BAR = { x: 40, y: 30, width: 50, height: 200 };
const KEYS = Array.from({ length: 50 }, (_, i) => `point-${i}`);

// The hatching's paths, without their widths
const sketchHatch = (...args: Parameters<typeof rectHatch>) => rectHatch(...args).d;
const sketchCircleHatch = (...args: Parameters<typeof circleHatch>) => circleHatch(...args).d;
const sketchPolygonHatch = (...args: Parameters<typeof polygonHatch>) => polygonHatch(...args).d;
const sketchSectorHatch = (...args: Parameters<typeof sectorHatch>) => sectorHatch(...args).d;

/** Each stroke of a path: its start, two control points, and end */
const strokes = (d: string) => d.split('M').slice(1).map(part =>
  part.split(/[C ]/).map(pair => pair.split(',').map(Number)));

/** Whether every number in a path is a real one */
const isDrawable = (d: string) => !/NaN|Infinity|undefined/.test(d);

describe('random numbers', () => {
  it('are the same for the same key, from 0 to 1, and spread out', () => {
    const random = randomFor('a');
    const numbers = Array.from({ length: 1000 }, random);
    const again = randomFor('a');
    expect(numbers).toEqual(Array.from({ length: 1000 }, again));
    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThan(1);
    expect(numbers.reduce((a, b) => a + b) / 1000).toBeCloseTo(0.5, 1);
    expect(new Set(KEYS.map(key => randomFor(key)())).size).toBe(KEYS.length);
  });
});

describe('sketchLine', () => {
  const points = [{ x: 0, y: 100 }, { x: 80, y: 20 }, { x: 160, y: 60 }];

  it('is the same every time for one key, and differs between keys', () => {
    expect(sketchLine(points, STYLE, 'a')).toBe(sketchLine(points, STYLE, 'a'));
    expect(sketchLine(points, STYLE, 'a')).not.toBe(sketchLine(points, STYLE, 'b'));
  });

  it('passes exactly through its points, however rough', () => {
    for (const key of KEYS) {
      const drawn = strokes(sketchLine(points, WILD, key));
      expect(drawn.map(s => [s[0], s.at(-1)])).toEqual([
        [[0, 100], [80, 20]], [[0, 100], [80, 20]], [[80, 20], [160, 60]], [[80, 20], [160, 60]],
      ]);
    }
  });

  it('is straight with no wobble, and wanders more with more', () => {
    const flat = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    const strayOf = (wobble: number) => Math.max(...KEYS.flatMap(key =>
      strokes(sketchLine(flat, { ...STYLE, wobble }, key)).flat().map(([, y]) => Math.abs(y))));
    expect(strayOf(0)).toBe(0);
    expect(strayOf(1)).toBeGreaterThan(0.5);
    expect(strayOf(3)).toBeGreaterThan(strayOf(1));
  });

  it('is drawn once or twice', () => {
    expect(strokes(sketchLine(points, { ...STYLE, isDoubleStroke: false }, 'a'))).toHaveLength(2);
    expect(strokes(sketchLine(points, STYLE, 'a'))).toHaveLength(4);
  });

  it('copes with one point, and with two in the same place', () => {
    expect(sketchLine([{ x: 1, y: 1 }], STYLE, 'a')).toBe('');
    expect(isDrawable(sketchLine([{ x: 1, y: 1 }, { x: 1, y: 1 }], STYLE, 'a'))).toBe(true);
  });
});

describe('sketchRect', () => {
  // Each side's value direction: how far past the value a point is
  const SIDES = {
    top: ([, y]: number[]) => BAR.y - y,
    right: ([x]: number[]) => x - BAR.x - BAR.width,
    bottom: ([, y]: number[]) => y - BAR.y - BAR.height,
    left: ([x]: number[]) => BAR.x - x,
  };
  const ORDER = Object.keys(SIDES) as (keyof typeof SIDES)[];

  it.each(ORDER)('draws a bar\'s value edge exactly there, the second time just inside, and nothing past it: %s', (side) => {
    const past = SIDES[side];
    const seconds: number[] = [];
    for (const key of KEYS) {
      const all = strokes(sketchRect(BAR, WILD, key, { side, under: 3 }));
      const [first, second] = all.slice(ORDER.indexOf(side) * 2);
      for (const point of first) expect(past(point)).toBeCloseTo(0, 1);
      seconds.push(...second.map(past));
      const hatches = (['hatching', 'crossHatch', 'zigzag'] as const).flatMap(fillStyle =>
        strokes(sketchHatch(BAR, { ...WILD, fillStyle }, key, 0, true)));
      for (const point of [...all, ...hatches].flat()) expect(past(point)).toBeLessThan(0.02);
    }
    expect(Math.min(...seconds)).toBeGreaterThanOrEqual(-3.02);
    expect(Math.min(...seconds)).toBeLessThan(-1.5);
  });

  it('goes a little past its corners, or stops a little short, but only short at the value', () => {
    // The right side's strokes, from the top, where the value is, to the bottom
    const rights = KEYS.flatMap(key => strokes(sketchRect(BAR, STYLE, key, { side: 'top' })).slice(2, 4));
    const tops = rights.map(side => side[0][1] - BAR.y);
    const bottoms = rights.map(side => side.at(-1)![1] - BAR.y - BAR.height);
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(-0.01);
    expect(Math.max(...tops)).toBeGreaterThan(1);
    expect(Math.min(...bottoms)).toBeLessThan(-1);
    expect(Math.max(...bottoms)).toBeGreaterThan(1);
    for (const each of [...tops, ...bottoms]) expect(Math.abs(each)).toBeLessThanOrEqual(1.51);
  });

  it('goes further past its corners with more overdraw, even with no wobble, but no further past the value', () => {
    const style = { ...STYLE, wobble: 0, cornerOverdraw: 6 };
    const rights = KEYS.flatMap(key => strokes(sketchRect(BAR, style, key, { side: 'top' })).slice(2, 4));
    const bottoms = rights.map(side => side.at(-1)![1] - BAR.y - BAR.height);
    expect(Math.max(...bottoms)).toBeGreaterThan(5);
    expect(Math.max(...bottoms)).toBeLessThanOrEqual(6.01);
    const tops = rights.map(side => side[0][1] - BAR.y);
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(-0.01);
    // Nor is there a gap below it
    expect(Math.max(...tops)).toBeLessThanOrEqual(1.51);
  });

  it('is exact all around with no wobble or overdraw', () => {
    const still = { ...STYLE, wobble: 0, cornerOverdraw: 0 };
    for (const [x, y] of strokes(sketchRect(BAR, still, 'a', { side: 'top' })).flat()) {
      const isOnSide = [x - BAR.x, x - BAR.x - BAR.width, y - BAR.y, y - BAR.y - BAR.height].some(off => Math.abs(off) < 0.01);
      expect(isOnSide).toBe(true);
    }
  });

  it('draws nothing for a bar with no length yet', () => {
    expect(sketchRect({ ...BAR, height: 0 }, STYLE, 'a')).toBe('');
    expect(sketchHatch({ ...BAR, height: 0 }, STYLE, 'a')).toBe('');
  });
});

describe('sketchHatch', () => {
  it('starts and ends its lines on the bar\'s edges, within a pixel', () => {
    for (const fillStyle of ['hatching', 'crossHatch', 'zigzag'] as const) {
      const d = sketchHatch(BAR, { ...WILD, fillStyle }, 'a');
      expect(isDrawable(d)).toBe(true);
      const ends = strokes(d).flatMap(s => [s[0], s.at(-1)]);
      expect(ends.length).toBeGreaterThan(20);
      for (const [x, y] of ends) {
        expect(x).toBeGreaterThanOrEqual(BAR.x - 1.01);
        expect(x).toBeLessThanOrEqual(BAR.x + BAR.width + 1.01);
        expect(y).toBeGreaterThanOrEqual(BAR.y - 1.01);
        expect(y).toBeLessThanOrEqual(BAR.y + BAR.height + 1.01);
      }
    }
  });

  it('has more lines with a smaller gap, and twice as many crossed', () => {
    const count = (style: Partial<SketchStyle>) => strokes(sketchHatch(BAR, { ...STYLE, ...style }, 'a')).length;
    expect(count({ hatchGap: 4 })).toBeGreaterThan(count({ hatchGap: 8 }));
    expect(count({ fillStyle: 'crossHatch' })).toBeGreaterThan(count({}) * 1.5);
    expect(count({ fillStyle: 'solid' })).toBe(0);
    expect(count({ fillStyle: 'none' })).toBe(0);
    // Not forever
    expect(count({ hatchGap: 0 })).toBeLessThan(200);
  });

  it('runs in its own direction for each color, in order', () => {
    const plain = { ...STYLE, wobble: 0 };
    // From level, counterclockwise, as compass directions read on a page
    const directionOf = (color: number, draw = (c: number) => sketchHatch(BAR, plain, 'a', c)) => {
      const angles = strokes(draw(color)).filter(s => Math.hypot(s.at(-1)![0] - s[0][0], s.at(-1)![1] - s[0][1]) > 15)
        .map(s => (Math.atan2(s[0][1] - s.at(-1)![1], s.at(-1)![0] - s[0][0]) * 180 / Math.PI + 360) % 180);
      expect(angles.length).toBeGreaterThan(0);
      for (const angle of angles) expect(Math.abs(angle - angles[0])).toBeLessThan(0.5);
      return Math.round(angles[0] * 2) / 2;
    };
    const NE = 45, E = 0, SE = 135, N = 90, NNE = 67.5, ENE = 22.5, ESE = 157.5, SSE = 112.5;
    expect(Array.from({ length: 9 }, (_, color) => directionOf(color))).toEqual([NE, E, SE, N, NNE, ENE, ESE, SSE, NE]);
    const pie = { x: 100, y: 100, r: 80, innerR: 0, start: 0, sweep: 1.2 };
    expect(directionOf(2, c => sketchSectorHatch(pie, plain, 'a', c))).toBe(SE);
    expect(directionOf(2, c => sketchCircleHatch(30, plain, 'a', c))).toBe(SE);
  });

  it('keeps the lines it has as a bar grows', () => {
    // A bar grows up from its base, so its top moves
    const at = (height: number) => sketchHatch({ x: 40, y: 230 - height, width: 50, height }, STYLE, 'a').split('M').slice(1);
    const [shorter, taller] = [at(150), at(151)];
    // All but the few at the edge that moved
    expect(shorter.filter(d => taller.includes(d)).length).toBeGreaterThan(shorter.length - 10);
  });
});

describe('slices', () => {
  const PIE: SketchSector = { x: 100, y: 100, r: 80, innerR: 0, start: -Math.PI / 2, sweep: 1.2 };
  const DONUT: SketchSector = { ...PIE, innerR: 40, sweep: 4.5 };
  const FILLS = ['hatching', 'crossHatch', 'zigzag'] as const;

  /** How far a point is outside a slice, in pixels: 0 if it's inside */
  const outsideBy = (slice: SketchSector, [x, y]: number[]) => {
    const [dx, dy] = [x - slice.x, y - slice.y];
    const distance = Math.hypot(dx, dy);
    const turn = 2 * Math.PI;
    const angle = (((Math.atan2(dy, dx) - slice.start) % turn) + turn) % turn;
    const past = Math.min(angle - slice.sweep, turn - angle);
    return Math.max(0, distance - slice.r, slice.innerR - distance,
      past > 0 ? distance * Math.sin(Math.min(past, Math.PI / 2)) : 0);
  };

  it('are true circles with no wobble', () => {
    const d = sketchSector({ ...DONUT, sweep: 2 * Math.PI }, { ...STYLE, wobble: 0, isDoubleStroke: false }, 'a');
    const [outer, hole, ...rest] = d.split('M').slice(1).map(part => part.split(/[C ]/).map(pair => pair.split(',').map(Number)));
    // A whole circle has no sides
    expect(rest).toEqual([]);
    const radii = (points: number[][]) => points.filter((_, i) => i % 3 === 0).map(([x, y]) => Math.hypot(x - 100, y - 100));
    for (const r of radii(outer)) expect(r).toBeCloseTo(80, 1);
    for (const r of radii(hole)) expect(r).toBeCloseTo(40, 1);
  });

  it('have sides within a few pixels of the true angle, however rough', () => {
    for (const key of KEYS) {
      const sides = strokes(sketchSector(PIE, { ...WILD, isDoubleStroke: false }, key)).slice(1);
      expect(sides).toHaveLength(2);
      // The first side goes straight up from the center
      for (const [x] of sides[0]) expect(Math.abs(x - 100)).toBeLessThanOrEqual(2.01);
    }
  });

  it('have sides that go past the center and the rim with more overdraw, or stop short', () => {
    const endsOf = (cornerOverdraw: number) => KEYS.flatMap(key => {
      const [, side] = strokes(sketchSector(PIE, { ...STYLE, wobble: 0, isDoubleStroke: false, cornerOverdraw }, key));
      return [side[0][1] - 100, side.at(-1)![1] - 20];
    });
    for (const off of endsOf(0)) expect(off).toBeCloseTo(0, 1);
    expect(Math.max(...endsOf(5))).toBeGreaterThan(4);
    expect(Math.min(...endsOf(5))).toBeLessThan(-4);
  });

  it('keep their hatching inside, and out of a donut\'s hole', () => {
    for (const slice of [PIE, DONUT, { ...PIE, sweep: 4.5 }]) {
      for (const fillStyle of FILLS) {
        const drawn = strokes(sketchSectorHatch(slice, { ...STYLE, wobble: 0, fillStyle }, 'a'));
        expect(drawn.length).toBeGreaterThan(10);
        for (const line of drawn) {
          const [start, end] = [line[0], line.at(-1)!];
          for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const point = [0, 1].map(i => start[i] + (end[i] - start[i]) * t);
            // Zigzags cut the corner a little where a slice's edge turns
            expect(outsideBy(slice, point), `${fillStyle} ${point}`).toBeLessThan(fillStyle === 'zigzag' ? 3 : 0.2);
          }
        }
      }
    }
  });

  it('draw nothing before they open, and something at every size', () => {
    expect(sketchSector({ ...PIE, sweep: 0 }, STYLE, 'a')).toBe('');
    expect(sketchSectorHatch({ ...PIE, sweep: 0 }, STYLE, 'a')).toBe('');
    for (const sweep of [0.001, 1, Math.PI, 5, 2 * Math.PI]) {
      const d = sketchSector({ ...DONUT, sweep }, WILD, 'a') + sketchSectorHatch({ ...DONUT, sweep }, WILD, 'a');
      expect(d).not.toBe('');
      expect(isDrawable(d)).toBe(true);
    }
  });
});

describe('sketched symbols', () => {
  const SHAPES = { square: squareInfo, diamond: diamondInfo, up: triangleUpInfo, down: triangleDownInfo, plus: plusInfo, x: xInfo, star: starInfo };

  it('have the corners of the plain ones', () => {
    const counts = Object.entries(SHAPES).map(([name, info]) => [name, cornersOfPath(info().path).length]);
    expect(Object.fromEntries(counts)).toEqual({ square: 4, diamond: 4, up: 3, down: 3, plus: 12, x: 12, star: 10 });
    expect(cornersOfPath(squareInfo().path)).toEqual([{ x: -5, y: -5 }, { x: 5, y: -5 }, { x: 5, y: 5 }, { x: -5, y: 5 }]);
    // Their paths are as wide as they say they are, so none was misread
    for (const info of [squareInfo, diamondInfo, triangleUpInfo, triangleDownInfo, plusInfo]) {
      const { path, baseWidth } = info();
      const xs = cornersOfPath(path).map(({ x }) => x);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(baseWidth, 1);
    }
  });

  it('are the plain shape with no wobble or overdraw', () => {
    const plain = { ...STYLE, wobble: 0, isDoubleStroke: false, cornerOverdraw: 0 };
    const corners = cornersOfPath(squareInfo().path);
    expect(strokes(sketchPolygon(corners, plain, 'a')).map(s => s[0])).toEqual([[-5, -5], [5, -5], [5, 5], [-5, 5]]);
    const [circle] = strokes(sketchCircle(5, plain, 'a'));
    for (const [x, y] of circle.filter((_, i) => i % 3 === 0)) expect(Math.hypot(x, y)).toBeCloseTo(5, 1);
  });

  it('can be hatched, inside their edges, with at least a couple of lines when small', () => {
    const plain = { ...STYLE, wobble: 0 };
    for (const r of [4, 10, 60]) {
      for (let color = 0; color < 8; color++) {
        const drawn = strokes(sketchCircleHatch(r, plain, 'a', color));
        expect(drawn.length).toBeGreaterThanOrEqual(2);
        for (const [x, y] of drawn.flat()) expect(Math.hypot(x, y)).toBeLessThanOrEqual(r + 0.02);
      }
    }
    expect(strokes(sketchPolygonHatch(cornersOfPath(starInfo(2000).path), plain, 'a')).length).toBeGreaterThan(3);
    expect(sketchCircleHatch(10, { ...STYLE, fillStyle: 'solid' }, 'a')).toBe('');
  });

  it('keep their shape, however rough', () => {
    for (const key of KEYS) {
      for (const info of Object.values(SHAPES)) {
        const corners = cornersOfPath(info().path);
        const drawn = strokes(sketchPolygon(corners, { ...WILD, isDoubleStroke: false }, key));
        drawn.forEach(([start], i) =>
          expect(Math.hypot(start[0] - corners[i].x, start[1] - corners[i].y)).toBeLessThanOrEqual(1.43 + STYLE.cornerOverdraw));
      }
      for (const [x, y] of strokes(sketchCircle(5, WILD, key)).flatMap(s => s.filter((_, i) => i % 3 === 0))) {
        expect(Math.abs(Math.hypot(x, y) - 5)).toBeLessThanOrEqual(0.52);
      }
    }
  });
});

describe('dots', () => {
  const DOTTED: SketchStyle = { ...STYLE, fillStyle: 'dots', hatchWidth: 1.5 };
  /** Each dot's corners */
  const dotsOf = (d: string) => d.split('M').slice(1).map(part =>
    part.replace('Z', '').split('L').map(pair => pair.split(',').map(Number)));

  it('stay whole, inside the shape, however rough', () => {
    for (let color = 0; color < 8; color++) {
      const { d, width } = rectHatch(BAR, { ...DOTTED, wobble: 4 }, 'a', color);
      expect(isDrawable(d)).toBe(true);
      expect(dotsOf(d).length).toBeGreaterThan(20);
      for (const [x, y] of dotsOf(d).flat()) {
        expect(x - width / 2).toBeGreaterThanOrEqual(BAR.x - 0.02);
        expect(x + width / 2).toBeLessThanOrEqual(BAR.x + BAR.width + 0.02);
        expect(y - width / 2).toBeGreaterThanOrEqual(BAR.y - 0.02);
        expect(y + width / 2).toBeLessThanOrEqual(BAR.y + BAR.height + 0.02);
      }
    }
    const donut: SketchSector = { x: 100, y: 100, r: 80, innerR: 40, start: 0, sweep: 4.5 };
    for (const [x, y] of dotsOf(sketchSectorHatch(donut, DOTTED, 'a')).flat()) {
      expect(Math.hypot(x - 100, y - 100)).toBeGreaterThan(40);
      expect(Math.hypot(x - 100, y - 100)).toBeLessThan(80);
    }
  });

  it('have a size and spacing of their own for each color', () => {
    const looks = Array.from({ length: 9 }, (_, color) => {
      const { d, width } = rectHatch(BAR, DOTTED, 'a', color);
      return `${width.toFixed(2)} ${dotsOf(d).length}`;
    });
    expect(new Set(looks.slice(0, 8)).size).toBe(8);
    expect(looks[8]).toBe(looks[0]);
  });

  it('never run together into a solid fill', () => {
    // A dot is twice as wide as its line, and never more than 0.7 of the space
    // from one to the next, which is at least 3 here
    for (let color = 0; color < 8; color++) {
      expect(rectHatch(BAR, { ...DOTTED, hatchGap: 2, hatchWidth: 20 }, 'a', color).width * 2).toBeLessThan(4);
    }
  });

  it('stay put as a bar grows', () => {
    const at = (height: number) => dotsOf(sketchHatch({ x: 40, y: 230 - height, width: 50, height }, DOTTED, 'a')).map(String);
    const taller = new Set(at(170));
    expect(at(150).every(d => taller.has(d))).toBe(true);
  });

  it('are always in a symbol, even a small one, since an empty bubble means something else', () => {
    for (const r of [1, 2, 4, 10]) {
      for (let color = 0; color < 8; color++) expect(sketchCircleHatch(r, DOTTED, 'a', color), `${r} ${color}`).not.toBe('');
    }
    for (const info of [squareInfo, diamondInfo, triangleUpInfo, triangleDownInfo, plusInfo, xInfo, starInfo]) {
      for (let color = 0; color < 8; color++) expect(sketchPolygonHatch(cornersOfPath(info().path), DOTTED, 'a', color)).not.toBe('');
    }
  });

  it('are none for a shape with no size', () => {
    expect(sketchHatch({ ...BAR, height: 0 }, DOTTED, 'a')).toBe('');
    expect(sketchHatch(BAR, { ...DOTTED, hatchWidth: 0 }, 'a')).toBe('');
  });
});

describe('the mixed fill', () => {
  const draw = (fillStyle: SketchFill, color: number) => sketchHatch(BAR, { ...STYLE, fillStyle }, 'a', color);

  it('gives each color the next fill, and a new direction or dots when one comes around again', () => {
    expect(draw('mixed', 0)).toBe(draw('hatching', 0));
    expect(draw('mixed', 1)).toBe(draw('zigzag', 1));
    expect(draw('mixed', 2)).toBe(draw('dots', 0));
    expect(draw('mixed', 3)).toBe(draw('crossHatch', 3));
    expect(draw('mixed', 4)).toBe(draw('hatching', 1));
    expect(draw('mixed', 6)).toBe(draw('dots', 1));
    expect(new Set(Array.from({ length: 16 }, (_, color) => draw('mixed', color))).size).toBe(16);
  });
});
