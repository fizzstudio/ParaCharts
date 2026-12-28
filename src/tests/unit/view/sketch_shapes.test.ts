// SKETCHED SHAPES: what a shape draws with its `sketch` option, and when a
// chart is sketched (lib/view/sketch/sketch_style.ts)
import { describe, it, expect } from 'vitest';
import { render, svg } from 'lit';
import { GlobalState, ParaState } from '../../../../lib/state';
import { Vec2 } from '../../../../lib/common/vector';
import { PathShape } from '../../../../lib/view/shape/path';
import { RectShape } from '../../../../lib/view/shape/rect';
import { sketchStyle } from '../../../../lib/view/sketch/sketch_style';
import type { SketchFill, SketchStyle } from '../../../../lib/view/sketch/sketch';

const STYLE: SketchStyle = {
  roughness: 1, bowing: 1, isDoubleStroke: true, fillStyle: 'hachure', hatchGap: 6, hatchWidth: 2,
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
  sketch: fillStyle && { style: { ...STYLE, fillStyle }, key: 'a', steady: 'top' },
});
const line = (isSketched: boolean) => new PathShape(paraview, {
  x: 5, y: 5, points: [new Vec2(0, 0), new Vec2(50, 20)],
  sketch: isSketched ? { style: STYLE, key: 'a' } : undefined,
});

describe('a sketched rectangle', () => {
  it('keeps the plain one, unseen, for the pointer, under its hatching and outline', () => {
    const drawing = draw(bar('hachure').render());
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
      sketch: { ...STYLE, isSketched },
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
