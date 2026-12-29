// SKETCHED SHAPES: what a shape draws with its `sketch` option, and when a
// chart is sketched (lib/view/sketch/sketch_style.ts)
import { describe, it, expect, vi } from 'vitest';
import { render, svg } from 'lit';
import { GlobalState, ParaState } from '../../../../lib/state';
import { Vec2 } from '../../../../lib/common/vector';
import { PathShape } from '../../../../lib/view/shape/path';
import { RectShape } from '../../../../lib/view/shape/rect';
import { SectorShape } from '../../../../lib/view/shape/sector';
import { DataSymbol, type DataSymbolType } from '../../../../lib/view/symbol';
import { Kept, type SketchPaths } from '../../../../lib/view/sketch/sketch_paths';
import { legendSketch } from '../../../../lib/view/legend';
import { sketchStyle } from '../../../../lib/view/sketch/sketch_style';
import type { SketchFill, SketchStyle } from '../../../../lib/view/sketch/sketch';

const STYLE: SketchStyle = {
  wobble: 1, bend: 1, isDoubleStroke: true, cornerOverdraw: 1.5, fillStyle: 'hatching', hatchGap: 6, hatchWidth: 2,
};
const state = new ParaState(new GlobalState({}));
const paraview = { paraState: state, defs: {}, addDef() {} } as any;

function draw(content: unknown): SVGSVGElement {
  const place = document.createElement('div');
  render(svg`<svg>${content}</svg>`, place);
  return place.querySelector('svg')!;
}

const bar = (fillStyle?: SketchFill) => new RectShape(paraview, {
  x: 10, y: 10, width: 40, height: 90,
  sketch: fillStyle && { style: { ...STYLE, fillStyle }, key: 'a', edge: { side: 'top' } },
});
const line = (isSketched: boolean) => new PathShape(paraview, {
  x: 5, y: 5, points: [new Vec2(0, 0), new Vec2(50, 20)],
  sketch: isSketched ? { style: STYLE, key: 'a' } : undefined,
});

describe('a sketched rectangle', () => {
  it('keeps the plain one, unseen, for the pointer, under its hatching and outline', () => {
    const drawing = draw(bar('hatching').render());
    const rect = drawing.querySelector('rect')!;
    expect(rect.getAttribute('opacity')).toBe('0');
    expect(rect.getAttribute('height')).toBe('90');
    const paths = [...drawing.querySelectorAll('path')];
    expect(paths.map(path => path.getAttribute('class'))).toEqual(['sketch-hatch', 'sketch-outline']);
    expect(paths.every(path => path.getAttribute('pointer-events') === 'none')).toBe(true);
    expect(paths[0].getAttribute('stroke-width')).toBe('2');
  });

  it('shows the plain one for a solid fill, and only an outline for none', () => {
    const solid = draw(bar('solid').render());
    expect(solid.querySelector('rect')!.hasAttribute('opacity')).toBe(false);
    expect(solid.querySelectorAll('path')).toHaveLength(1);
    const none = draw(bar('none').render());
    expect(none.querySelector('rect')!.getAttribute('opacity')).toBe('0');
    expect(none.querySelector('path')!.getAttribute('class')).toBe('sketch-outline');
  });

  it('is drawn the same by a copy', () => {
    const shape = bar('crossHatch');
    expect(draw(shape.clone().render()).innerHTML).toBe(draw(shape.render()).innerHTML);
  });
});

const slice = (annularThickness = 1) => new SectorShape(paraview, {
  x: 100, y: 100, r: 80, centralAngle: 90, orientationAngle: 0, annularThickness,
  sketch: { style: { ...STYLE, wobble: 0, isDoubleStroke: false }, key: 'a' }, sketchColor: 'teal',
});

describe('a sketched slice', () => {
  it('keeps the plain one, unseen, under its hatching and outline, in its own color', () => {
    const drawing = draw(slice().render());
    const [plain, hatch, outline, ...rest] = drawing.querySelectorAll('path');
    expect(rest).toEqual([]);
    expect(plain.getAttribute('opacity')).toBe('0');
    expect(hatch.getAttribute('class')).toBe('sketch-hatch');
    expect(outline.getAttribute('class')).toBe('sketch-outline');
    expect(outline.getAttribute('stroke')).toBe('teal');
  });

  it('has the plain one\'s corners', () => {
    // From the top of the circle, clockwise a quarter turn
    const outline = (shape: SectorShape) => draw(shape.render()).querySelector('.sketch-outline')!.getAttribute('d')!;
    expect(outline(slice())).toMatch(/^M100,20C.* 180(\.00)?,100(\.00)?M100/);
    expect(outline(slice(0.5))).toContain('M100,60');
    const plain = slice();
    expect([plain.startX, plain.startY, plain.endX, plain.endY].map(Math.round)).toEqual([100, 20, 180, 100]);
  });

  it('can have the sketch taken off a copy, for the focus ring', () => {
    const copy = slice().clone();
    expect(draw(copy.render()).querySelectorAll('path')).toHaveLength(3);
    copy.sketch = null;
    const [plain, ...rest] = draw(copy.render()).querySelectorAll('path');
    expect(rest).toEqual([]);
    expect(plain.hasAttribute('opacity')).toBe(false);
  });
});

