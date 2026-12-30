// The query list's Source: where a datapoint came from, in words, and what a
// reader can do next, on our own charts' real sources
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dataFromManifest, type Datapoint } from '@fizz/chartsignal-internal';
import '../../../../lib/parachart/parachart';
import type { QueryMenuItem } from '../../../../lib/components';
import { ParaView } from '../../../../lib/paraview';
import { operationsFor, QUERY_OPERATIONS, type QueryTarget } from '../../../../lib/query';
import { sourceFollowUps, sourceText } from '../../../../lib/query/source';
import { GlobalState } from '../../../../lib/state';

const manifestOf = (path: string) => JSON.parse(readFileSync(resolve(__dirname, '../../../..', path), 'utf8'));
const story = (name: string) => manifestOf(`src/stories/uncertainty/${name}.json`);

async function stateOf(manifest: any, data?: any) {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  await globalState.paraState.setManifest(manifest, data);
  return globalState.paraState;
}

async function ask(manifest: any, { at = 0, selected = [] as number[], kind = 'datapoint' as QueryTarget['kind'] } = {}, data?: any) {
  const paraState = await stateOf(manifest, data);
  const chart = paraState.chartInfo;
  const points: Datapoint[] = [...chart.model!.series[0].datapoints];
  const target: QueryTarget = {
    kind, points: kind === 'top' ? [] : kind === 'series' ? points : [points[at]], selected: selected.map(i => points[i]),
  };
  const words = paraState.globalState.l10n;
  return {
    text: sourceText(target, chart, words), next: sourceFollowUps(target, chart, words),
    operations: operationsFor(target, chart).map(({ id }) => id), target, paraState,
  };
}
const labels = (next: { label: string }[]) => next.map(({ label }) => label);

afterEach(() => void vi.restoreAllMocks());

describe('Source', () => {
  it('says who a value is from, in their own words', async () => {
    const { text, next } = await ask(story('nfl-salary-cap'));
    expect(text).toEqual(['From FOX Sports', '“The NFL\'s salary cap for 2022 will be $208.2 million”']);
    expect(labels(next)).toEqual(['Open FOX Sports', 'Open Source Details']);
    // At those words
    expect(next[0].url).toContain('#:~:text=The%20NFL');
  });

  it('says first how a value was obtained, if it wasn\'t published', async () => {
    expect((await ask(story('nfl-salary-cap'), { at: 5 })).text.slice(0, 2)).toEqual(['Chosen by the chart\'s author', 'From Yahoo Sports']);
    expect((await ask(story('coffee-carts'))).text[0]).toBe('Made up');
  });

  it('says that confidence is low, and why', async () => {
    const { text } = await ask(story('movie-tickets'), { at: 2 });
    expect(text.slice(0, 2)).toEqual(['From Koimoi', 'Low confidence']);
    expect(text[2]).toMatch(/^No other source was found/);
  });

  it('says which values came from where, for several, and sums up more than three', async () => {
    const { text } = await ask(story('movie-tickets'), { at: 0, selected: [1, 3] });
    expect(text.filter(line => !line.startsWith('“'))).toEqual(['2022', 'From Gower Street Analytics', '2023 and 2025', 'From Screen International']);
    expect((await ask(story('movie-tickets'), { kind: 'series' })).text).toEqual(['Screen International, and 2 others']);
    expect((await ask(story('movie-tickets'), { kind: 'top' })).text).toEqual(['Screen International, and 2 others']);
  });

  it('offers to select the others from the same source', async () => {
    const { next } = await ask(story('global-temperature'), { at: 5 });
    expect(next.at(-1)!.label).toBe('Select the 2 datapoints from Met Office');
    expect(next.at(-1)!.select!.map(({ datapointIndex }) => datapointIndex)).toEqual([4, 5]);
  });

  it('tells a publisher\'s pages apart by their titles', async () => {
    const opens = labels((await ask(story('global-temperature'), { at: 0, selected: [1] })).next).filter(label => label !== 'Open Source Details' && label.startsWith('Open'));
    expect(opens).toHaveLength(2);
    expect(new Set(opens).size).toBe(2);
  });

  it('is offered with no source, and says so, with nothing to do next', async () => {
    const { text, next, operations } = await ask(manifestOf('demo-site/public/tools/localization/data/median-age.json'));
    expect(operations).toEqual(['compare', 'describe', 'source']);
    expect(text).toEqual(['Source not given']);
    expect(next).toEqual([]);
  });

  it('says that there\'s no source for a value that\'s only said to be published', async () => {
    const manifest = story('nfl-salary-cap');
    manifest.jim.provenance = [{ method: 'published' }];
    expect((await ask(manifest)).text).toEqual(['As published', 'Source not given']);
  });

  it('warns if part of the source information is wrong', async () => {
    const manifest = story('nfl-salary-cap');
    manifest.jim.provenance.push({ json: '$.jim.nothing', method: 'invented' });
    expect((await ask(manifest)).text.at(-1)).toBe('Some sources may be wrong');
  });

  it('is about the whole chart, if a point isn\'t a record of its own', async () => {
    for (const type of ['histogram', 'heatmap']) {
      const manifest = manifestOf('demo-site/public/tools/localization/data/geyser.json');
      manifest.jim.datasets[0].representation.subtype = type;
      manifest.jim.provenance = [{ method: 'collected' }];
      expect((await ask(manifest)).text).toEqual(['For the whole chart: Collected for this chart']);
    }
  });

  it('isn\'t given for a point that has changed since the manifest', async () => {
    const manifest = story('nfl-salary-cap');
    const paraState = await stateOf(manifest);
    const [point] = paraState.chartInfo.model!.series[0].datapoints;
    expect(paraState.chartInfo.placeOf(point)).toEqual(['jim', 'datasets', 0, 'series', 0, 'records', 0]);
    (paraState.originalManifest as any).jim.datasets[0].series[0].records[0].y = '1';
    expect(paraState.chartInfo.placeOf(point)).toBeUndefined();
  });

  it('finds records that were loaded from a file, whatever the series is called', async () => {
    const manifest = story('nfl-salary-cap');
    const data = dataFromManifest(manifest);
    // As if they were in a file
    for (const series of manifest.jim.datasets[0].series) delete series.records;
    manifest.jim.datasets[0].data = { source: 'external', path: 'cap.csv', format: 'csv' };
    expect((await ask(manifest, {}, data)).text[0]).toBe('From FOX Sports');
  });
});

