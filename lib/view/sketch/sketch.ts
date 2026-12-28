// SKETCH: paths that look drawn by hand: wobbly lines and hatching. Only
// numbers in and path data out, with nothing of the page or the chart, so it
// can be tested on its own.
//
// The random numbers come from a seed made from a key, such as a data
// point's id. The same key always gives the same drawing, since a chart is
// drawn again and again (on every frame of an animation, and on every visit
// to a point) and mustn't shimmer.
//
// The method for lines is that of Rough.js (MIT license,
// https://roughjs.com): a curve through two points, each moved a little at
// random, drawn twice.

import { fixed } from '../../common/utils';

export type SketchFill = 'hachure' | 'crossHatch' | 'zigzag' | 'solid' | 'none';

/** How things are sketched: the sketch.* settings */
export interface SketchStyle {
  /** How far lines wander: 0 is straight, 1 is a careful hand */
  roughness: number;
  /** How much lines bend along their length */
  bowing: number;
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
interface StrayLimits {
  /** At its ends (0: it starts and ends exactly on its points) */
  ends: number;
  /** Between them */
  middle: number;
}

// The most a bar's value edge, and any of its corners, may stray, so that
// the bar can still be read against the axis
const STEADY = 1;
const HATCH_ANGLE = -41;
// Closer lines than this are a solid fill, and slow to draw
const MIN_HATCH_GAP = 2;

/** A seed for `key`: the same for the same key, and never 0 (FNV-1a) */
export function seedFor(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  }
  return (hash & 0x7fffffff) || 1;
}

/** Random numbers from 0 to 1, the same ones for the same key */
export function randomFor(key: string): () => number {
  let seed = seedFor(key);
  const next = () => {
    seed = Math.imul(48271, seed) & 0x7fffffff;
    return seed / 0x80000000;
  };
  // Similar keys' first numbers are similar, so skip a few
  next();
  next();
  return next;
}

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

function stroke(a: SketchPoint, b: SketchPoint, style: SketchStyle, random: () => number, limits: StrayLimits): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  // Long lines wander less for their length, and short ones by no more than
  // a tenth of it
  const gain = length < 200 ? 1 : length > 500 ? 0.4 : 1.233334 - 0.0016668 * length;
  const reach = Math.min(2 * style.roughness * gain, length / 10);
  const jitter = (limit: number) => clamp((random() * 2 - 1) * reach, limit);
  // The bend, to one side or the other
  const bend = (random() * 2 - 1) * style.bowing * style.roughness * length / 100;
  const nx = length ? -dy / length : 0;
  const ny = length ? dx / length : 0;
  const at = 0.2 + random() * 0.2;
  const control = (t: number): SketchPoint => {
    const across = clamp(bend + (random() * 2 - 1) * reach, limits.middle);
    return { x: a.x + dx * t + nx * across, y: a.y + dy * t + ny * across };
  };
  const start = { x: a.x + jitter(limits.ends), y: a.y + jitter(limits.ends) };
  const c1 = control(at);
  const c2 = control(2 * at);
  const end = { x: b.x + jitter(limits.ends), y: b.y + jitter(limits.ends) };
  return fixed`M${start.x},${start.y}C${c1.x},${c1.y} ${c2.x},${c2.y} ${end.x},${end.y}`;
}

function line(a: SketchPoint, b: SketchPoint, style: SketchStyle, key: string, limits: StrayLimits): string {
  const random = randomFor(key);
  const first = stroke(a, b, style, random, limits);
  return style.isDoubleStroke ? first + stroke(a, b, style, random, limits) : first;
}

/**
 * A line through `points`. It wanders between them but passes exactly
 * through each, so a data point stays where its value is, and lines that
 * share a point meet.
 */
export function sketchLine(points: readonly SketchPoint[], style: SketchStyle, key: string): string {
  return points.slice(1).map((point, i) =>
    line(points[i], point, style, `${key}/${i}`, { ends: 0, middle: Infinity })).join('');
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

/** The part of a line, through `p` toward (dx, dy), that's in the rectangle */
function within(rect: SketchRect, p: SketchPoint, dx: number, dy: number): [SketchPoint, SketchPoint] | null {
  let [from, to] = [-Infinity, Infinity];
  for (const [start, toward, low, size] of [[p.x, dx, rect.x, rect.width], [p.y, dy, rect.y, rect.height]]) {
    const [t1, t2] = [(low - start) / toward, (low + size - start) / toward];
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
  }
  return from < to
    ? [{ x: p.x + dx * from, y: p.y + dy * from }, { x: p.x + dx * to, y: p.y + dy * to }]
    : null;
}

/** A hatch line, and its number, which its random numbers come from */
interface HatchLine {
  id: string;
  ends: [SketchPoint, SketchPoint];
}

function hatchLines(rect: SketchRect, style: SketchStyle, key: string, degrees: number): HatchLine[] {
  const angle = degrees * Math.PI / 180;
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const gap = Math.max(MIN_HATCH_GAP, style.hatchGap);
  // Lines are numbered from the chart's corner, not the rectangle's, and each
  // has its own random numbers. So a bar that grows uncovers more lines, and
  // the ones already there stay put.
  const distances = [rect.x, rect.x + rect.width].flatMap(x =>
    [rect.y, rect.y + rect.height].map(y => y * dx - x * dy));
  const lines: HatchLine[] = [];
  const last = Math.floor(Math.max(...distances) / gap);
  for (let i = Math.ceil(Math.min(...distances) / gap); i <= last; i++) {
    const uneven = (randomFor(`${key}/${degrees}/${i}`)() - 0.5) * Math.min(style.roughness, 2) * 0.3;
    const distance = (i + uneven) * gap;
    const ends = within(rect, { x: -dy * distance, y: dx * distance }, dx, dy);
    if (ends) lines.push({ id: `${i}`, ends });
  }
  return lines;
}

/** Hatching that fills a rectangle, or nothing for the fills that aren't hatching */
export function sketchHatch(rect: SketchRect, style: SketchStyle, key: string): string {
  if (!(rect.width > 0 && rect.height > 0) || style.fillStyle === 'solid' || style.fillStyle === 'none') return '';
  const single = { ...style, isDoubleStroke: false };
  const limits = { ends: STEADY, middle: Math.max(MIN_HATCH_GAP, style.hatchGap) / 3 };
  const draw = (degrees: number) => {
    const lines = hatchLines(rect, style, key, degrees);
    // Zigzag: from the end of each line to the start of the next
    const joins = style.fillStyle !== 'zigzag' ? []
      : lines.slice(1).map(({ id, ends }, i): HatchLine => ({ id: `${id}/join`, ends: [lines[i].ends[1], ends[0]] }));
    return [...lines, ...joins].map(({ id, ends: [a, b] }) =>
      line(a, b, single, `${key}/${degrees}/${id}/line`, limits)).join('');
  };
  return draw(HATCH_ANGLE) + (style.fillStyle === 'crossHatch' ? draw(HATCH_ANGLE + 90) : '');
}
