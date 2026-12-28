// SKETCHED AXES: axis lines, tick marks, and gridlines, with a wobble of
// their own (sketching.axisWobble, axisBend, and isAxisDoubleStroke)
import { describe, it, expect } from 'vitest';
import { render, svg } from 'lit';
import { GlobalState, ParaState } from '../../../../lib/state';
import { HorizGridLine, HorizTick, VertGridLine, VertTick, type AxisRule } from '../../../../lib/view/axis/rule';
import { axisSketchStyle, sketchStyle } from '../../../../lib/view/sketch/sketch_style';

const { config } = new ParaState(new GlobalState({}));
const paraviewWith = (sketch: Partial<typeof config.sketching>) => ({
  paraState: { config: { ...config, sketching: { ...config.sketching, ...sketch } }, hoveredGridlines: [] },
}) as any;

const RULES: Record<string, (paraview: any) => AxisRule> = {
  'a tick on the horizontal axis': paraview => new HorizTick('south', paraview, true, 10),
  'a minor tick': paraview => new HorizTick('south', paraview, false, 10),
  'a tick on the vertical axis': paraview => new VertTick('west', paraview, true, 10),
  'a vertical gridline': paraview => new HorizGridLine('south', paraview, true, 300),
  'a horizontal gridline': paraview => new VertGridLine('west', paraview, true, 500),
};

function pathOf(rule: AxisRule): SVGPathElement {
  rule.x = 40;
  rule.y = 60;
  const place = document.createElement('div');
  render(svg`<svg>${rule.content()}</svg>`, place);
  return place.querySelector('path')!;
}
const strokes = (path: SVGPathElement) => path.getAttribute('d')!.split('M').slice(1)
  .map(d => d.split(/[C ]/).map(pair => pair.split(',').map(Number)));

/** Where a plain rule's path starts and ends */
function plainEnds(path: SVGPathElement): number[][] {
  const [, x, y, way, length] = path.getAttribute('d')!.match(/^M(.+),(.+) ([hv])(.+)$/)!;
  const start = [Number(x), Number(y)];
  return [start, way === 'h' ? [start[0] + Number(length), start[1]] : [start[0], start[1] + Number(length)]];
}

describe.each(Object.entries(RULES))('%s', (_name, make) => {
  const plain = pathOf(make(paraviewWith({})));
  const [from, to] = plainEnds(plain);

  it('is sketched from end to end of the plain one, and stays within 2 pixels of it', () => {
    const path = pathOf(make(paraviewWith({ isSketched: true, axisWobble: 4, axisBend: 5 })));
    expect(path.getAttribute('fill')).toBe('none');
    const drawn = strokes(path);
    expect(drawn).toHaveLength(2);
    // Across the line: y for a level one, and x for an upright one
    const across = from[1] === to[1] ? 1 : 0;
    for (const points of drawn) {
      expect([points[0], points.at(-1)]).toEqual([from, to]);
      for (const point of points) expect(Math.abs(point[across] - from[across])).toBeLessThanOrEqual(2.01);
    }
  });

  it('follows the axes\' settings, not the data shapes\'', () => {
    const d = (sketch: Partial<typeof config.sketching>) => pathOf(make(paraviewWith({ isSketched: true, ...sketch }))).getAttribute('d');
    expect(d({ wobble: 4, bend: 4 })).toBe(d({}));
    expect(d({ axisWobble: 0.5 })).not.toBe(d({}));
    expect(strokes(pathOf(make(paraviewWith({ isSketched: true, isAxisDoubleStroke: false }))))).toHaveLength(1);
  });
});

describe('the axes\' sketch style', () => {
  it('is off whenever the chart\'s is, and otherwise has its own wobble', () => {
    expect(axisSketchStyle(paraviewWith({}).paraState.config)).toBeNull();
    const sketched = paraviewWith({ isSketched: true, wobble: 3, axisWobble: 0.5 }).paraState.config;
    expect(axisSketchStyle(sketched)!.wobble).toBe(0.5);
    expect(sketchStyle(sketched)!.wobble).toBe(3);
  });
});
