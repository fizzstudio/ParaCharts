// WHERE A CHART'S DATA CAME FROM, for the Data tab's source line and its Source
// Details dialog (control_panel/dialogs/sources_dialog.ts). It's in the
// manifest, in two lists directly in `jim`:
//
//   "sources": [{ "id": "cap-2022", "title": "NFL salary cap for 2022 ...",
//     "publisher": { "name": "FOX Sports" }, "url": "https://...",
//     "published": "2022-03-08", "accessed": "2026-12-30" }],
//   "provenance": [{ "json": "$.jim.datasets[0].series[*].records[?(@.x=='2022')]",
//     "method": "published", "sources": [{ "source": "cap-2022",
//       "selector": { "type": "text-quote", "match": "will be $208.2 million" } }] }]
//
// - `json` is a JSONPath, or a list of them, as in JIM's `bindings`. What it
//   selects, and everything inside that, is what the statement is about. With no
//   path, it's about everything.
// - THE LAST STATEMENT THAT SAYS WHERE A VALUE CAME FROM wins, so a general one
//   can come first, then its exceptions. It has a `method`, `sources`, or
//   `derivation`, and replaces everything said before it, confidence included.
//   A later statement with none of those, such as a reviewer's `confidence` or
//   `note`, adds to it instead.
// - A PATH THAT CAN'T BE READ, OR THAT SELECTS NOTHING, is a mistake that could
//   give a value the wrong source: if it's for an exception, the general
//   statement still applies. So the dialog says that there is one.
// - `method` is how the values were obtained: published, derived (worked out
//   from other figures), chosen, collected, or invented.
// - `confidence` is how much someone trusts these values: a level, from very-low
//   to very-high, the reason for it, and who says so (`by`). It's on a statement,
//   not a source, which can be right about one value and wrong about another.
//   Without it, nobody has said, which isn't the same as medium.
// - A value that no statement is about has no source given, which isn't the same
//   as `invented`. The dialog says which those are.
//
// JIM doesn't have these properties yet, so its validator rejects them. The
// design, with what's still open: _ignore/ai/provenance/jim-provenance-design.md
//
// All of it is data that someone else wrote: it's shown as text, a link is only
// ever to a web page (webPage()), and a path is never run as code (json_path.ts).

import type { Localization } from '../l10n/l10n';
import { placesAt, type Place } from './json_path';
import { isPointStatus } from './point_status';

const METHODS = ['published', 'derived', 'chosen', 'collected', 'invented'] as const;
const CONFIDENCE_LEVELS = ['very-low', 'low', 'medium', 'high', 'very-high'] as const;
const TEXT = 'cpanel.tabs.data.source_dialog';
// This many labels in a row or more are a range: "2022 to 2026"
const RANGE = 3;
// More labels or ranges than this are only counted
const MOST_LISTED = 12;

type Data = Record<string, unknown>;

/** One thing said about some of the values */
export interface SourceItem {
  /** Which values: "2022 to 2024" */
  values: string;
  /** How they were obtained, unless they're quoted as published, which the quote shows */
  method?: string;
  notes: string[];
  /** How much they're trusted ("Low confidence"), and why */
  confidence?: { text: string; reason?: string; isLow: boolean };
  /** The source's own words, linked to where they are on its page */
  quotes: { text: string; url?: string }[];
}

/** A source, and what came from it; or the values with no source */
export interface SourceGroup {
  heading: string;
  url?: string;
  /** Who published it, and when; which values have no source given; or what's wrong */
  facts: string[];
  items: SourceItem[];
}

/** Where some of the values came from, for the query list's Source (query/source.ts) */
export interface SourceOrigin extends SourceItem {
  /** Whether the manifest says where they came from: a source, or a way that needs none, such as collected */
  isSaid: boolean;
  /** The records that they're in, as places in the manifest */
  records: Place[];
  sources: { name: string; title?: string; url?: string; quotes: SourceItem['quotes'] }[];
}

