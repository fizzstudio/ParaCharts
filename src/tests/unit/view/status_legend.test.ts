// THE LEGEND'S ESTIMATED AND PROJECTED VALUES (lib/view/status_legend.ts):
// when they're shown, where they go, and that they match the chart
import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, svg } from 'lit';
import { modelFromInlineManifest } from '@fizz/chartsignal-internal';
// First, since the chart types import each other
import '../../../../lib/chart_types';
import { BarChartInfo } from '../../../../lib/chart_types/bar_chart';
import { ComboChartInfo } from '../../../../lib/chart_types/combo_chart';
import { LineChartInfo } from '../../../../lib/chart_types/line_chart';
import { ScatterChartInfo } from '../../../../lib/chart_types/scatter_chart';
import { GlobalState, ParaState } from '../../../../lib/state';
import { Legend, type LegendItem } from '../../../../lib/view/legend';
import { clearOfItems, StatusSwatch, withStatuses, type StatusLegendItem } from '../../../../lib/view/status_legend';
import { uncertainBar } from '../../../../lib/view/sketch/uncertain_bar';

const state = new ParaState(new GlobalState({}));
type Changes = { legend?: object; ui?: object; sketching?: object; chart?: object; type?: object };
const configWith = (changes: Changes) => Object.fromEntries(Object.entries(state.config)
  .map(([group, settings]) => [group, { ...settings as object, ...(changes as any)[group] }])) as any;

const modelOf = (name: string, change = (_record: any) => {}) => {
  const manifest = JSON.parse(readFileSync(resolve(__dirname, `../../../stories/uncertainty/${name}.json`), 'utf8'));
  for (const { records } of manifest.jim.datasets[0].series) records.forEach(change);
  return modelFromInlineManifest(manifest);
};

/** A chart's info, with only what its legend needs */
function infoOf(ChartInfo: { prototype: object }, model: ReturnType<typeof modelOf>, changes: Changes = {}, more = {}) {
  return Object.assign(Object.create(ChartInfo.prototype), {
    _paraState: {
      model, config: configWith(changes),
      seriesProperties: { properties: () => ({ colorIndex: 3 }) }, ...more,
    },
    _descriptionLanguage: 'en',
  }) as BarChartInfo;
}
const shown = (info: BarChartInfo) => info.statusLegend().map(({ label, kind, colorIndex }) => [label, kind, colorIndex]);

describe('which statuses are in the legend', () => {
  it('are the ones the chart has, drawn as it draws them, in its color if it has only one', () => {
    expect(shown(infoOf(BarChartInfo, modelOf('coffee-carts')))).toEqual([['Estimated', 'bar', undefined], ['Projected', 'bar', undefined]]);
    expect(shown(infoOf(LineChartInfo, modelOf('global-temperature')))).toEqual([['Estimated', 'line', 3], ['Projected', 'line', 3]]);
    expect(shown(infoOf(BarChartInfo, modelOf('nfl-salary-cap')))).toEqual([['Projected', 'bar', 3]]);
  });

  it('have no color of their own if each bar has its own', () => {
    expect(shown(infoOf(BarChartInfo, modelOf('nfl-salary-cap'), { type: { ...state.config.type, bar: { ...state.config.type.bar, colorByDatapoint: true } } })))
      .toEqual([['Projected', 'bar', undefined]]);
  });

  it('are none, if every value is ordinary, or the chart draws them all alike', () => {
    const plain = infoOf(BarChartInfo, modelOf('coffee-carts', record => { record.status = 'observed'; }));
    const scatter = infoOf(ScatterChartInfo, modelOf('coffee-carts'));
    for (const info of [plain, scatter]) {
      expect(info.statusLegend()).toEqual([]);
      expect(info.hasStatuses).toBe(false);
    }
  });

  it('are shown by default, and hidden by their own setting, or the legend\'s', () => {
    expect(state.config.legend.isDrawStatusLegend).toBe(true);
    for (const legend of [{ isDrawStatusLegend: false }, { isDrawLegend: false }]) {
      const info = infoOf(BarChartInfo, modelOf('coffee-carts'), { legend });
      expect(info.statusLegend()).toEqual([]);
      // The dialog still offers the checkbox
      expect(info.hasStatuses).toBe(true);
    }
  });

  it('count as a legend for the Show legend checkbox, so that it can turn them off', () => {
    expect(infoOf(BarChartInfo, modelOf('nfl-salary-cap')).isLegendDrawn()).toBe(true);
    expect(infoOf(BarChartInfo, modelOf('nfl-salary-cap'), { legend: { isDrawLegend: false } }).isLegendDrawn()).toBe(false);
  });

  it('are each there once in a combo chart, in neither color', () => {
    const lines = infoOf(LineChartInfo, modelOf('global-temperature'));
    const combo = infoOf(ComboChartInfo, modelOf('nfl-salary-cap'), {}, { comboChartInfo: lines });
    expect(shown(combo)).toEqual([['Estimated', 'line', undefined], ['Projected', 'bar', undefined]]);
  });
});

