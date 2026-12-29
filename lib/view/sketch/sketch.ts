// SKETCH: paths that look drawn by hand: wobbly lines, hatching, and dots. Only
// numbers in and path data out, with nothing of the page or the chart, so it
// can be tested on its own.
//
// The random numbers come from a seed made from a key, such as a data
// point's id. The same key always gives the same drawing, since a chart is
// drawn again and again (on every frame of an animation, and on every visit
// to a point) and mustn't shimmer.
//
// Lines are drawn by hand_line.ts.
//
// With thanks to Rough.js (https://roughjs.com) and roughViz
// (https://github.com/jwilber/roughViz), whose look inspired this one.

import { fixed } from '../../common/utils';
import { stroke, type LineHalf } from './hand_line';

/** 'mixed' gives each color one of the others (MIXED_FILLS) */
export type SketchFill = 'hatching' | 'crossHatch' | 'zigzag' | 'dots' | 'mixed' | 'solid' | 'none';

/** How things are sketched: the sketching.* settings */
export interface SketchStyle {
  /** How far lines wander: 0 is straight, 1 is a careful hand */
  wobble: number;
  /** How much lines bend along their length */
  bend: number;
  /** Whether each line is drawn twice, slightly apart */
  isDoubleStroke: boolean;
  /** How far a shape's sides may go past its corners, or stop short of them, in pixels */
  cornerOverdraw: number;
  fillStyle: SketchFill;
  /** Pixels between hatch lines; dots are spaced by it too */
  hatchGap: number;
  /** Hatch lines' width, in pixels; dots are sized by it too */
  hatchWidth: number;
}

/** What fills a shape, hatching or dots: path data, and how wide to draw it. No path for the fills that are neither. */
export interface SketchHatch {
  d: string;
  width: number;
}

export interface SketchPoint {
  x: number;
  y: number;
}

export type SketchSide = 'top' | 'right' | 'bottom' | 'left';

export interface SketchRect extends SketchPoint {
  width: number;
  height: number;
}

/** How far a line may stray, in pixels */
export interface StrayLimits {
  /** At its ends (0: it starts and ends exactly on its points) */
  ends: number;
  /** Between them */
  middle: number;
}

// The most a shape's corners may stray
const STEADY = 1;
// Each color's hatching has its own direction, in this order, and then from
// the start again. In degrees, clockwise from level, as the page's angles go.
const HATCH_ANGLES = [
  -45, // NE-SW
  0, // E-W
  45, // SE-NW
  90, // N-S
  -67.5, // NNE-SSW
  -22.5, // ENE-WSW
  22.5, // ESE-WNW
  67.5, // SSE-NNW
];
// Each color's dots have their own size and spacing, in this order, and then
// from the start again
const DOTS = [
  { size: 1, gap: 1 },
  { size: 1.7, gap: 1.6 }, // large, and far apart
  { size: 0.65, gap: 0.75 }, // small, and close
  { size: 1.5, gap: 1.15 }, // large, and close
  { size: 0.65, gap: 1.3 }, // small, and far apart
  { size: 2.2, gap: 2.1 }, // very large, and very far apart
  { size: 1, gap: 1.6 }, // far apart
  { size: 1.2, gap: 0.9 }, // close
];
// A dot's width, for a hatch line's, and the space from one to the next, for
// the space between hatch lines
const DOT_SIZE = 2.2;
const DOT_GAP = 1.25;
// Dots closer than this are slow to draw
const MIN_DOT_GAP = 3;
// The most of the space from one to the next that a dot may take
const MAX_DOT_PART = 0.7;
// The fills that 'mixed' cycles through, one for each color. No two in a row
// look alike.
const MIXED_FILLS = ['hatching', 'zigzag', 'dots', 'crossHatch'] as const;
// Closer lines than this are a solid fill, and slow to draw
const MIN_HATCH_GAP = 2;

