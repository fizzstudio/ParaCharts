// WHAT ANSWERS SAY about estimated and projected values, data that isn't in
// order of time, and other selected datapoints, on a real chart's data
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../../../../lib/parachart/parachart';
import { factText } from '../../../../lib/common/fact';
import { QUERY_OPERATIONS, queryHeading, type QueryOperation } from '../../../../lib/query';
import { GlobalState, makeDatapointId } from '../../../../lib/state';

type Ask = { kind?: 'top' | 'series' | 'datapoint'; at?: number; selected?: number[]; isShort?: boolean };

/** The movie tickets chart, for 2022 to 2027: 2026 is estimated, and 2027 projected */
async function chartOf(change: (dataset: any) => void = () => {}) {
  const manifest = JSON.parse(readFileSync(resolve(__dirname, '../../../stories/uncertainty/movie-tickets.json'), 'utf8'));
  // So that there's a place for the series, which a vertical bar chart with only one doesn't have
  manifest.jim.datasets[0].representation.subtype = 'line';
  change(manifest.jim.datasets[0]);
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  const { paraState } = globalState;
  await paraState.setManifest(manifest);
  const chart = paraState.chartInfo as any;
  if (chart.navMap._layers.size < 2) chart._populateNavMap();
  /** With the reader somewhere, and datapoints selected, by their places in the data */
  const targetAt = ({ kind = 'datapoint', at = 0, selected = [] }: Ask) => {
    const node = ([...chart.navMap._layers.values()].flat() as any[]).flatMap(layer => layer.nodes)
      .filter(each => each.type === kind).find(each => kind !== 'datapoint' || each.options.index === at);
    chart.navMap.currentLayer = node.layer;
    node.layer.cursor = node;
    const { key } = chart.model.series[0];
    vi.spyOn(paraState, 'selectedDatapoints', 'get').mockReturnValue(new Set(selected.map(i => makeDatapointId(key, i))));
    return chart.queryTarget;
  };
  return {
    targetAt, chart, words: globalState.l10n,
    ask(id: QueryOperation['id'], where: Ask = {}): string[] {
      const facts = QUERY_OPERATIONS.find(each => each.id === id)!.answer(targetAt(where), chart, globalState.l10n);
      return facts.map(fact => where.isShort && typeof fact !== 'string' ? fact.short : factText(fact));
    },
  };
}

afterEach(() => void vi.restoreAllMocks());

describe('an estimated or projected value', () => {
  it('is said to be one in Details, first', async () => {
    const { ask } = await chartOf();
    expect(ask('details', { at: 5 })[0]).toBe('Projected value. 2027, $34.9 billion');
    expect(ask('details', { at: 5, isShort: true })[0]).toBe('Projected value. 2027, $34.9B');
    expect(ask('details', { at: 4 })[0]).toBe('Estimated value. 2026, $35.5 billion');
    expect(ask('details', { at: 0 })[0]).toBe('2022, $25.9 billion');
  });

  it('is marked in Compare, both the reader\'s and the others', async () => {
    const { ask } = await chartOf();
    const [lead, previous, next] = ask('compare', { at: 4 });
    expect(lead).toBe('2026, $35.5 billion (estimated)');
    expect(previous).toMatch(/^Grew by .* from 2025, \$33\.6 billion$/);
    expect(next).toMatch(/^Will decrease by .* in 2027, to \$34\.9 billion \(projected\)$/);
    expect(ask('compare', { at: 0, selected: [4] })[1]).toBe('$9.6 billion less than 2026, with $35.5 billion (estimated)');
  });

  it('is marked in Summarize, and an average says that it includes them', async () => {
    const { ask } = await chartOf();
    expect(ask('summarize', { kind: 'series' })).toEqual([
      'Grew by $9 billion (35%) from 2022 to 2027 (projected)',
      'Highest: 2026, $35.5 billion (estimated)',
      'Lowest: 2022, $25.9 billion',
      'Average: $32.3 billion, including estimated and projected values',
    ]);
    expect(ask('summarize', { at: 0, selected: [5] }).at(-1)).toMatch(/, including projected values$/);
    // None, or nothing else
    expect(ask('summarize', { at: 0, selected: [1] }).join()).not.toMatch(/estimated|projected/);
    const all = await chartOf(({ series }) => series[0].records.forEach((record: any) => { record.status = 'projected'; }));
    expect(all.ask('summarize', { kind: 'series' }).at(-1)).toBe('Average: $32.3 billion (projected)');
  });
});

describe('data that isn\'t in order of time', () => {
  const inOrder = async (...order: number[]) => chartOf(({ series: [series] }) => { series.records = order.map(i => series.records[i]); });

  it('changes from the earliest to the latest, whichever comes first', async () => {
    for (const chart of [await inOrder(0, 1, 2, 3), await inOrder(3, 2, 1, 0), await inOrder(2, 0, 3, 1)]) {
      const change = 'Grew by $7.7 billion (30%) from 2022 to 2025';
      expect(chart.ask('summarize', { kind: 'series' })[0]).toBe(change);
      expect(chart.ask('summarize', { at: 3, selected: [0, 1, 2] })[0]).toBe(change);
    }
  });

  it('is compared by which came first', async () => {
    const { ask } = await inOrder(3, 2, 1, 0);
    const { ask: askForward } = await inOrder(0, 1, 2, 3);
    // 2023: grew from 2022, and will decrease in 2024
    expect(ask('compare', { at: 2 })).toEqual(askForward('compare', { at: 1 }));
    expect(ask('compare', { at: 2 })[1]).toMatch(/^Grew by .* from 2022/);
  });

  it('is only more or less, if the times aren\'t known', async () => {
    const { ask } = await chartOf(({ facets }) => { facets.x.datatype = 'string'; });
    expect(ask('compare', { at: 1 })[1]).toBe('$8 billion more than 2022, with $25.9 billion');
    expect(ask('summarize', { kind: 'series' })[0]).toMatch(/^Highest/);
  });
});

describe('selected datapoints', () => {
  it('don\'t change what\'s said about the whole chart, or a series', async () => {
    const { ask, targetAt, chart, words } = await chartOf();
    for (const kind of ['top', 'series'] as const) {
      expect(ask('source', { kind, selected: [0] })).toEqual(['Screen International, and 2 others']);
      const next = (selected: number[]) => QUERY_OPERATIONS.find(({ id }) => id === 'source')!.next!(targetAt({ kind, selected }), chart, words).map(({ label }) => label);
      expect(next([0])).toEqual(next([]));
    }
    expect(queryHeading(targetAt({ kind: 'top', selected: [0] }), chart, words)).toBe('Ask about this chart');
  });

  it('are still included at a datapoint', async () => {
    const { ask } = await chartOf();
    expect(ask('source', { at: 0, selected: [1] })).toEqual(expect.arrayContaining(['2022', '2023']));
  });
});