const ESTIMATED: StatusLegendItem = { status: 'estimated', label: 'Estimated', kind: 'bar' };
const PROJECTED: StatusLegendItem = { status: 'projected', label: 'Projected', kind: 'bar' };

describe('where they go', () => {
  // There's no layout in these tests, so every label is this size
  beforeAll(() => {
    (SVGElement.prototype as any).getBBox = () => new DOMRect(0, -12, 70, 16);
  });
  afterAll(() => {
    delete (SVGElement.prototype as any).getBBox;
  });

  const item: LegendItem = { label: 'Park', seriesKey: 'park', colorIndex: 0 };

  it('is after the first legend\'s series, or in a legend of their own', () => {
    const legends = [{ items: [item], position: 'east' as const }, { items: [item], position: 'north' as const }];
    expect(withStatuses(legends, [], 'west')).toBe(legends);
    expect(withStatuses(legends, [PROJECTED], 'west')).toEqual([{ ...legends[0], statuses: [PROJECTED] }, legends[1]]);
    expect(withStatuses([], [PROJECTED], 'west')).toEqual([{ items: [], position: 'west', statuses: [PROJECTED] }]);
  });

  it('is below series that are next to their data, or above if there\'s no room', () => {
    expect(clearOfItems({ top: 20, bottom: 100 }, 50, 300, 20)).toBe(120);
    expect(clearOfItems({ top: 120, bottom: 290 }, 50, 300, 20)).toBe(50);
    // No room for either
    expect(clearOfItems({ top: 20, bottom: 290 }, 50, 300, 20)).toBe(310);
  });

  const legendWith = (count: number, options: object) => {
    const paraview = paraviewWith({});
    const legend = new Legend(paraview, Array.from({ length: count }, (_, i) => ({ ...item, label: `Cart ${i}` })),
      { rowGap: 10, statuses: [ESTIMATED, PROJECTED], ...options });
    legend.parent = { children: [legend], _children: [legend], _didAddChild() {} } as any;
    return legend as any;
  };
  const boxes = (views: any[]) => views.map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));

  it.each([
    ['at the side', 3, { orientation: 'vert' }],
    ['across the chart', 3, { orientation: 'horiz', wrapWidth: 500 }],
    ['alone at the side', 0, { orientation: 'vert' }],
    ['alone across the chart', 0, { orientation: 'horiz', wrapWidth: 500 }],
  ])('is under the series, and inside the legend: %s', (_name, count, options) => {
    const legend = legendWith(count, options);
    const statuses = boxes(legend._statusViews);
    expect(statuses).toHaveLength(4);
    const items = boxes([...legend.symbols, ...legend.labels]);
    expect(items).toHaveLength(count * 2);
    for (const status of statuses) {
      for (const each of items) expect(status.top).toBeGreaterThan(each.bottom);
      expect(status.left).toBeGreaterThanOrEqual(0);
      expect(status.right).toBeLessThanOrEqual(legend.width + 0.01);
      expect(status.bottom).toBeLessThanOrEqual(legend.height + 0.01);
    }
  });

  it('leaves the box around a visited series on that series, when the statuses are wider', () => {
    const legend = legendWith(1, { orientation: 'horiz', wrapWidth: 500 });
    const [symbol, label] = [legend.symbols[0], legend.labels[0]];
    expect(legend._grid.x).toBeGreaterThan(0);
    legend._grid.highlightViews([symbol, label]);
    const box = legend._grid.children.at(-1);
    expect(box.left).toBeLessThan(symbol.left);
    expect(box.right).toBeGreaterThan(label.right);
    // Not off to one side
    expect(Math.abs((box.left + box.right) - (symbol.left + label.right)) / 2).toBeLessThan(5);
  });
});

