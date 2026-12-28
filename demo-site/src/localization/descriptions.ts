// THE DESCRIPTIONS A CHART MAKES, each on its own, so that a translator can
// see where every phrase ends up
import {
  extendedSummarizerFromModelAndLang, type ExtendedSummarizer, type LangTag, type Model, type PlaneModel,
} from '@fizz/chartsignal-internal';
import { COUNTED, phrasesIn, type LivePhrases, type PhraseTable, type TracedText } from './phrases';

// What a chart says about its axes and size when the reader reaches it: the
// same as ORIENTATION_SENTENCES, and the others there, in lib/chart_types/base_chart.ts
const RECORD_COUNT = ['$.datasets[0].recordCount'];
const ORIENTATION = ['$.datasets[0].axes.dependent', '$.datasets[0].axes.independent', ...RECORD_COUNT];
const WITHOUT_AXES: readonly string[] = ['pie', 'donut', 'scatter'];

/** How many series, and points in each, to look for phrases in. The others say the same things. */
const MOST_SERIES = 4;
const MOST_POINTS = 40;
// One for each place in the chart that a description can name
const MOST_CLUSTERS = 9;

export interface Description {
  id: string;
  title: string;
  /** Make it, with a new summarizer */
  make: (lang: LangTag) => Promise<string>;
}

/**
 * Everything this chart can say, as ParaCharts asks for it. Some types can't
 * make some of these: then `make` fails.
 */
export async function descriptionsOf(model: Model): Promise<Description[]> {
  const text = (summary: (summarizer: ExtendedSummarizer) => Promise<{ text: string }>) =>
    async (lang: LangTag) => (await summary(extendedSummarizerFromModelAndLang(model, lang))).text;
  const keys = model.seriesKeys.slice(0, MOST_SERIES);
  const nameOf = (key: string) => model.atKey(key)!.getLabel();

  const sequences = await Promise.all(keys.map(async (key) => {
    // Only charts with axes have them
    const analysis = await ('getSeriesAnalysis' in model ? (model as PlaneModel).getSeriesAnalysis(key) : undefined);
    return (analysis?.sequences ?? []).map(({ start, end }) => ({
      id: `sequence-${key}-${start}`, title: `On reaching part of ${nameOf(key)}`,
      make: text((s) => s.getSequenceSummary({ seriesKey: key, start, end })),
    }));
  }));

  return [
    { id: 'full', title: 'Full description', make: text((s) => s.getChartSummaryHighlighted()) },
    { id: 'orientation', title: WITHOUT_AXES.includes(model.type) ? 'Size' : 'Axes and size',
      make: text((s) => s.getRequestedSummaries(WITHOUT_AXES.includes(model.type) ? RECORD_COUNT : ORIENTATION)) },
    { id: 'short', title: 'Short description', make: text((s) => s.getConciseSummaryHighlighted()) },
    { id: 'line', title: 'In one line', make: text((s) => s.getRequestedSummaries(['$.datasets[0]._short'])) },
    ...keys.map((key) => ({
      id: `series-${key}`, title: `On reaching ${nameOf(key)}`, make: text((s) => s.getSeriesSummary(key)),
    })),
    ...sequences.flat(),
    // How many there are isn't in the model. Asking for one that isn't there fails.
    ...Array.from({ length: model.type === 'scatter' ? MOST_CLUSTERS : 0 }, (_, index) => ({
      id: `cluster-${index}`, title: `On reaching cluster ${index + 1}`, make: text((s) => s.getClusterSummary(index)),
    })),
    ...keys.flatMap((key) => model.atKey(key)!.datapoints.slice(0, MOST_POINTS).map((point, index) => ({
      id: `point-${key}-${index}`, title: `On reaching a point in ${nameOf(key)}`,
      make: async (lang: LangTag) =>
        extendedSummarizerFromModelAndLang(model, lang).getDatapointSummary(point, 'statusBar'),
    }))),
  ];
}

/** The descriptions that every chart shows, whatever they're made of */
const ALWAYS: readonly string[] = ['full', 'orientation'];

/**
 * The descriptions worth showing, by id, each with its English: those with a
 * phrase that isn't in the ones before. So nothing is read twice, though a
 * chart can have hundreds. Ones this type can't make are left out.
 */
export async function traceUseful(
  descriptions: readonly Description[], phrases: LivePhrases,
): Promise<Map<string, TracedText>> {
  const useful = new Map<string, TracedText>();
  const seen = new Set<string>();
  for (const { id, make } of descriptions) {
    let traced: TracedText;
    try {
      traced = await phrases.trace(() => make('en'));
    } catch {
      continue;
    }
    if (traced.text.trim() === '') continue;
    const used = traced.ranges.map((range) => range.id);
    if (!ALWAYS.includes(id) && used.every((phrase) => seen.has(phrase))) continue;
    for (const phrase of used) seen.add(phrase);
    useful.set(id, traced);
  }
  return useful;
}

/** The phrases ChartSignal has in memory for a language, which every chart on the page uses */
export function phraseTable(model: Model, lang: LangTag): PhraseTable {
  const summarizer = extendedSummarizerFromModelAndLang(model, lang);
  // Not in ChartSignal's types: see phrases.ts
  return (summarizer as unknown as { templates: PhraseTable }).templates;
}

// The part of ChartSignal that puts a noun with a number. Not in its types either.
interface Adapter {
  formatGrammaticalNumber(category: Intl.LDMLPluralRule, word: string, ...rest: unknown[]): string;
}

function adapterFor(model: Model, lang: LangTag): Adapter {
  const summarizer = extendedSummarizerFromModelAndLang(model, lang);
  return (summarizer as unknown as { templum: { formatter: { adapter: Adapter } } }).templum.formatter.adapter;
}

/** The plural ChartSignal makes of an English word */
export const englishPlural = (model: Model, word: string): string =>
  adapterFor(model, 'en').formatGrammaticalNumber('other', word);

/** The plurals ChartSignal makes of the counted phrases, by the singular's name */
export function pluralsMade(model: Model, lang: LangTag): Record<string, string> {
  const phrases = phrasesIn(phraseTable(model, lang));
  const adapter = adapterFor(model, lang);
  return Object.fromEntries(
    COUNTED.map((id) => [id, adapter.formatGrammaticalNumber('other', phrases.get(id)!)]));
}

/**
 * Have ChartSignal ask for a noun's plural before making one, in every chart
 * on the page. `pluralOf` returns undefined to let it make its own.
 */
export function usePlurals(
  model: Model, lang: LangTag, pluralOf: (word: string) => string | undefined,
): void {
  // Every summarizer has its own adapter, so this changes their class
  const adapterClass = Object.getPrototypeOf(adapterFor(model, lang)) as Adapter;
  const format = adapterClass.formatGrammaticalNumber;
  adapterClass.formatGrammaticalNumber = function (category, word, ...rest) {
    const plural = category === 'other' ? pluralOf(word) : undefined;
    // "one" uses the word as it is
    return plural === undefined
      ? format.call(this, category, word, ...rest)
      : format.call(this, 'one', plural, ...rest);
  };
}
