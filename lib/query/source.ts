// WHERE A DATAPOINT CAME FROM, in words, for the query list's Source: how it was
// obtained, if it wasn't simply published; who from; low confidence, if there is
// any; then the source's own words, and any notes. The most useful comes first,
// so that a listener can stop it early. What the manifest says is worked out in
// common/provenance.ts.

import type { Datapoint } from '@fizz/chartsignal-internal';
import { type SourceOrigin, sourceDetails } from '../common/provenance';
import type { Place } from '../common/json_path';
import type { Localization } from '../l10n/l10n';
import { isSamePoint } from './compare';
import type { QueryChart, QueryFollowUp, QueryTarget } from './operations';

const DIALOG = 'cpanel.tabs.data.source_dialog';
const TEXT = 'messages.query.source';
// More sources than this are only in Source Details
const MOST_LINKS = 3;
// More origins than this are too long to listen to, so they're only summed up
const MOST_SAID = 3;

const pointsOf = ({ points, selected }: QueryTarget): Datapoint[] =>
  [...points, ...selected.filter(other => !points.some(point => isSamePoint(point, other)))];

/** What the target's sources are, or the whole chart's, if it isn't about particular records */
function detailsFor(target: QueryTarget, chart: QueryChart, words: Localization) {
  const places = pointsOf(target).map(point => chart.placeOf(point));
  const only = places.length && places.every(place => place !== undefined) ? places as Place[] : undefined;
  return { ...sourceDetails(chart.sourceManifest, words, only), isWholeChart: !only };
}

function originText({ isSaid, method, sources, confidence, notes }: SourceOrigin, words: Localization): string[] {
  const names = new Intl.ListFormat(words.language, { type: 'conjunction' }).format(new Set(sources.map(({ name }) => name).filter(name => name)));
  const isLow = !!confidence?.isLow;
  return [
    ...method ? [method] : [],
    ...names ? [words.message(`${TEXT}.from`, { sources: names })] : [],
    ...!isSaid ? [words.localize(`${DIALOG}.unsaid`)] : [],
    ...isLow ? [confidence.text] : [],
    ...isLow && confidence.reason ? [confidence.reason] : [],
    ...sources.flatMap(({ quotes }) => quotes.map(quote => words.message(`${DIALOG}.quote`, { words: quote.text }))),
    ...notes,
  ];
}

export function sourceText(target: QueryTarget, chart: QueryChart, words: Localization): string[] {
  const { summary, origins, isMistaken, isWholeChart } = detailsFor(target, chart, words);
  const said = !origins.length ? [summary]
    // A point that isn't a record of its own, such as a histogram's bar, has
    // only the whole chart's
    : isWholeChart ? [target.kind === 'top' ? summary : words.message(`${TEXT}.whole_chart`, { summary })]
      : origins.length === 1 ? originText(origins[0], words)
        // Which values, then where they came from
        : origins.length > MOST_SAID ? [summary] : origins.flatMap(origin => [origin.values, ...originText(origin, words)]);
  return isMistaken ? [...said, words.localize(`${DIALOG}.unmatched`)] : said;
}

/** What a reader can do after hearing it: nothing, if no source was given */
export function sourceFollowUps(target: QueryTarget, chart: QueryChart, words: Localization): QueryFollowUp[] {
  const { origins, isWholeChart } = detailsFor(target, chart, words);
  const all = sourceDetails(chart.sourceManifest, words);
  if (!all.groups.length) return [];

  const cited = isWholeChart ? [] : origins.flatMap(({ sources }) => sources);
  const links = new Map<string, QueryFollowUp>();
  for (const { name, title, url, quotes } of cited) {
    // Two of a publisher's pages are told apart by their titles
    const isShared = cited.some(other => other.name === name && other.url !== url);
    // At its words, if there's only one place in it to open
    const isOnePlace = origins.length === 1 && quotes.length === 1;
    if (url && !links.has(url)) links.set(url, { label: words.message(`${TEXT}.open`, { source: isShared && title ? title : name }), url: isOnePlace ? quotes[0].url : url });
  }

  // The others from the same source, if there's only one
  const names = new Set(origins.flatMap(({ sources }) => sources.map(({ name }) => name)));
  const [name] = names;
  let others: QueryFollowUp[] = [];
  if (!isWholeChart && names.size === 1) {
    const from = new Set(all.origins.filter(({ sources }) => sources.some(source => source.name === name))
      .flatMap(({ records }) => records.map(record => JSON.stringify(record))));
    const points = chart.model!.series.flatMap(({ datapoints }) => datapoints)
      .filter(point => from.has(JSON.stringify(chart.placeOf(point))));
    if (points.length > pointsOf(target).length) {
      others = [{ label: words.countMessage(`${TEXT}.select`, points.length, { source: name }), select: points }];
    }
  }
  return [
    ...links.size <= MOST_LINKS ? links.values() : [],
    { label: words.localize(`${TEXT}.details`), details: all.groups },
    ...others,
  ];
}