/** A seed for `key`: the same for the same key (the FNV-1a hash) */
export function seedFor(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/** Random numbers from 0 to 1, the same ones for the same key (mulberry32, which is in the public domain) */
export function randomFor(key: string): () => number {
  let state = seedFor(key);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
}

// The most a side may go past its corners, as a part of its length
const CORNER_PART = 1 / 8;

/** How far a side this long may go past its corners, or stop short of them */
const cornerSlip = (style: SketchStyle, length: number) => Math.min(style.cornerOverdraw, length * CORNER_PART);

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

function line(a: SketchPoint, b: SketchPoint, style: SketchStyle, key: string, limits: StrayLimits, half?: LineHalf): string {
  const random = randomFor(key);
  if (!style.isDoubleStroke) return stroke(a, b, style, random, limits, half);
  // A line in halves is a projected one (uncertain_line.ts), and has to look
  // sketchy every time, so its two strokes go to different sides
  return stroke(a, b, style, random, limits, half, half && 1) + stroke(a, b, style, random, limits, half, half && -1);
}

/**
 * Half of a line, from one point to another, that's drawn in two pieces. It
 * passes exactly through the points at its ends, but not through its middle,
 * where the halves join. Give both halves the same key.
 * @param from - The half's start, and `to`, its end, if the line were straight
 */
export function sketchHalfLine(from: SketchPoint, to: SketchPoint, half: LineHalf, style: SketchStyle, key: string): string {
  const beyond = (end: SketchPoint, middle: SketchPoint) => ({ x: 2 * middle.x - end.x, y: 2 * middle.y - end.y });
  const [a, b] = half === 'first' ? [from, beyond(from, to)] : [beyond(to, from), to];
  return line(a, b, style, key, { ends: 0, middle: Infinity }, half);
}

/**
 * A line through `points`. It wanders between them but passes exactly
 * through each, so a data point stays where its value is, and lines that
 * share a point meet.
 * @param stray - The most it may stray between them, in pixels
 */
export function sketchLine(points: readonly SketchPoint[], style: SketchStyle, key: string, stray = Infinity): string {
  return points.slice(1).map((point, i) =>
    line(points[i], point, style, `${key}/${i}`, { ends: 0, middle: stray })).join('');
}

/** A bar's value edge: which side it is, and how far inside the bar its second stroke may wander, in pixels */
export interface ValueEdge {
  side: SketchSide;
  under?: number;
}

// The most a side stops short of a bar's value edge, in pixels: with more, there'd be a gap
const MOST_SHORT_OF_VALUE = 1.5;
// How far inside a bar the second stroke of its value edge may wander
const EDGE_UNDER = 1.5;

/**
 * A rectangle's outline. Its sides go a little past its corners, or stop a
 * little short. On a bar, the value edge is exactly at the value. If lines are
 * drawn twice, its second stroke is just inside the bar. Nothing goes past it.
 */
export function sketchRect(rect: SketchRect, style: SketchStyle, key: string, edge?: ValueEdge): string {
  if (!(rect.width > 0 && rect.height > 0)) return '';
  const { x, y, width, height } = rect;
  const [tl, tr] = [{ x, y }, { x: x + width, y }];
  const [bl, br] = [{ x, y: y + height }, { x: x + width, y: y + height }];
  // Clockwise, so the inside is always to the right of the way they go
  const sides: [SketchSide, SketchPoint, SketchPoint][] =
    [['top', tl, tr], ['right', tr, br], ['bottom', br, bl], ['left', bl, tl]];
  const roughness = Math.min(1, style.wobble);
  return sides.map(([side, a, b], i) => {
    const random = randomFor(`${key}/${side}`);
    // Numbers of their own, as for sideLine()
    const corners = randomFor(`${key}/${side}/corners`);
    const either = () => random() * 2 - 1;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length];
    const slip = cornerSlip(style, length);
    const across = roughness * Math.min(STEADY, length * CORNER_PART);
    const isValue = side === edge?.side;
    // Whether the side before this one, or after, is the value edge
    const [startsAtValue, endsAtValue] = [sides[(i + 3) % 4][0], sides[(i + 1) % 4][0]].map(next => next === edge?.side);
    // How far past a corner: at the value edge, only short of it
    const past = (isAtValue: boolean) =>
      isAtValue ? -corners() * Math.min(slip, MOST_SHORT_OF_VALUE) : (corners() * 2 - 1) * slip;

    const once = (isSecond: boolean): string => {
      let [insetA, insetB] = [0, 0];
      let middle = Infinity;
      if (!isValue) {
        [insetA, insetB] = [either() * across, either() * across];
      } else if (isSecond) {
        const under = roughness * Math.min(edge?.under ?? EDGE_UNDER, (side === 'top' || side === 'bottom' ? height : width) / 2);
        [insetA, insetB] = [random(), random()].map(part => under * (0.2 + part * 0.6));
        // Never past the value, nor further inside than it may be
        middle = Math.min(insetA, insetB, under - Math.max(insetA, insetB));
      } else {
        middle = 0;
      }
      const [before, after] = [past(startsAtValue), past(endsAtValue)];
      return stroke(
        { x: a.x - dx * before - dy * insetA, y: a.y - dy * before + dx * insetA },
        { x: b.x + dx * after - dy * insetB, y: b.y + dy * after + dx * insetB },
        style, random, { ends: 0, middle });
    };
    return once(false) + (style.isDoubleStroke ? once(true) : '');
  }).join('');
}

