// THE DESCRIPTIONS A CHART MAKES, each on its own, so that a translator can
// see where every phrase ends up
import {
  extendedSummarizerFromModelAndLang, type ExtendedSummarizer, type LangTag, type Model,
} from '@fizz/chartsignal-internal';
import { COUNTED, phrasesIn, type PhraseTable } from './phrases';

// What a line chart says about its axes when the reader reaches it: the same
// as ORIENTATION_SENTENCES in lib/chart_types/base_chart.ts
const ORIENTATION = [
  '$.datasets[0].axes.dependent',
  '$.datasets[0].axes.independent',
  '$.datasets[0].recordCount',
];

export interface Description {
  id: string;
  title: string;
  /** Make it, with a new summarizer */
  make: (lang: LangTag) => Promise<string>;
}

export function descriptionsOf(model: Model): Description[] {
  const text = (summary: (summarizer: ExtendedSummarizer) => Promise<{ text: string }>) =>
    async (lang: LangTag) => (await summary(extendedSummarizerFromModelAndLang(model, lang))).text;
  return [
    { id: 'full', title: 'Full description', make: text((s) => s.getChartSummaryHighlighted()) },
    { id: 'orientation', title: 'Axes and size', make: text((s) => s.getRequestedSummaries(ORIENTATION)) },
    { id: 'short', title: 'Short description', make: text((s) => s.getConciseSummaryHighlighted()) },
    ...model.seriesKeys.map((key, index) => ({
      id: `series-${index}`, title: 'On reaching the line', make: text((s) => s.getSeriesSummary(key)),
    })),
  ];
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