// The view's part, without drawing a chart
describe('after an answer', () => {
  async function choose(manifest: any, id: string, at = 0) {
    const { paraState, target } = await ask(manifest, { at });
    const shown: { heading: string; items: QueryMenuItem[] }[] = [];
    const noteSaid = vi.fn();
    const announce = vi.spyOn(paraState, 'announce').mockImplementation(() => {});
    const view = Object.assign(Object.create(ParaView.prototype), {
      _globalState: paraState.globalState, _boxOf: () => undefined,
      _queryMenuRef: { value: { show: async (heading: string, items: QueryMenuItem[]) => void shown.push({ heading, items }) } },
      _ariaLiveRegionRef: { value: { noteSaid } },
    });
    view._answerQuery(paraState.chartInfo, QUERY_OPERATIONS.find(operation => operation.id === id)!, target);
    return { shown, announce, noteSaid, paraState };
  }

  it('is announced, if there\'s nothing to do next', async () => {
    const { shown, announce } = await choose(story('nfl-salary-cap'), 'compare');
    expect(shown).toEqual([]);
    expect(announce).toHaveBeenCalledOnce();
  });

  it('is the heading of a second list, if there is, and can be repeated, but isn\'t said twice', async () => {
    const { shown: [{ heading, items }], announce, noteSaid } = await choose(story('nfl-salary-cap'), 'source');
    expect(heading).toMatch(/^From FOX Sports\r\n“/);
    expect(items.map(({ label }) => label)).toEqual(['Open FOX Sports', 'Open Source Details']);
    expect(announce).not.toHaveBeenCalled();
    expect(noteSaid).toHaveBeenCalledWith(heading);
  });

  it('can select the others', async () => {
    const { shown: [{ items }], announce, paraState } = await choose(story('global-temperature'), 'source', 5);
    items.at(-1)!.choose!();
    expect(paraState.selectedDatapoints.size).toBe(2);
    expect(paraState.isSelected(paraState.chartInfo.model!.series[0].key, 4)).toBe(true);
    expect(announce).toHaveBeenCalledWith('2 points selected.');
  });
});