/** A straight side of a shape. Each of its strokes goes a little past its corners, or stops a little short. */
function sideLine(a: SketchPoint, b: SketchPoint, style: SketchStyle, key: string, limits: StrayLimits): string {
  const random = randomFor(key);
  // Numbers of their own, so that the rest of the line stays put when the overdraw changes
  const corners = randomFor(`${key}/corners`);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!length) return '';
  const slip = cornerSlip(style, length);
  const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length];
  const once = () => {
    const [before, after] = [corners(), corners()].map(each => (each * 2 - 1) * slip);
    return stroke({ x: a.x - dx * before, y: a.y - dy * before }, { x: b.x + dx * after, y: b.y + dy * after },
      style, random, limits);
  };
  return once() + (style.isDoubleStroke ? once() : '');
}

const cornersOf = ({ x, y, width, height }: SketchRect): SketchPoint[] =>
  [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];

/** The parts of a line, through `p` toward (dx, dy), that are inside a polygon, in order along it */
function within(corners: readonly SketchPoint[], p: SketchPoint, dx: number, dy: number): [SketchPoint, SketchPoint][] {
  // Which side of the line a corner is on, and how far
  const side = (c: SketchPoint) => (c.y - p.y) * dx - (c.x - p.x) * dy;
  const crossings: number[] = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const [sideA, sideB] = [side(a), side(b)];
    if ((sideA < 0) === (sideB < 0)) return;
    const t = sideA / (sideA - sideB);
    crossings.push((a.x + (b.x - a.x) * t - p.x) * dx + (a.y + (b.y - a.y) * t - p.y) * dy);
  });
  crossings.sort((a, b) => a - b);
  const at = (t: number) => ({ x: p.x + dx * t, y: p.y + dy * t });
  // It goes in at one crossing and out at the next
  return Array.from({ length: Math.floor(crossings.length / 2) }, (_, i) =>
    [at(crossings[2 * i]), at(crossings[2 * i + 1])]);
}

/** A hatch line, and its name, which its random numbers come from */
interface HatchLine {
  id: string;
  /** Whether it's in one piece, not broken by a gap in the shape, such as a donut's hole */
  isWhole: boolean;
  ends: [SketchPoint, SketchPoint];
}

function hatchLines(corners: readonly SketchPoint[], style: SketchStyle, key: string, degrees: number): HatchLine[] {
  const angle = degrees * Math.PI / 180;
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const gap = Math.max(MIN_HATCH_GAP, style.hatchGap);
  // Lines are numbered from the chart's corner, not the shape's, and each
  // has its own random numbers. So a bar that grows uncovers more lines, and
  // the ones already there stay put.
  const distances = corners.map(({ x, y }) => y * dx - x * dy);
  const lines: HatchLine[] = [];
  const last = Math.floor(Math.max(...distances) / gap);
  for (let i = Math.ceil(Math.min(...distances) / gap); i <= last; i++) {
    const uneven = (randomFor(`${key}/${degrees}/${i}`)() - 0.5) * Math.min(style.wobble, 2) * 0.3;
    const distance = (i + uneven) * gap;
    const parts = within(corners, { x: -dy * distance, y: dx * distance }, dx, dy);
    parts.forEach((ends, part) =>
      lines.push({ id: part ? `${i}.${part}` : `${i}`, isWhole: parts.length === 1, ends }));
  }
  return lines;
}

