// WHAT EACH TYPE OF CHART SAYS WHEN IT'S QUERIED (the `q` key, and
// queryData() in the API), at each kind of place that a reader can be.
//
// The answers are in query_answers.json, so that a change to any of them shows
// in review. If a change is meant, add -u to the command that runs this.
//
// How: real data, navigation, and chart types, with the datasets that the
// localization page has for every type. Nothing's drawn: a test can't draw a
// whole chart, so a point's view is stood in for.
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../../../../lib/parachart/parachart';
import { operationsFor, queryHeading } from '../../../../lib/query';
import type { NavMap, NavNode } from '../../../../lib/view/layers/data/navigation';
import { GlobalState, makeDatapointId, type ParaState } from '../../../../lib/state';

const CHARTS = [
  ['line', 'median-age'], ['line', 'china-gdp'], ['stepline', 'china-gdp'], ['column', 'greece-unemployment'], ['column', 'china-gdp'],
  ['bar', 'greece-unemployment'], ['lollipop', 'greece-unemployment'], ['combo', 'combo-sales'], ['pie', 'universe'], ['donut', 'universe'],
  ['venn', 'animals'], ['scatter', 'plants'], ['bubble', 'happiness'], ['heatmap', 'geyser'], ['histogram', 'geyser'], ['waterfall', 'share-price'],
];

afterEach(() => void vi.restoreAllMocks());

// Combo charts and Venn diagrams have no navigation at the moment (it can't be
// built from navSchemas), so this makes the places that a reader could be
function placesIn({ chartInfo, model }: ParaState) {
  const map = chartInfo.navMap!;
  const [series, points] = [map.newLayer('series'), map.newLayer('points')];
  for (const { key, datapoints } of model!.series) {
    series.newNode('series', { seriesKey: key });
    datapoints.forEach((_, index) => points.newNode('datapoint', { seriesKey: key, index }));
  }
  if (chartInfo.type !== 'venn') return;
  const parts = map.newLayer('parts');
  const [first, second] = model!.seriesKeys;
  parts.newNode('venn-part', { seriesKey: first, part: 'only' });
  parts.newNode('venn-part', { seriesKey: first, part: 'pair', otherSeriesKey: second });
}

async function chartOf(type: string, data: string): Promise<ParaState> {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  const { paraState } = globalState;
  const manifest = JSON.parse(readFileSync(resolve(__dirname, `../../../../demo-site/public/tools/localization/data/${data}.json`), 'utf8'));
  manifest.jim.datasets[0].representation.subtype = type;
  await paraState.setManifest(manifest);
  const chartInfo = paraState.chartInfo as any;
  if (type === 'scatter') chartInfo._clustering = await chartInfo._generateClustering();
  // Done already, unless it had to wait for the clusters
  if (type === 'combo' || type === 'venn') placesIn(paraState);
  else if (chartInfo.navMap._layers.size < 2) chartInfo._populateNavMap();
  const viewOf = (seriesKey: string, index: number): unknown => {
    const series = chartInfo.model.atKey(seriesKey);
    return index in series.datapoints ? {
      datapoint: series.datapoints[index], series, seriesKey, index,
      get prev() { return viewOf(seriesKey, index - 1); },
      get next() { return viewOf(seriesKey, index + 1); },
      equals: (other: any) => other.seriesKey === seriesKey && other.index === index,
    } : undefined;
  };
  chartInfo._paraView = { documentView: { chartLayers: { dataLayer: { datapointView: viewOf } } } };
  return paraState;
}

