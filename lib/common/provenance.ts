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
// - THE LAST STATEMENT THAT APPLIES to a value wins, so a general one can come
//   first, then its exceptions.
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
  confidence?: { text: string; reason?: string };
  /** The source's own words, linked to where they are on its page */
  quotes: { text: string; url?: string }[];
}

/** A source, and what came from it; or the values with no source */
export interface SourceGroup {
  heading: string;
  url?: string;
  /** Who published it, and when; or which values have no source given */
  facts: string[];
  items: SourceItem[];
}

export interface SourceDetails {
  /** For the Data tab: "NFL.com, and 3 others" */
  summary: string;
  /** For the dialog: empty if the manifest says nothing about its sources */
  groups: SourceGroup[];
}

/** One value in the data: a record's value for one facet */
interface Value {
  place: Place;
  dataset: number;
  series: number;
  record: number;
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
        .map(key => ({ place: ['jim', 'datasets', d, 'series', s, 'records', r, key], dataset: d, series: s, record: r }))));
  });
}

const keyOf = (place: Place) => JSON.stringify(place);

/** For a place, the last statement about it, or about anything it's in; undefined if there's none */
function lastStatementFor(manifest: Data, statements: Data[]): (place: Place) => number | undefined {
  const lastAt = new Map<string, number>();
  statements.forEach((statement, index) => {
    const paths = statement.json === undefined ? ['$'] : all(statement.json);
    for (const path of paths) {
      if (typeof path !== 'string') continue;
      for (const place of placesAt(manifest, path)) lastAt.set(keyOf(place), index);
    }
  });
  return place => {
    let last: number | undefined;
    for (let length = 0; length <= place.length; length++) {
      const index = lastAt.get(keyOf(place.slice(0, length)));
      if (index !== undefined && (last === undefined || index > last)) last = index;
    }
    return last;
  };
}

/** These values in words: "2022 to 2024", or "Harbor (2026); Station (2025 and 2026)" */
function valuesText(values: Value[], jim: Data, total: number, words: Localization): string {
  if (values.length === total) return words.localize(`${TEXT}.all_values`);
  const list = new Intl.ListFormat(words.language, { type: 'conjunction' });
  let listed = 0;

  const labelsOf = (some: Value[]): string => {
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

  const bySeries = new Map<string, Value[]>();
  for (const value of values) {
    const key = `${value.dataset} ${value.series}`;
    bySeries.set(key, [...bySeries.get(key) ?? [], value]);
  }
  const groups = [...bySeries.values()].map(some => ({ some, labels: labelsOf(some) }));
  if (listed > MOST_LISTED) return words.message(`${TEXT}.some_values`, { some: `${values.length}`, all: `${total}` });
  const seriesCount = datasetsOf(jim).reduce((count, dataset) => count + seriesOf(dataset).length, 0);
  // The same for every series, so there's no need to name them
  if (groups.length === seriesCount && groups.every(({ labels }) => labels === groups[0].labels)) return groups[0].labels;
  return groups.map(({ some: [{ dataset, series }], labels }) => words.message(`${TEXT}.in_series`, {
    series: labelText(seriesOf(datasetsOf(jim)[dataset])[series].label, words)
      ?? textOf(seriesOf(datasetsOf(jim)[dataset])[series].key) ?? `${series + 1}`,
    labels,
  })).reduce((first, rest) => words.message(`${TEXT}.and_series`, { first, rest }));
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
 * records filled in, for paths to select them.
 */
export function sourceDetails(manifest: unknown, words: Localization): SourceDetails {
  const jim = isData(manifest) && isData(manifest.jim) ? manifest.jim : {};
  const sources = listOf(jim.sources);
  const statements = listOf(jim.provenance);
  if (!sources.length && !statements.length) return { summary: words.localize(`${TEXT}.unsaid`), groups: [] };

  const values = valuesIn(jim);
  const annotations = listOf(jim.annotations);
  const lastFor = lastStatementFor(manifest as Data, statements);
  const valuesFrom = statements.map((): Value[] => []);
  const unsaid: Value[] = [];
  for (const value of values) {
    const index = lastFor(value.place);
    (index === undefined ? unsaid : valuesFrom[index]).push(value);
  }
  const annotationsFrom = statements.map((): Data[] => []);
  annotations.forEach((annotation, i) => {
    const index = lastFor(['jim', 'annotations', i]);
    if (index !== undefined) annotationsFrom[index].push(annotation);
  });

  const sourceById = new Map(sources.map(source => [textOf(source.id), source]));
  const valueCounts = new Map<string, number>();
  const itemsFrom = new Map<Data, SourceItem[]>();
  const withoutSource: SourceItem[] = [];
  let isSomeInvented = false;
  statements.forEach((statement, index) => {
    const about = [
      ...valuesFrom[index].length ? [valuesText(valuesFrom[index], jim, values.length, words)] : [],
      ...annotationsFrom[index].map(annotation => annotationText(annotation, words)),
    ];
    // Later statements replaced it, or its path selects nothing
    if (!about.length) return;
    const method = METHODS.find(each => each === statement.method);
    if (method === 'invented') isSomeInvented = true;
    const which = about.reduce((first, rest) => words.message(`${TEXT}.and_series`, { first, rest }));
    const formula = isData(statement.derivation) ? textOf(statement.derivation.formula) : undefined;
    const item: SourceItem = {
      values: which,
      method: method && words.localize(`${TEXT}.methods.${method}`),
      notes: [
        ...formula ? [words.message(`${TEXT}.formula`, { formula })] : [],
        ...[isData(statement.derivation) ? statement.derivation.note : undefined, statement.note]
          .map(note => labelText(note, words)).filter(note => note !== undefined),
      ],
      confidence: confidenceIn(statement.confidence, words),
      quotes: [],
    };

    const cited = new Map<Data, string[]>();
    for (const citation of all(statement.sources)) {
      const source = sourceById.get(textOf(isData(citation) ? citation.source : citation));
      if (!source) continue;
      const selector = isData(citation) && isData(citation.selector) ? citation.selector : {};
      const quote = selector.type === 'text-quote' ? textOf(selector.match) : undefined;
      cited.set(source, [...cited.get(source) ?? [], ...quote ? [quote] : []]);
    }
    if (!cited.size) withoutSource.push(item);
    for (const [source, quotes] of cited) {
      const url = webPage(source.url);
      itemsFrom.set(source, [...itemsFrom.get(source) ?? [], {
        ...item,
        method: method === 'published' && quotes.length ? undefined : item.method,
        quotes: quotes.map(text => ({ text, url: url && linkToWords(url, text) })),
      }]);
      const name = nameOf(source);
      valueCounts.set(name, (valueCounts.get(name) ?? 0) + valuesFrom[index].length);
    }
  });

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
    groups.push({
      heading: words.localize(`${TEXT}.unsaid`), facts: [valuesText(unsaid, jim, values.length, words)], items: [],
    });
  }

  // Whoever published the most of the values comes first
  const names = [...new Set(shown.map(nameOf))].filter(name => name)
    .sort((a, b) => (valueCounts.get(b) ?? 0) - (valueCounts.get(a) ?? 0));
  const invented = words.localize(`${TEXT}.invented`);
  if (!names.length) return { summary: isSomeInvented ? invented : words.localize(`${TEXT}.unsaid`), groups };
  const named = names.length === 1 ? names[0]
    : words.countMessage(`${TEXT}.and_others`, names.length - 1, { name: names[0] });
  return { summary: isSomeInvented ? words.message(`${TEXT}.partly_invented`, { sources: named }) : named, groups };
}