const symbol = (type: DataSymbolType, isSketched = true, kept = new Kept<SketchPaths>()) => DataSymbol.fromType(paraview, type, {
  colorIndex: 1, sketch: isSketched ? { style: STYLE, key: 'a', kept } : undefined,
});

describe('a sketched symbol', () => {
  it('keeps the plain one\'s fill, under an outline in its color', () => {
    for (const type of ['circle.solid', 'star.outline'] as const) {
      const drawing = draw(symbol(type).render());
      const plain = drawing.querySelector('use')!;
      expect(plain.getAttribute('stroke-opacity')).toBe('0');
      expect(plain.classList.contains(type.split('.')[1])).toBe(true);
      const outline = drawing.querySelector('path')!;
      expect([...outline.classList].sort()).toEqual(['empty', 'series-1', 'sketch-outline', 'symbol']);
      expect(outline.getAttribute('pointer-events')).toBe('none');
      expect(outline.style.strokeWidth).toBe(plain.style.strokeWidth);
    }
  });

  it('has a plain copy, for the visited halo and other marks', () => {
    const copy = draw(symbol('circle.solid').clone().render());
    expect(copy.querySelector('path')).toBeNull();
    expect(copy.querySelector('use')!.hasAttribute('stroke-opacity')).toBe(false);
  });

  it('keeps its sketch when it moves, grows, changes color, or is made again', () => {
    const kept = new Kept<SketchPaths>();
    const d = (shape: DataSymbol) => draw(shape.render()).querySelector('path')!.getAttribute('d');
    const make = vi.spyOn(kept, 'get');
    const first = symbol('square.solid', true, kept);
    const before = d(first);
    const from = (kept as any)._from;
    Object.assign(first, { x: 50, y: 20, scale: 2, colorIndex: -1 });
    expect(d(first)).toBe(before);
    expect(d(symbol('square.solid', true, kept))).toBe(before);
    expect(make).toHaveBeenCalledTimes(3);
    expect((kept as any)._from).toBe(from);
    expect(d(symbol('circle.solid', true, kept))).not.toBe(before);
  });

  it('is hatched in place of its fill, as a bubble, if it\'s solid', () => {
    const bubble = (type: DataSymbolType, fillStyle: SketchFill = 'hatching') => draw(DataSymbol.fromType(paraview, type, {
      colorIndex: 1, baseSize: 8, opacity: 0.75,
      sketch: { style: { ...STYLE, fillStyle }, key: 'a', color: 1, isHatched: true, kept: new Kept() },
    }).render());
    const solid = bubble('circle.solid');
    expect(solid.querySelector('use')!.getAttribute('fill-opacity')).toBe('0');
    const hatch = solid.querySelector<SVGPathElement>('.sketch-hatch')!;
    expect(hatch.style.strokeWidth).toBe('2');
    expect(hatch.style.opacity).toBe('0.75');
    expect(hatch.classList.contains('series-1')).toBe(true);
    // Hollow means below zero, and the other fills aren't hatching
    for (const plain of [bubble('circle.outline'), bubble('circle.solid', 'solid'), bubble('circle.solid', 'none')]) {
      expect(plain.querySelector('.sketch-hatch')).toBeNull();
      expect(plain.querySelector('use')!.hasAttribute('fill-opacity')).toBe(false);
    }
  });

  it('is dotted in place of its fill, too, with the dots\' own size', () => {
    const dotted = draw(DataSymbol.fromType(paraview, 'circle.solid', {
      colorIndex: 1, baseSize: 8,
      sketch: { style: { ...STYLE, fillStyle: 'dots' }, key: 'a', color: 0, isHatched: true, kept: new Kept() },
    }).render());
    expect(dotted.querySelector('use')!.getAttribute('fill-opacity')).toBe('0');
    const dots = dotted.querySelector<SVGPathElement>('.sketch-hatch')!;
    expect(dots.getAttribute('d')).toMatch(/^M.*Z$/);
    expect(parseFloat(dots.style.strokeWidth)).toBeGreaterThan(0);
    expect(dots.getAttribute('stroke-linejoin')).toBe('round');
  });

  it('is plain if it isn\'t asked to be sketched', () => {
    expect(draw(symbol('circle.solid', false).render()).querySelector('path')).toBeNull();
  });
});