function answersOf(paraState: ParaState) {
  const announce = vi.spyOn(paraState, 'announce').mockImplementation(() => {});
  const chartInfo = paraState.chartInfo as any;
  const map: NavMap = chartInfo.navMap;
  const answerAt = (node: NavNode, operation?: 'describe' | 'summarize') => {
    map.currentLayer = node.layer;
    node.layer.cursor = node;
    announce.mockClear();
    try { chartInfo.queryData(operation); } catch (error) { return [`${error}`]; }
    return [announce.mock.calls.at(-1)?.[0]].flat();
  };
  const answers: Record<string, unknown> = {};
  // The first, second, and last of each kind of node
  const byType = Map.groupBy([...(map as any)._layers.values()].flat().flatMap((layer: any) => layer.nodes as NavNode[]), node => node.type);
  for (const [type, nodes] of byType) {
    for (const i of new Set([0, 1, nodes.length - 1])) if (nodes[i]) answers[`${type} ${i + 1} of ${nodes.length}`] = answerAt(nodes[i]);
  }
  const points = byType.get('datapoint') ?? byType.get('scatterpoint') ?? [];
  // What its popup says, and moving to it. A Venn diagram has messages of its own.
  if (points.length && chartInfo.type !== 'venn') {
    answers['a datapoint\'s message'] = chartInfo.datapointFacts((points[0] as any).datapoints[0]);
  }
  if (points.length > 2) {
    const idOf = (node: any) => makeDatapointId(node.options.seriesKey, node.options.index);
    const selected = vi.spyOn(paraState, 'selectedDatapoints', 'get');
    for (const [name, at, some] of [['another selected', 0, [2]], ['two others selected', 0, [1, 2]], ['it and another selected', 1, [1, 2]], ['only it selected', 1, [1]]] as const) {
      selected.mockReturnValue(new Set(some.map(i => idOf(points[i]))));
      answers[name] = answerAt(points[at]);
      if (name === 'only it selected' || name === 'it and another selected') answers[`${name}, described`] = answerAt(points[at], 'describe');
      if (name === 'two others selected' && !['venn', 'waterfall'].includes(chartInfo.type)) answers[`${name}, summarized`] = answerAt(points[at], 'summarize');
    }
    const [series] = byType.get('series') ?? [];
    if (series && chartInfo.type !== 'venn') answers['a series, summarized'] = answerAt(series, 'summarize');
  }
  return answers;
}

it('says the same as is recorded, for every type of chart', async () => {
  const answers: Record<string, unknown> = {};
  for (const [type, data] of CHARTS) {
    answers[`${type}: ${data}`] = answersOf(await chartOf(type, data));
  }
  await expect(`${JSON.stringify(answers, undefined, 2)}\n`).toMatchFileSnapshot('query_answers.json');
}, 60_000);

it('says what the list is about, and offers what suits it', async () => {
  const listAt = async (type: string, data: string, kind: string, index: number, selected: number[] = []) => {
    const paraState = await chartOf(type, data);
    const chart = paraState.chartInfo as any;
    const nodes = ([...chart.navMap._layers.values()].flat() as any[]).flatMap(layer => layer.nodes).filter(node => node.type === kind);
    chart.navMap.currentLayer = nodes[index].layer;
    nodes[index].layer.cursor = nodes[index];
    vi.spyOn(paraState, 'selectedDatapoints', 'get').mockReturnValue(
      new Set(selected.map(i => makeDatapointId(nodes[i].options.seriesKey, nodes[i].options.index))));
    const target = chart.queryTarget;
    return [queryHeading(target, chart, paraState.globalState.l10n), ...operationsFor(target, chart).map(({ id }) => id)];
  };
  expect(await listAt('line', 'median-age', 'top', 0)).toEqual(['Ask about this chart', 'describe', 'summarize', 'source']);
  // Several series, so there's no one thing to summarize
  expect(await listAt('line', 'china-gdp', 'top', 0)).toEqual(['Ask about this chart', 'describe', 'source']);
  expect(await listAt('line', 'median-age', 'datapoint', 0)).toEqual(['Ask about 1950', 'describe', 'compare', 'source']);
  expect(await listAt('line', 'china-gdp', 'datapoint', 0)).toEqual(['Ask about Industry, 2008', 'describe', 'compare', 'source']);
  expect(await listAt('line', 'china-gdp', 'series', 0)).toEqual(['Ask about Industry', 'describe', 'summarize', 'source']);
  expect(await listAt('line', 'china-gdp', 'chord', 0)).toEqual(['Ask about these 3 datapoints', 'describe', 'summarize', 'source']);
  // Itself isn't counted, or compared with
  expect(await listAt('line', 'median-age', 'datapoint', 1, [1, 2])).toEqual(['Ask about 1955 and 1 selected datapoint', 'describe', 'compare', 'summarize', 'source']);
  expect(await listAt('line', 'median-age', 'datapoint', 1, [1])).toEqual(['Ask about 1955', 'describe', 'compare', 'source']);
  // Nothing to compare it with, until another is selected
  expect(await listAt('pie', 'universe', 'datapoint', 0)).toEqual(['Ask about Dark Energy', 'describe', 'source']);
  expect(await listAt('pie', 'universe', 'datapoint', 0, [2])).toEqual(['Ask about Dark Energy and 1 selected datapoint', 'describe', 'compare', 'summarize', 'source']);
  expect(await listAt('venn', 'animals', 'datapoint', 0, [2])).toEqual(['Ask about Flying Animals, Eagle and 1 selected datapoint', 'describe', 'source']);
}, 60_000);
