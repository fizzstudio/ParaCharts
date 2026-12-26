// THE DESCRIPTIONS A CHART MAKES, each on its own, so that a translator can
// see where every phrase ends up
import {
  extendedSummarizerFromModelAndLang, type ExtendedSummarizer, type LangTag, type Model,
} from '@fizz/chartsignal-internal';
import { type PhraseTable } from './phrases';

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