/** How far inside a polygon a point is: less than 0 if it's outside */
function depth(corners: readonly SketchPoint[], { x, y }: SketchPoint): number {
  let isInside = false;
  let nearest = Infinity;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    if ((a.y > y) !== (b.y > y) && x < a.x + dx * (y - a.y) / dy) isInside = !isInside;
    // The nearest point of this side
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    nearest = Math.min(nearest, Math.hypot(a.x + dx * t - x, a.y + dy * t - y));
  });
  return isInside ? nearest : -nearest;
}

// Corners in the loop that makes a dot
const DOT_CORNERS = 5;

/**
 * A dot, no more than `size` wide: a tiny uneven loop, drawn with a line
 * half as wide as the dot, which fills it in.
 */
function dot({ x, y }: SketchPoint, size: number, wobble: number, random: () => number): string {
  const turn = random() * FULL_TURN;
  const uneven = Math.min(1, wobble * 0.6);
  return Array.from({ length: DOT_CORNERS }, (_, i) => {
    const corner = onCircle({ x, y }, size / 4 * (1 - random() * uneven), turn + i * FULL_TURN / DOT_CORNERS);
    return `${i ? 'L' : 'M'}${fixed`${corner.x},${corner.y}`}`;
  }).join('') + 'Z';
}

function dots(corners: readonly SketchPoint[], style: SketchStyle, key: string, variant: number): SketchHatch {
  const kind = DOTS[variant % DOTS.length];
  const gap = Math.max(MIN_DOT_GAP, style.hatchGap * DOT_GAP * kind.gap);
  const size = Math.min(style.hatchWidth * DOT_SIZE * kind.size, gap * MAX_DOT_PART);
  if (!(size > 0)) return NO_HATCH;
  const rowGap = gap * Math.sqrt(3) / 2;
  const reach = gap * 0.15 * Math.min(style.wobble, 1.5);
  const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let d = '';
  // Numbered from the chart's corner, as hatch lines are, so that a bar that
  // grows uncovers more, and the ones already there stay put
  for (let row = Math.floor(top / rowGap); row <= Math.ceil(bottom / rowGap); row++) {
    // Every other row is moved over by half
    const over = row & 1 ? 0.5 : 0;
    for (let i = Math.floor(left / gap - over); i <= Math.ceil(right / gap - over); i++) {
      const random = randomFor(`${key}/dot/${row}/${i}`);
      const stray = () => (random() * 2 - 1) * reach;
      const at = { x: (i + over) * gap + stray(), y: row * rowGap + stray() };
      // Only whole dots, so that none crosses the edge
      if (depth(corners, at) >= size / 2) d += dot(at, size, style.wobble, random);
    }
  }
  if (d) return { d, width: size / 2 };
  // Too small for any of them: one in the middle, as big as fits, since a
  // bubble with nothing in it means something else
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  const fits = Math.min(size, depth(corners, middle) * 2);
  return fits > 0 ? { d: dot(middle, fits, style.wobble, randomFor(`${key}/dot`)), width: fits / 2 } : NO_HATCH;
}

const NO_HATCH: SketchHatch = { d: '', width: 0 };