function paraviewWith(changes: Changes, paletteKey?: string) {
  const colors = paletteKey ? Object.create(state.colors, { palette: { value: state.colors.palettes.find(({ key }) => key === paletteKey) } }) : state.colors;
  const paraState = Object.create(state, { config: { value: configWith(changes) }, colors: { value: colors } });
  return { paraState, root: document.body, defs: {}, addDef() {}, requestUpdate() {}, registerView() {}, unregisterView() {} } as any;
}
function draw(item: StatusLegendItem, changes: Changes = {}, paletteKey?: string) {
  const place = document.createElement('div');
  render(svg`<svg>${new StatusSwatch(paraviewWith(changes, paletteKey), item).render()}</svg>`, place);
  return place.querySelector('.status-swatch')!;
}
const LOW_VISION = { ui: { isLowVisionModeEnabled: true } };
const SKETCHBOOK = { sketching: { isSketched: true } };

describe('a swatch', () => {
  it.each([['Standard', {}], ['Sketchbook', SKETCHBOOK], ['low vision', LOW_VISION], ['tactile', { chart: { isTactileEnabled: true } }]])(
    'has the same outline as the chart\'s bars, and is different for each status: %s', (_name, changes) => {
      const [estimated, projected] = [ESTIMATED, PROJECTED].map(item => {
        const swatch = draw(item, changes);
        const { outline, isRuled } = uncertainBar(configWith(changes), item.status);
        for (const kind of ['dashed', 'dotted']) expect(swatch.classList.contains(kind)).toBe(outline === kind);
        expect(swatch.classList.contains('ruled')).toBe(isRuled);
        return swatch;
      });
      const hatch = (swatch: Element) => swatch.querySelector('.sketch-hatch')!.getAttribute('d');
      expect(hatch(estimated)).toBeTruthy();
      expect(hatch(projected)).not.toBe(hatch(estimated));
    });

  it('is a dashed or sketched line for a line chart, or dotted where it can\'t be sketched', () => {
    const line = (item: StatusLegendItem, changes?: Changes) =>
      [...draw({ ...item, kind: 'line' }, changes).querySelectorAll('path')].map(path => path.getAttribute('stroke-dasharray'));
    expect(line(ESTIMATED)).toHaveLength(2);
    expect(line(ESTIMATED).every(dashes => dashes && !dashes.startsWith('0 '))).toBe(true);
    expect(line(PROJECTED)).toEqual([null, null]);
    for (const changes of [LOW_VISION, SKETCHBOOK]) expect(line(PROJECTED, changes).every(dashes => dashes?.startsWith('0 '))).toBe(true);
  });

  it('has at least one whole dash, at every line width', () => {
    for (const lineWidth of [1, 2, 3, 5, 8, 15]) {
      const swatch = draw({ ...ESTIMATED, kind: 'line' }, { type: { ...state.config.type, line: { ...state.config.type.line, lineWidth } } });
      const [first, second] = [...swatch.querySelectorAll('path')].map(path => path.getAttribute('stroke-dasharray')!.split(' ').map(Number));
      expect(second).toEqual(first);
      // Each half, which starts with half a dash and ends in half a gap, has a whole one too
      expect(first[0] + first[1]).toBeLessThan(18 * Math.max(1, lineWidth / 4));
    }
  });

  it('has the series\' color, or none', () => {
    expect(draw({ ...PROJECTED, colorIndex: 2 }).classList.contains('series-2')).toBe(true);
    expect(draw(PROJECTED).getAttribute('class')).not.toContain('series-');
  });

  it('has only its outline with the pattern palette, over the series\' pattern if there\'s one', () => {
    const plain = draw(PROJECTED, {}, 'pattern');
    expect(plain.classList.contains('dotted')).toBe(true);
    expect([...plain.children].map(rect => rect.getAttribute('fill'))).toEqual(['white']);
    expect(draw({ ...PROJECTED, colorIndex: 2 }, {}, 'pattern').querySelectorAll(':scope > rect')).toHaveLength(2);
  });
});
