// THE PATTERN PALETTE PAST ITS LAST PATTERN: it has 19 colors, but only 11
// patterns, so the patterns start again from the first sooner than colors do.
// The 12th series' symbols, bars, slices, and so on asked for a pattern that
// doesn't exist, and were drawn blank.
import { describe, it, expect } from 'vitest';
import { render, svg } from 'lit';
import { GlobalState, ParaState } from '../../../../lib/state';
import { DataSymbol } from '../../../../lib/view/symbol';
import { RectShape } from '../../../../lib/view/shape/rect';
import { SectorShape } from '../../../../lib/view/shape/sector';
import { CircleShape } from '../../../../lib/view/shape/circle';
import { ArcShape } from '../../../../lib/view/shape/arc';

const SERIES = Array.from({ length: 13 }, (_, i) => i);
const EXPECTED = SERIES.map(i => `Pattern${i % 11}`);

const state = new ParaState(new GlobalState({}));
state.updateConfig(draft => { draft.color.colorPalette = 'pattern'; });
const paraview = { paraState: state, defs: {}, addDef() {} } as any;

/** What's drawn, as an SVG */
function draw(content: unknown): SVGSVGElement {
  const place = document.createElement('div');
  render(svg`<svg>${content}</svg>`, place);
  return place.querySelector('svg')!;
}

/** The pattern each thing drawn refers to */
const patternIn = (drawing: Element) => drawing.innerHTML.match(/url\(["']?#(Pattern-?\d+)/)?.[1];

/** A shape whose data point (or the series it's in) has this number */
function inSeries<T extends { render(): unknown }>(shape: T, index: number) {
  Object.defineProperty(shape, 'parent', { value: { index, parent: { index } } });
  return shape.render();
}

describe('pattern fills', () => {
  it('refer to patterns that exist, whatever the number of series', () => {
    const { patterns } = state.colors.palette;
    const drawn = draw(patterns!.slice(0, -1).map(pattern => pattern.value));
    const ids = [...drawn.querySelectorAll('pattern')].map(pattern => pattern.id);
    expect(ids).toHaveLength(11);
    for (let i = 0; i < 40; i++) {
      expect(ids).toContain(state.colors.patternFill(i).slice('url(#'.length, -1));
    }
  });

  it('start again from the first for symbols', () => {
    expect(SERIES.map(i => patternIn(draw(
      DataSymbol.fromType(paraview, 'circle.solid', { colorIndex: i }).render())))).toEqual(EXPECTED);
  });

  it('are solid for a visited point\'s symbol, in the visited color', () => {
    const visited = () => draw(DataSymbol.fromType(paraview, 'circle.outline', { colorIndex: -1 }).render());
    expect(patternIn(visited())).toBeUndefined();
    expect(visited().querySelector('rect:last-of-type')!.getAttribute('fill')).toBe('#ff0000');
    // As chosen in Highlight Options
    state.updateConfig(draft => { draft.highlight.visitedColor = '#123456'; });
    expect(visited().querySelector('rect:last-of-type')!.getAttribute('fill')).toBe('#123456');
    state.updateConfig(draft => { draft.highlight.visitedColor = '#ff0000'; });
  });

  it('leave the ring around a crossing hollow', () => {
    const ring = draw(DataSymbol.fromType(paraview, 'circle.empty', { colorIndex: -1 }).render());
    expect(ring.querySelector('rect')).toBeNull();
    expect(ring.querySelector('use')!.classList.contains('empty')).toBe(true);
  });

  it.each([
    ['bars', () => new RectShape(paraview, { x: 0, y: 0, width: 10, height: 10 })],
    ['slices', () => new SectorShape(paraview, { x: 0, y: 0, r: 10, centralAngle: 90 } as any)],
    ['circles', () => new CircleShape(paraview, { x: 0, y: 0, r: 10 })],
    ['arcs', () => new ArcShape(paraview, { x: 0, y: 0, r: 10, points: [] } as any)],
  ])('start again from the first for %s', (_name, make) => {
    expect(SERIES.map(i => patternIn(draw(inSeries(make() as any, i))))).toEqual(EXPECTED);
  });
});
