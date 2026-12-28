// THE CHARTS TO TRANSLATE WITH, in the order that Next goes through them.
// Together, they use every phrase that a chart can (localization_charts.test.ts
// checks that). The page's address has the chart, as it has the language
// (language.ts), so changing it loads the page again.
//
// Imported before ParaCharts, so that the page's chart has its data and type
// before it starts.
import { type ChartType } from '@fizz/chartsignal-internal';
import chartPhrases from './chart_phrases.json';

/** The types in the menu */
export const TYPE_NAMES = {
  line: 'Line', stepline: 'Step line', column: 'Vertical bar', bar: 'Horizontal bar', lollipop: 'Lollipop',
  combo: 'Combo', waterfall: 'Waterfall', scatter: 'Scatter', heatmap: 'Heatmap', histogram: 'Histogram',
  bubble: 'Bubble', pie: 'Pie', donut: 'Donut', venn: 'Venn',
} as const satisfies Partial<Record<ChartType, string>>;
export type MenuType = keyof typeof TYPE_NAMES;

/** The datasets, by file name (public/tools/localization/data/). ParaCharts can show the same one as several types. */
export const DATASETS: Readonly<Record<string, { name: string; types: readonly MenuType[] }>> = {
  'median-age': { name: 'Median age in Vietnam', types: ['line', 'stepline', 'column'] },
  'china-gdp': { name: 'GDP by sector in China', types: ['line', 'column'] },
  'bric-gdp': { name: 'GDP of four countries', types: ['line'] },
  'india-workforce': { name: 'Workers by sector in India', types: ['line'] },
  'samsung-profit': { name: 'Samsung\'s profit', types: ['line'] },
  'museums-crossing': { name: 'Museums: lines that cross often', types: ['line'] },
  'museums-falling': { name: 'Museums: lines that fall together', types: ['line'] },
  'museums-converging': { name: 'Museums: lines that meet', types: ['line'] },
  'museums-tracking': { name: 'Museums: lines that stay close', types: ['line'] },
  'greece-unemployment': { name: 'Unemployment in Greece', types: ['column', 'bar', 'lollipop'] },
  'us-colleges': { name: 'College enrollment in the US', types: ['column'] },
  'truck-sales': { name: 'Truck sales', types: ['column'] },
  'india-ages': { name: 'Ages in India', types: ['column'] },
  'combo-sales': { name: 'Sales by month', types: ['column', 'combo', 'pie'] },
  'share-price': { name: 'Share price', types: ['waterfall'] },
  'museum-change': { name: 'Museum visitors', types: ['waterfall'] },
  'geyser': { name: 'Geyser eruptions', types: ['scatter', 'heatmap', 'histogram'] },
  'heating': { name: 'Heating: strong and negative', types: ['scatter'] },
  'plants': { name: 'Plants: moderate and positive', types: ['scatter'] },
  'sleep': { name: 'Sleep: weak and negative', types: ['scatter'] },
  'shoes': { name: 'Shoe sizes: no correlation', types: ['scatter'] },
  // Made up: a cluster in each of the nine places that a description can name
  'park-trees': { name: 'Trees: clusters in nine places', types: ['scatter'] },
  'happiness': { name: 'World happiness', types: ['bubble'] },
  'universe': { name: 'Energy in the Universe', types: ['donut', 'pie'] },
  // Made up: enough slices that a description counts some, rather than naming them
  'library-books': { name: 'Library books: many slices', types: ['pie'] },
  'animals': { name: 'Animals by habitat', types: ['venn'] },
};

export interface ChartChoice {
  type: MenuType;
  data: string;
}

/** Every chart, by type and then dataset */
export const CHARTS: readonly ChartChoice[] = (Object.keys(TYPE_NAMES) as MenuType[]).flatMap((type) =>
  Object.keys(DATASETS).filter((data) => DATASETS[data].types.includes(type)).map((data) => ({ type, data })));

/**
 * The phrases that a chart's descriptions use, by name. From a file, since
 * finding them means making every description. localization_charts.test.ts
 * writes it, and fails if it's out of date.
 */
export const phrasesOf = ({ type, data }: ChartChoice): readonly string[] =>
  (chartPhrases as Record<string, string[]>)[`${data}/${type}`] ?? [];

/** The chart in an address's query. If there's no such pair, one of that type, or else the first. */
export function chartFrom(search: string): ChartChoice {
  const query = new URLSearchParams(search);
  const ofType = CHARTS.filter(({ type }) => type === query.get('type'));
  return ofType.find(({ data }) => data === query.get('data')) ?? ofType[0] ?? CHARTS[0];
}

/** The address of a chart in a language */
export const addressOf = (language: string, { type, data }: ChartChoice): string =>
  `?${new URLSearchParams({ language, type, data })}`;

export const CHART = chartFrom(location.search);
export const DATA_URL = `data/${CHART.data}.json`;

// The page has the chart already, but ParaCharts hasn't started it
const chart = document.querySelector('para-chart');
chart?.setAttribute('forcecharttype', CHART.type);
chart?.setAttribute('manifest', DATA_URL);