function hatch(corners: readonly SketchPoint[], style: SketchStyle, key: string, color: number, isExact = false): SketchHatch {
  if (style.fillStyle === 'mixed') {
    const count = MIXED_FILLS.length;
    const kind = color % count;
    const fillStyle = MIXED_FILLS[kind];
    // Which of its directions, or sizes of dots: the next one each time the
    // fill comes around. Lines also start from a different one for each
    // fill, so that zigzags don't run the same way as the hatching before.
    const variant = Math.floor(color / count) + (fillStyle === 'dots' ? 0 : kind);
    return hatch(corners, { ...style, fillStyle }, key, variant, isExact);
  }
  if (style.fillStyle === 'dots') return dots(corners, style, key, color);
  if (style.fillStyle === 'solid' || style.fillStyle === 'none') return NO_HATCH;
  const single = { ...style, isDoubleStroke: false };
  const limits = { ends: isExact ? 0 : STEADY, middle: Math.max(MIN_HATCH_GAP, style.hatchGap) / 3 };
  // A zigzag's joins run along the edges
  const joinLimits = isExact ? { ends: 0, middle: 0 } : limits;
  const draw = (degrees: number) => {
    const lines = hatchLines(corners, style, key, degrees);
    // Zigzag: from the end of each line to the start of the next, but not
    // across a gap in the shape
    const joins = style.fillStyle !== 'zigzag' ? []
      : lines.slice(1).flatMap(({ id, isWhole, ends }, i): HatchLine[] => isWhole && lines[i].isWhole
        ? [{ id: `${id}/join`, isWhole, ends: [lines[i].ends[1], ends[0]] }] : []);
    const drawAll = (all: HatchLine[], stray: StrayLimits) => all.map(({ id, ends: [a, b] }) =>
      line(a, b, single, `${key}/${degrees}/${id}/line`, stray)).join('');
    return drawAll(lines, limits) + drawAll(joins, joinLimits);
  };
  const angle = HATCH_ANGLES[color % HATCH_ANGLES.length];
  return { d: draw(angle) + (style.fillStyle === 'crossHatch' ? draw(angle + 90) : ''), width: style.hatchWidth };
}

/**
 * Hatching, or dots, that fill a rectangle.
 * @param color - Which color it's in (0 is the first), for its direction, or its dots' size
 * @param isExact - Whether its lines stop exactly at the edges, or can stray past them a little
 */
export function sketchHatch(rect: SketchRect, style: SketchStyle, key: string, color = 0, isExact = false): SketchHatch {
  return rect.width > 0 && rect.height > 0 ? hatch(cornersOf(rect), style, key, color, isExact) : NO_HATCH;
}

/** A slice of a pie, or of a donut. Angles are in radians, clockwise from the right. */
export interface SketchSector extends SketchPoint {
  r: number;
  /** The hole's radius: 0 for a pie */
  innerR: number;
  start: number;
  sweep: number;
}

const FULL_TURN = 2 * Math.PI;
// How far apart an arc's wobbles are
const ARC_STEP = Math.PI / 9;
// How closely hatching follows an arc
const ARC_CORNER = Math.PI / 60;
// The most a slice's straight sides may stray: its angle is its value
const SIDE_STRAY = 2;

const onCircle = (center: SketchPoint, r: number, angle: number): SketchPoint =>
  ({ x: center.x + r * Math.cos(angle), y: center.y + r * Math.sin(angle) });

/** An arc whose radius wanders a little, every `step`. Its wobbles are set from its start, so they stay put as it grows. */
function arcStroke(center: SketchPoint, r: number, start: number, sweep: number, style: SketchStyle, random: () => number, step = ARC_STEP): string {
  const reach = Math.min(style.wobble * 1.5, r / 10);
  const count = Math.max(1, Math.ceil(sweep / step - 1e-9));
  const joints = Array.from({ length: count + 1 }, (_, i) => {
    const angle = start + Math.min(i * step, sweep);
    const stray = (random() * 2 - 1) * reach;
    // Its ends meet the slice's sides
    const radius = r + (i === 0 || i === count ? clamp(stray, STEADY) : stray);
    return { angle, radius, ...onCircle(center, radius, angle) };
  });
  // Curves that leave each joint at right angles to the radius, so they join
  // smoothly, and with no wobble make a circle
  return fixed`M${joints[0].x},${joints[0].y}` + joints.slice(1).map((to, i) => {
    const from = joints[i];
    const handle = 4 / 3 * Math.tan((to.angle - from.angle) / 4);
    const c1x = from.x - Math.sin(from.angle) * from.radius * handle;
    const c1y = from.y + Math.cos(from.angle) * from.radius * handle;
    const c2x = to.x + Math.sin(to.angle) * to.radius * handle;
    const c2y = to.y - Math.cos(to.angle) * to.radius * handle;
    return fixed`C${c1x},${c1y} ${c2x},${c2y} ${to.x},${to.y}`;
  }).join('');
}