export interface SourceDetails {
  /** For the Data tab: "NFL.com, and 3 others". Only sources that something came from, not all that are listed. */
  summary: string;
  /** For the dialog: empty if the manifest says nothing about its sources */
  groups: SourceGroup[];
  /** Each origin that some of the values have, once, however many sources it cites */
  origins: SourceOrigin[];
  /** Whether part of the source information has a mistake in it, so some of this may be wrong */
  isMistaken: boolean;
}

/** One value in the data: a record's value for one facet */
interface Value {
  place: Place;
  dataset: number;
  series: number;
  record: number;
  /** The key of the facet it's a value for: "sales" */
  facet: string;
}

// READING THE DATA: anything that isn't what it should be is left out

const isData = (value: unknown): value is Data => typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (value: unknown): Data[] => Array.isArray(value) ? value.filter(isData) : [];
const textOf = (value: unknown): string | undefined => typeof value === 'string' && value.trim() ? value.trim() : undefined;
const all = (value: unknown): unknown[] => Array.isArray(value) ? value : value === undefined ? [] : [value];

/** The address, if it's of a web page: not a script, or a file */
export function webPage(url: unknown): string | undefined {
  try {
    const parsed = new URL(textOf(url) ?? '');
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

/** A link that opens the page at these words, in browsers that can, and otherwise at its top */
export function linkToWords(url: string, words: string): string {
  // A hyphen has a meaning of its own there, and encodeURIComponent leaves it
  const fragment = `:~:text=${encodeURIComponent(words).replace(/-/g, '%2D')}`;
  return url.includes('#') ? `${url}${fragment}` : `${url}#${fragment}`;
}

/** A publisher's or author's name: JIM has either an address, or an object with a name */
function agentName(agent: unknown): string | undefined {
  const url = webPage(agent);
  return url ? new URL(url).hostname.replace(/^www\./, '') : textOf(isData(agent) ? agent.name : agent);
}

const publisherOf = (source: Data) => agentName(source.publisher) ?? agentName(source.creator);
const nameOf = (source: Data) => publisherOf(source) ?? textOf(source.title) ?? textOf(source.id) ?? '';

function dateText(date: unknown, words: Localization): string | undefined {
  const text = textOf(date);
  // Only a whole date: "2024" isn't January 1
  const time = text && /^\d{4}-\d{2}-\d{2}/.test(text) ? Date.parse(text.slice(0, 10)) : NaN;
  return Number.isNaN(time) ? text : new Intl.DateTimeFormat(words.language, { dateStyle: 'long', timeZone: 'UTC' }).format(time);
}

/** A manifest's text, which can be in several languages */
function labelText(label: unknown, words: Localization): string | undefined {
  return textOf(isData(label) ? label[words.language] ?? Object.values(label)[0] : label);
}

// WHICH VALUES each statement is about

const datasetsOf = (jim: Data) => listOf(jim.datasets);
const seriesOf = (dataset: Data) => listOf(dataset.series);
const recordsOf = (series: Data) => listOf(series.records);

function valuesIn(jim: Data): Value[] {
  return datasetsOf(jim).flatMap((dataset, d) => {
    const facets = isData(dataset.facets) ? dataset.facets : {};
    const measured = Object.keys(facets).filter(key => isData(facets[key]) && facets[key].variableType === 'dependent');
    return seriesOf(dataset).flatMap((series, s) => recordsOf(series).flatMap((record, r) =>
      // A value's status isn't a value itself
      measured.filter(key => Object.hasOwn(record, key) && !isPointStatus(textOf(record[key])))
        .map(key => ({ place: ['jim', 'datasets', d, 'series', s, 'records', r, key], dataset: d, series: s, record: r, facet: key }))));
  });
}

const keyOf = (place: Place) => JSON.stringify(place);

/** Whether a statement says where values came from, rather than adding to what's said about them */
const saysOrigin = ({ method, sources, derivation }: Data) => [method, sources, derivation].some(each => each !== undefined);

/**
 * Which statements apply to a place, by their positions in the list: the last
 * one about it, or about anything it's in, that says where it came from, then
 * any later ones that add to that. `unmatched` has the statements with a path
 * that can't be read, or that selects nothing.
 */
function matchStatements(manifest: Data, statements: Data[]) {
  const about = new Map<string, number[]>();
  const unmatched: Data[] = [];
  // Without the records, such as before their file is loaded, a path that
  // selects nothing may still be right
  const hasRecords = datasetsOf(isData(manifest.jim) ? manifest.jim : {})
    .every(dataset => seriesOf(dataset).every(({ records }) => Array.isArray(records)));
  statements.forEach((statement, index) => {
    const paths = statement.json === undefined ? ['$'] : all(statement.json);
    const found = paths.map(path => typeof path === 'string' ? placesAt(manifest, path) : undefined);
    if (!found.length || found.some(places => !places || (!places.length && hasRecords))) unmatched.push(statement);
    for (const place of found.flatMap(places => places ?? [])) {
      const key = keyOf(place);
      about.set(key, [...about.get(key) ?? [], index]);
    }
  });
  const statementsFor = (place: Place): number[] => {
    const indices = new Set<number>();
    for (let length = 0; length <= place.length; length++) {
      for (const index of about.get(keyOf(place.slice(0, length))) ?? []) indices.add(index);
    }
    const inOrder = [...indices].sort((a, b) => a - b);
    return inOrder.slice(Math.max(0, inOrder.findLastIndex(index => saysOrigin(statements[index]))));
  };
  return { statementsFor, unmatched };
}

/**
 * These values in words, out of all of the chart's: "2022 to 2024", or "Harbor
 * (2026); Station (2025 and 2026)". If they're only some of the measures in
 * their records, those are named, since others can be from another source:
 * "Size", or "Size: 2022 to 2024".
 */
function valuesText(values: Value[], jim: Data, everything: readonly Value[], words: Localization): string {
  if (values.length === everything.length) return words.localize(`${TEXT}.all_values`);
  const list = new Intl.ListFormat(words.language, { type: 'conjunction' });
  const joined = (first: string, rest: string) => words.message(`${TEXT}.and_series`, { first, rest });
  let listed = 0;

  const recordKey = ({ dataset, series, record }: Value) => `${dataset} ${series} ${record}`;
  const measureKey = ({ dataset, facet }: Value) => `${dataset} ${facet}`;
  const measureName = ({ dataset, facet }: Value) => {
    const facets = datasetsOf(jim)[dataset].facets as Data;
    return labelText((facets[facet] as Data).label, words) ?? facet;
  };
  const records = new Set(values.map(recordKey));
  // Some records' other measures aren't among these values
  const isSplit = everything.filter(value => records.has(recordKey(value))).length > values.length;
  const measures = new Map(values.map(value => [measureKey(value), measureName(value)]));
  const measureNames = list.format(new Set(measures.values()));
  const ofMeasures = isSplit ? everything.filter(value => measures.has(measureKey(value))) : everything;
  if (isSplit && ofMeasures.length === values.length) return measureNames;

  const recordsText = (some: Value[]): string => {
    const dataset = datasetsOf(jim)[some[0].dataset];
    const facets = isData(dataset.facets) ? dataset.facets : {};
    const [labelKey, facet] = Object.entries(facets).find(([, each]) => isData(each) && each.variableType === 'independent') ?? [];
    // Categories have no order that a range could go by
    const isOrdered = isData(facet) && facet.measure !== 'nominal';
    const records = recordsOf(seriesOf(dataset)[some[0].series]);
    const label = (index: number) => textOf(labelKey && records[index][labelKey]) ?? `${index + 1}`;
    const runs: number[][] = [];
    // A record with several measured facets is only listed once
    for (const index of new Set(some.map(({ record }) => record))) {
      const run = runs.at(-1);
      if (isOrdered && run?.at(-1) === index - 1) run.push(index);
      else runs.push([index]);
    }
    const parts = runs.flatMap(run => run.length >= RANGE
      ? [words.message(`${TEXT}.range`, { first: label(run[0]), last: label(run.at(-1)!) })] : run.map(label));
    listed += parts.length;
    return list.format(parts);
  };

  const labelsOf = (some: Value[]): string => isSplit
    ? [...new Set(some.map(({ facet }) => facet))].map(facet => {
      const ofFacet = some.filter(value => value.facet === facet);
      return words.message(`${TEXT}.of_measure`, { measure: measureName(ofFacet[0]), labels: recordsText(ofFacet) });
    }).reduce(joined)
    : recordsText(some);

  const bySeries = new Map<string, Value[]>();
  for (const value of values) {
    const key = `${value.dataset} ${value.series}`;
    bySeries.set(key, [...bySeries.get(key) ?? [], value]);
  }
  const groups = [...bySeries.values()].map(some => ({ some, labels: labelsOf(some) }));
  if (listed > MOST_LISTED) {
    const count = words.message(`${TEXT}.some_values`, { some: `${values.length}`, all: `${ofMeasures.length}` });
    return isSplit ? words.message(`${TEXT}.of_measure`, { measure: measureNames, labels: count }) : count;
  }
  const seriesCount = datasetsOf(jim).reduce((count, dataset) => count + seriesOf(dataset).length, 0);
  // The same for every series, so there's no need to name them
  if (groups.length === seriesCount && groups.every(({ labels }) => labels === groups[0].labels)) return groups[0].labels;
  return groups.map(({ some: [{ dataset, series }], labels }) => words.message(`${TEXT}.in_series`, {
    series: labelText(seriesOf(datasetsOf(jim)[dataset])[series].label, words)
      ?? textOf(seriesOf(datasetsOf(jim)[dataset])[series].key) ?? `${series + 1}`,
    labels,
  })).reduce(joined);
}

/** How much these values are trusted, in words */
function confidenceIn(confidence: unknown, words: Localization): SourceItem['confidence'] {
  if (!isData(confidence)) return undefined;
  const level = CONFIDENCE_LEVELS.find(each => each === confidence.level);
  if (!level) return undefined;
  const text = words.localize(`${TEXT}.confidence.${level.replace('-', '_')}`);
  const by = agentName(confidence.by);
  return {
    text: by ? words.message(`${TEXT}.confidence.by`, { confidence: text, name: by }) : text,
    reason: labelText(confidence.reason, words),
    isLow: level.endsWith('low'),
  };
}

/** An annotation in words: "Target threshold" */
function annotationText(annotation: Data, words: Localization): string {
  const content = isData(annotation.content) ? annotation.content : {};
  const name = labelText(content.label, words);
  if (content.kind !== 'threshold') return words.localize(`${TEXT}.annotation`);
  return name ? words.message(`${TEXT}.threshold_named`, { name }) : words.localize(`${TEXT}.threshold`);
}

/**
 * What to tell the reader about where the chart's data came from. The manifest
 * is as the author wrote it, except that a dataset loaded from a file needs its
 * records filled in, for paths to select them. With `only`, it's just about the
 * values in those records, and not about annotations.
 */
export function sourceDetails(manifest: unknown, words: Localization, only?: readonly Place[]): SourceDetails {
  const jim = isData(manifest) && isData(manifest.jim) ? manifest.jim : {};
  const sources = listOf(jim.sources);
  const statements = listOf(jim.provenance);
  if (!sources.length && !statements.length) {
    return { summary: words.localize(`${TEXT}.unsaid`), groups: [], origins: [], isMistaken: false };
  }

  const recordOf = ({ place }: Value) => place.slice(0, -1);
  const included = only && new Set(only.map(keyOf));
  const values = valuesIn(jim).filter(value => !included || included.has(keyOf(recordOf(value))));
  const recordsOfValues = (some: Value[]) => [...new Map(some.map(value => [keyOf(recordOf(value)), recordOf(value)])).values()];
  const annotations = only ? [] : listOf(jim.annotations);
  const { statementsFor, unmatched } = matchStatements(manifest as Data, statements);
  // What the same statements apply to is listed together
  const together = new Map<string, { indices: number[]; values: Value[]; annotations: Data[] }>();
  const togetherWith = (place: Place) => {
    const indices = statementsFor(place);
    const key = indices.join();
    if (!together.has(key)) together.set(key, { indices, values: [], annotations: [] });
    return together.get(key)!;
  };
  for (const value of values) togetherWith(value.place).values.push(value);
  annotations.forEach((annotation, i) => togetherWith(['jim', 'annotations', i]).annotations.push(annotation));
  const unsaid = together.get('')?.values ?? [];
  together.delete('');
  // In the order of the statements that say where they came from
  const inOrder = [...together.values()].sort(({ indices: a }, { indices: b }) => a[0] - b[0] || a.length - b.length);

  const sourceById = new Map(sources.map(source => [textOf(source.id), source]));
  const valueCounts = new Map<string, number>();
  const itemsFrom = new Map<Data, SourceItem[]>();
  const withoutSource: SourceItem[] = [];
  const withoutOrigin: SourceItem[] = [];
  const origins: SourceOrigin[] = [];
  // Even if its path is wrong, and nothing shows which values it's about
  let isSomeInvented = unmatched.some(({ method }) => method === 'invented');
  let isSomeUnsaid = unsaid.length > 0;
  // How values were obtained that need no source: collected, derived, or chosen
  const ownMethods = new Set<typeof METHODS[number]>();
  // A path that's wrong, or a source that isn't listed
  let isMistaken = unmatched.length > 0;
  for (const { indices, values: some, annotations: someAnnotations } of inOrder) {
    const about = [
      ...some.length ? [valuesText(some, jim, values, words)] : [],
      ...someAnnotations.map(annotation => annotationText(annotation, words)),
    ];
    // The first says where they came from, if any does, and the others add to it
    const applied = indices.map(index => statements[index]);
    const [statement] = applied;
    const method = METHODS.find(each => each === statement.method);
    if (method === 'invented') isSomeInvented = true;
    const which = about.reduce((first, rest) => words.message(`${TEXT}.and_series`, { first, rest }));
    const formula = isData(statement.derivation) ? textOf(statement.derivation.formula) : undefined;
    const item: SourceItem = {
      values: which,
      method: method && words.localize(`${TEXT}.methods.${method}`),
      notes: [
        ...formula ? [words.message(`${TEXT}.formula`, { formula })] : [],
        ...[isData(statement.derivation) ? statement.derivation.note : undefined, ...applied.map(({ note }) => note)]
          .map(note => labelText(note, words)).filter(note => note !== undefined),
      ],
      confidence: confidenceIn(applied.findLast(({ confidence }) => confidence !== undefined)?.confidence, words),
      quotes: [],
    };

    const cited = new Map<Data, string[]>();
    for (const citation of all(statement.sources)) {
      const source = sourceById.get(textOf(isData(citation) ? citation.source : citation));
      if (!source) {
        isMistaken = true;
        continue;
      }
      const selector = isData(citation) && isData(citation.selector) ? citation.selector : {};
      const quote = selector.type === 'text-quote' ? textOf(selector.match) : undefined;
      cited.set(source, [...cited.get(source) ?? [], ...quote ? [quote] : []]);
    }
    const citedSources = [...cited].map(([source, quotes]) => {
      const url = webPage(source.url);
      return { name: nameOf(source), title: textOf(source.title), url, quotes: quotes.map(text => ({ text, url: url && linkToWords(url, text) })) };
    });
    if (some.length) {
      origins.push({ ...item, records: recordsOfValues(some), sources: citedSources,
        isSaid: cited.size > 0 || (!!method && method !== 'published'),
        method: method === 'published' && cited.size ? undefined : item.method });
    }
    if (!cited.size) {
      (saysOrigin(statement) ? withoutSource : withoutOrigin).push(item);
      if (some.length && (!method || method === 'published')) isSomeUnsaid = true;
      else if (some.length && method && method !== 'invented') ownMethods.add(method);
    }
    for (const [i, source] of [...cited.keys()].entries()) {
      const { quotes } = citedSources[i];
      itemsFrom.set(source, [...itemsFrom.get(source) ?? [], {
        ...item,
        method: method === 'published' && quotes.length ? undefined : item.method,
        quotes,
      }]);
      const name = nameOf(source);
      valueCounts.set(name, (valueCounts.get(name) ?? 0) + some.length);
    }
  }

  // A source that's only where another got its figures is named with that one
  const primaries = new Set(sources.map(source => textOf(source.primarySource)).filter(id => id !== undefined));
  const shown = sources.filter(source => itemsFrom.has(source) || !primaries.has(textOf(source.id) ?? ''));
  const groups: SourceGroup[] = shown.map(source => {
    const publisher = textOf(source.title) ? publisherOf(source) : undefined;
    const primary = sourceById.get(textOf(source.primarySource));
    return {
      heading: textOf(source.title) ?? nameOf(source),
      url: webPage(source.url),
      facts: [
        ...publisher ? [publisher] : [],
        ...(['published', 'updated', 'accessed'] as const).flatMap(event => {
          const date = dateText(source[event], words);
          return date ? [words.message(`${TEXT}.${event}`, { date })] : [];
        }),
        ...primary ? [words.message(`${TEXT}.primary`, { source: nameOf(primary) })] : [],
      ],
      items: itemsFrom.get(source) ?? [],
    };
  });
  if (withoutSource.length) groups.push({ heading: words.localize(`${TEXT}.no_source`), facts: [], items: withoutSource });
  if (unsaid.length) {
    origins.push({ values: valuesText(unsaid, jim, values, words), isSaid: false, records: recordsOfValues(unsaid), notes: [], quotes: [], sources: [] });
  }
  if (unsaid.length || withoutOrigin.length) {
    groups.push({
      heading: words.localize(`${TEXT}.unsaid`),
      facts: unsaid.length ? [valuesText(unsaid, jim, values, words)] : [],
      items: withoutOrigin,
    });
  }
  // First, since it's about everything below it
  if (isMistaken) {
    groups.unshift({ heading: words.localize(`${TEXT}.unmatched`), facts: [words.localize(`${TEXT}.unmatched_note`)], items: [] });
  }

  // Only the sources that something came from: a source can be listed with
  // nothing from it, such as when a later statement says otherwise. Whoever
  // published the most of the values comes first.
  const names = [...new Set(shown.filter(source => itemsFrom.has(source)).map(nameOf))].filter(name => name)
    .sort((a, b) => (valueCounts.get(b) ?? 0) - (valueCounts.get(a) ?? 0));
  return { summary: summaryText({ names, isSomeInvented, isSomeUnsaid, ownMethods: [...ownMethods] }, words), groups, origins, isMistaken };
}

/**
 * Where all of the values came from, in a few words. It mustn't say more than
 * is true of them all: "Made up" is only for a chart that's all made up, and a
 * publisher isn't credited with what the author collected.
 */
function summaryText({ names, isSomeInvented, isSomeUnsaid, ownMethods }: {
  names: string[]; isSomeInvented: boolean; isSomeUnsaid: boolean; ownMethods: string[];
}, words: Localization): string {
  const text = (key: string) => words.localize(`${TEXT}.${key}`);
  let summary: string;
  if (names.length) {
    const sources = names.length === 1 ? names[0]
      : words.countMessage(`${TEXT}.and_others`, names.length - 1, { name: names[0] });
    summary = isSomeInvented ? words.message(`${TEXT}.partly_invented`, { sources })
      : ownMethods.length ? words.message(`${TEXT}.partly_from`, { sources }) : sources;
  } else if (ownMethods.length) {
    summary = text(isSomeInvented ? 'partly_invented_only' : ownMethods.length > 1 ? 'several_methods' : `methods.${ownMethods[0]}`);
  } else {
    return text(!isSomeInvented ? 'unsaid' : isSomeUnsaid ? 'invented_others_unsaid' : 'invented');
  }
  return isSomeUnsaid ? words.message(`${TEXT}.some_unsaid`, { sources: summary }) : summary;
}