describe('a sketched shape\'s elements', () => {
  it('are all together in one group, with each part in a single path', () => {
    for (const shape of [bar('crossHatch'), bar('dots'), bar('mixed'), slice(), symbol('star.solid')]) {
      const drawing = draw(shape.render());
      expect([...drawing.children].map(child => child.getAttribute('class'))).toEqual(['sketch']);
      expect(drawing.querySelectorAll('.sketch-outline')).toHaveLength(1);
      expect(drawing.querySelectorAll('.sketch-hatch').length).toBeLessThanOrEqual(1);
    }
  });
});

describe('a legend\'s swatch', () => {
  const swatch = (item: { colorIndex: number, isHatched?: boolean }) => draw(DataSymbol.fromType(paraview, 'square.solid', {
    colorIndex: item.colorIndex,
    sketch: legendSketch({ label: '', seriesKey: '', ...item }, STYLE, 'a', 10),
  }).render());
  const hatch = (drawing: SVGElement) => drawing.querySelector('.sketch-hatch')?.getAttribute('d');

  it('is hatched if what it stands for is, in that color\'s direction', () => {
    const [first, second, eleventh] = [0, 1, 10].map(colorIndex => hatch(swatch({ colorIndex, isHatched: true })));
    expect(first).toBeTruthy();
    expect(second).not.toBe(first);
    // Colors start again after the palette's last, and so do their directions
    expect(eleventh).toBe(first);
    expect(hatch(swatch({ colorIndex: 0 }))).toBeUndefined();
  });

  it('is plain if the chart isn\'t sketched', () => {
    expect(legendSketch({ label: '', seriesKey: '', colorIndex: 0, isHatched: true }, null, 'a', 10)).toBeUndefined();
  });
});

describe('redrawing', () => {
  it('makes a value again only when what it\'s made from changes', () => {
    const kept = new Kept<string>();
    const make = vi.fn(() => 'path');
    for (const from of [[1, 'a'], [1, 'a'], [2, 'a'], [2, 'a'], [2], [2]]) kept.get(from, make);
    expect(make).toHaveBeenCalledTimes(3);
  });

  it('reuses a shape\'s sketch, but not once it changes size or place', () => {
    for (const [shape, resize] of [
      [bar('hatching'), (s: RectShape) => { s.height = 50; }],
      [slice(), (s: SectorShape) => { s.centralAngle = 120; }],
    ] as [RectShape | SectorShape, (s: any) => void][]) {
      const paths = () => ((shape as any)._sketchPaths._value);
      shape.render();
      const first = paths();
      shape.render();
      expect(paths()).toBe(first);
      resize(shape);
      shape.render();
      const resized = paths();
      expect(resized.outline).not.toBe(first.outline);
      shape.x += 5;
      shape.render();
      expect(paths().outline).not.toBe(resized.outline);
    }
  });
});

describe('a sketched line', () => {
  it('starts and ends where the plain one does, and is drawn the same by a copy', () => {
    const d = (shape: PathShape) => draw(shape.render()).querySelector('path')!.getAttribute('d')!;
    expect(d(line(false))).toBe('M5,5L55,25');
    expect(d(line(true))).toMatch(/^M5,5C.* 55,25M5,5C.* 55,25$/);
    expect(d(line(true).clone())).toBe(d(line(true)));
  });
});

describe('shapes that aren\'t asked to be sketched', () => {
  it('are drawn as before', () => {
    expect(draw(bar().render()).querySelectorAll('path')).toHaveLength(0);
    expect(draw(bar().render()).querySelector('rect')!.hasAttribute('opacity')).toBe(false);
  });
});

describe('sketchStyle', () => {
  it('is off by default, and in low vision and tactile modes', () => {
    const config = (isSketched: boolean, isLowVisionModeEnabled = false, isTactileEnabled = false) => ({
      ...state.config,
      sketching: { ...STYLE, isSketched },
      ui: { ...state.config.ui, isLowVisionModeEnabled },
      chart: { ...state.config.chart, isTactileEnabled },
    }) as typeof state.config;
    expect(sketchStyle(state.config)).toBeNull();
    expect(sketchStyle(config(false))).toBeNull();
    expect(sketchStyle(config(true))).toMatchObject(STYLE);
    expect(sketchStyle(config(true, true))).toBeNull();
    expect(sketchStyle(config(true, false, true))).toBeNull();
  });
});