// How far apart a symbol's wobbles are: it's small, so more would look ragged
const SYMBOL_ARC_STEP = Math.PI / 3;
// The most a symbol's sides may stray, in pixels, and as a part of their
// length, so that its shape can still be told from the others
const SYMBOL_STRAY = 2;
const SYMBOL_STRAY_PART = 1 / 8;

/** A round symbol's outline, around (0, 0) */
export function sketchCircle(r: number, style: SketchStyle, key: string): string {
  if (!(r > 0)) return '';
  const random = randomFor(key);
  // Each stroke starts somewhere else, so their ends don't show as a corner
  const once = () => arcStroke({ x: 0, y: 0 }, r, random() * FULL_TURN, FULL_TURN, style, random, SYMBOL_ARC_STEP);
  return style.isDoubleStroke ? once() + once() : once();
}

/** The outline of a symbol with corners */
export function sketchPolygon(corners: readonly SketchPoint[], style: SketchStyle, key: string): string {
  return corners.map((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const stray = Math.min(SYMBOL_STRAY, Math.hypot(b.x - a.x, b.y - a.y) * SYMBOL_STRAY_PART);
    return sideLine(a, b, style, `${key}/${i}`, { ends: Math.min(STEADY, stray), middle: stray });
  }).join('');
}

// Small symbols get closer lines, so that each has about this many or more
const SYMBOL_HATCHES = 3;

/** Hatching, or dots, that fill a symbol with corners */
export function sketchPolygonHatch(corners: readonly SketchPoint[], style: SketchStyle, key: string, color = 0): SketchHatch {
  const xs = corners.map(({ x }) => x);
  const width = Math.max(...xs) - Math.min(...xs);
  if (!(width > 0)) return NO_HATCH;
  return hatch(corners, { ...style, hatchGap: Math.min(style.hatchGap, width / SYMBOL_HATCHES) }, key, color);
}

/** Hatching, or dots, that fill a round symbol, around (0, 0) */
export function sketchCircleHatch(r: number, style: SketchStyle, key: string, color = 0): SketchHatch {
  const count = Math.round(FULL_TURN / ARC_CORNER);
  const corners = Array.from({ length: count }, (_, i) => onCircle({ x: 0, y: 0 }, r, i * ARC_CORNER));
  return sketchPolygonHatch(corners, style, key, color);
}

const isDrawn = ({ r, sweep }: SketchSector) => r > 0 && sweep > 0;

/** A slice's outline: its arc, its sides, and the edge of the hole */
export function sketchSector(sector: SketchSector, style: SketchStyle, key: string): string {
  if (!isDrawn(sector)) return '';
  const { r, innerR, start } = sector;
  const sweep = Math.min(sector.sweep, FULL_TURN);
  const arc = (radius: number, name: string) => {
    const random = randomFor(`${key}/${name}`);
    const first = arcStroke(sector, radius, start, sweep, style, random);
    return style.isDoubleStroke ? first + arcStroke(sector, radius, start, sweep, style, random) : first;
  };
  const side = (angle: number, name: string) =>
    sideLine(onCircle(sector, innerR, angle), onCircle(sector, r, angle), style, `${key}/${name}`,
      { ends: STEADY, middle: SIDE_STRAY });
  return arc(r, 'arc')
    + (innerR > 0 ? arc(innerR, 'hole') : '')
    // A whole circle has no sides
    + (sweep < FULL_TURN - 1e-6 ? side(start, 'start') + side(start + sweep, 'end') : '');
}

/** Hatching, or dots, that fill a slice */
export function sketchSectorHatch(sector: SketchSector, style: SketchStyle, key: string, color = 0): SketchHatch {
  if (!isDrawn(sector)) return NO_HATCH;
  const { r, innerR, start } = sector;
  const sweep = Math.min(sector.sweep, FULL_TURN);
  const count = Math.ceil(sweep / ARC_CORNER);
  const arc = (radius: number) => Array.from({ length: count + 1 }, (_, i) =>
    onCircle(sector, radius, start + sweep * i / count));
  // Out along the arc, and back along the hole (or to the center)
  return hatch([...arc(r), ...(innerR > 0 ? arc(innerR).reverse() : [{ x: sector.x, y: sector.y }])], style, key, color);
}
