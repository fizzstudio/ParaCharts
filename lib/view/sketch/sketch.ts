// SKETCH: paths that look drawn by hand: wobbly lines and hatching. Only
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
import { stroke } from './hand_line';

export type SketchFill = 'hatching' | 'crossHatch' | 'zigzag' | 'solid' | 'none';

/** How things are sketched: the sketch.* settings */
export interface SketchStyle {
  /** How far lines wander: 0 is straight, 1 is a careful hand */
  wobble: number;
  /** How much lines bend along their length */
  bend: number;
  /** Whether each line is drawn twice, slightly apart */
  isDoubleStroke: boolean;
  fillStyle: SketchFill;
  /** Pixels between hatch lines */
  hatchGap: number;
  /** Hatch lines' width, in pixels */
  hatchWidth: number;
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

// The most a bar's value edge, and any of its corners, may stray, so that
// the bar can still be read against the axis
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

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

function line(a: SketchPoint, b: SketchPoint, style: SketchStyle, key: string, limits: StrayLimits): string {
  const random = randomFor(key);
  const first = stroke(a, b, style, random, limits);
  return style.isDoubleStroke ? first + stroke(a, b, style, random, limits) : first;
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

/** A rectangle's outline. The `steady` side, a bar's value edge, strays by no more than a pixel. */
export function sketchRect(rect: SketchRect, style: SketchStyle, key: string, steady?: SketchSide): string {
  if (!(rect.width > 0 && rect.height > 0)) return '';
  const { x, y, width, height } = rect;
  const [tl, tr] = [{ x, y }, { x: x + width, y }];
  const [bl, br] = [{ x, y: y + height }, { x: x + width, y: y + height }];
  const sides: [SketchSide, SketchPoint, SketchPoint][] =
    [['top', tl, tr], ['right', tr, br], ['bottom', br, bl], ['left', bl, tl]];
  return sides.map(([side, a, b]) => line(a, b, style, `${key}/${side}`,
    { ends: STEADY, middle: side === steady ? STEADY : Infinity })).join('');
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

function hatch(corners: readonly SketchPoint[], style: SketchStyle, key: string, color: number): string {
  if (style.fillStyle === 'solid' || style.fillStyle === 'none') return '';
  const single = { ...style, isDoubleStroke: false };
  const limits = { ends: STEADY, middle: Math.max(MIN_HATCH_GAP, style.hatchGap) / 3 };
  const draw = (degrees: number) => {
    const lines = hatchLines(corners, style, key, degrees);
    // Zigzag: from the end of each line to the start of the next, but not
    // across a gap in the shape
    const joins = style.fillStyle !== 'zigzag' ? []
      : lines.slice(1).flatMap(({ id, isWhole, ends }, i): HatchLine[] => isWhole && lines[i].isWhole
        ? [{ id: `${id}/join`, isWhole, ends: [lines[i].ends[1], ends[0]] }] : []);
    return [...lines, ...joins].map(({ id, ends: [a, b] }) =>
      line(a, b, single, `${key}/${degrees}/${id}/line`, limits)).join('');
  };
  const angle = HATCH_ANGLES[color % HATCH_ANGLES.length];
  return draw(angle) + (style.fillStyle === 'crossHatch' ? draw(angle + 90) : '');
}

/**
 * Hatching that fills a rectangle, or nothing for the fills that aren't hatching.
 * @param color - Which color it's in (0 is the first), for its direction
 */
export function sketchHatch(rect: SketchRect, style: SketchStyle, key: string, color = 0): string {
  return rect.width > 0 && rect.height > 0 ? hatch(cornersOf(rect), style, key, color) : '';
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
    return line(a, b, style, `${key}/${i}`, { ends: Math.min(STEADY, stray), middle: stray });
  }).join('');
}

// Small symbols get closer lines, so that each has about this many or more
const SYMBOL_HATCHES = 3;

/** Hatching that fills a symbol with corners, or nothing for the fills that aren't hatching */
export function sketchPolygonHatch(corners: readonly SketchPoint[], style: SketchStyle, key: string, color = 0): string {
  const xs = corners.map(({ x }) => x);
  const width = Math.max(...xs) - Math.min(...xs);
  if (!(width > 0)) return '';
  return hatch(corners, { ...style, hatchGap: Math.min(style.hatchGap, width / SYMBOL_HATCHES) }, key, color);
}

/** Hatching that fills a round symbol, around (0, 0) */
export function sketchCircleHatch(r: number, style: SketchStyle, key: string, color = 0): string {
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
    line(onCircle(sector, innerR, angle), onCircle(sector, r, angle), style, `${key}/${name}`,
      { ends: STEADY, middle: SIDE_STRAY });
  return arc(r, 'arc')
    + (innerR > 0 ? arc(innerR, 'hole') : '')
    // A whole circle has no sides
    + (sweep < FULL_TURN - 1e-6 ? side(start, 'start') + side(start + sweep, 'end') : '');
}

/** Hatching that fills a slice, or nothing for the fills that aren't hatching */
export function sketchSectorHatch(sector: SketchSector, style: SketchStyle, key: string, color = 0): string {
  if (!isDrawn(sector)) return '';
  const { r, innerR, start } = sector;
  const sweep = Math.min(sector.sweep, FULL_TURN);
  const count = Math.ceil(sweep / ARC_CORNER);
  const arc = (radius: number) => Array.from({ length: count + 1 }, (_, i) =>
    onCircle(sector, radius, start + sweep * i / count));
  // Out along the arc, and back along the hole (or to the center)
  return hatch([...arc(r), ...(innerR > 0 ? arc(innerR).reverse() : [{ x: sector.x, y: sector.y }])], style, key, color);
}
