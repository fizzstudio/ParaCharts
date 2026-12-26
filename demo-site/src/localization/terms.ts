// DATASET TERMS: the words in the descriptions and the chart that come from
// its data. The dataset's author translates those, not our translators. But
// English words in the middle of a sentence are distracting, and hide whether
// its grammar works, so translators can put in their own here. They aren't
// saved or downloaded.
import { type Manifest } from '@fizz/chartsignal-internal';
import { checkPhrase } from './phrases';

export interface Term {
  id: string;
  english: string;
  /** Where it's used */
  where: string;
}

/** What the translator typed, by the term's id */
export type TermTexts = Readonly<Record<string, string>>;

interface Topic { baseQuantity?: string; aggregate?: string; locale?: string; entity?: unknown }
/** The parts of a dataset that have words. ChartSignal's types allow more than our charts have. */
interface Words {
  representation: { subtype: string };
  title: string;
  topic?: Topic;
  facets: Record<string, { label: string; units?: string; variableType?: string; datatype?: string }>;
  series: { key: string; label?: string; topic?: Topic; records?: Record<string, string>[] }[];
}
const wordsIn = (manifest: Manifest) =>
  (manifest as unknown as { jim: { datasets: Words[] } }).jim.datasets[0];

/** What the chart, and each series, is about */
const topicsIn = ({ topic, series }: Words): Topic[] =>
  [topic, ...series.map((each) => each.topic)].filter((each) => each !== undefined);

// One term, since it can be one word: "median age", "Medianalter"
const quantityOf = ({ aggregate, baseQuantity }: Topic) => [aggregate, baseQuantity].filter(Boolean).join(' ');
const entityOf = ({ entity }: Topic) => typeof entity === 'string' ? entity : '';

/** The most categories to list: more would be a long way to scroll, for an aid */
const MOST_CATEGORIES = 12;

/** The facet whose values are names, such as a pie's slices. Not codes, such as dates. */
function categoriesIn({ facets, series }: Words): { facet?: string; names: string[] } {
  const facet = Object.keys(facets).find((name) =>
    facets[name].variableType === 'independent' && facets[name].datatype === 'string');
  const names = facet === undefined ? [] : [...new Set(
    series.flatMap(({ records = [] }) => records.map((record) => record[facet])))]
    .filter((name) => name && !/\d/.test(name));
  return { facet, names: names.length > MOST_CATEGORIES ? [] : names };
}

/** Every term in the chart's data. `pluralOf` makes an English plural. */
export function termsOf(manifest: Manifest, pluralOf: (word: string) => string): Term[] {
  const words = wordsIn(manifest);
  const { title, facets, series } = words;
  const topics = topicsIn(words);
  // Each word once, though every series may have it: named after the first
  // that does, which withTerms() looks up the same way
  const termsFor = (kind: string, all: string[], where: string): Term[] =>
    [...new Set(all)].map((english) => ({ id: `${kind}-${all.indexOf(english)}`, english, where }));
  const units = new Set(Object.values(facets).flatMap((facet) => facet.units ?? []));
  const terms: Term[] = [
    ...termsFor('quantity', topics.map(quantityOf), 'What the chart is about, in most sentences'),
    ...termsFor('entity', topics.map(entityOf), 'Who or what the numbers are for'),
    ...termsFor('locale', topics.map(({ locale = '' }) => locale), 'The place, in the first sentence'),
    ...termsFor('series', series.map(({ key, label }) => label ?? key), 'The name of a line, or other series'),
    ...termsFor('category', categoriesIn(words).names, 'A name in the data'),
    // An id can't have spaces
    ...[...units].map((unit) => ({
      id: unitId(unit), english: pluralOf(unit), where: 'The units, in the sentences about the axes' })),
    { id: 'title', english: title, where: 'The chart\'s title' },
    ...Object.entries(facets).map(([name, { label }]) =>
      ({ id: `axis-${name}`, english: label, where: `The label of the ${name}-axis` })),
  ];
  return terms.filter(({ english }) => english !== '');
}

const unitId = (unit: string) => `units-${unit.replace(/\s/g, '_')}`;

/**
 * What's wrong with a term's translation; empty if nothing is. It goes on the
 * page as HTML, with the phrases, so it's checked like one that has no code.
 * Leaving it empty is fine: the English is used.
 */
export const checkTerm = (english: string, text: string): string[] =>
  text.trim() === '' ? [] : checkPhrase(english, text);

/** The chart's data, with these terms in place of its own. The terms must be checked first. */
export function withTerms(manifest: Manifest, texts: TermTexts): Manifest {
  const copy = structuredClone(manifest);
  const words = wordsIn(copy);
  const { series, facets } = words;
  const { facet, names } = categoriesIn(words);
  const topics = topicsIn(words);
  // Before any of them change
  const quantities = topics.map(quantityOf);
  const entities = topics.map(entityOf);
  const locales = topics.map(({ locale = '' }) => locale);
  const labels = series.map(({ key, label }) => label ?? key);

  words.title = texts.title ?? words.title;
  for (const [name, facet] of Object.entries(facets)) {
    facet.label = texts[`axis-${name}`] ?? facet.label;
  }
  topics.forEach((topic, index) => {
    const quantity = texts[`quantity-${quantities.indexOf(quantities[index])}`];
    if (quantity !== undefined) {
      topic.baseQuantity = quantity;
      delete topic.aggregate;
    }
    const locale = texts[`locale-${locales.indexOf(locales[index])}`];
    if (locale !== undefined) topic.locale = locale;
    const entity = texts[`entity-${entities.indexOf(entities[index])}`];
    if (entity !== undefined) topic.entity = entity;
  });
  series.forEach((each, index) => {
    // Not its key, which its data is found by
    const label = texts[`series-${labels.indexOf(labels[index])}`];
    if (label !== undefined) each.label = label;
    if (facet === undefined) return;
    for (const record of each.records ?? []) {
      const name = texts[`category-${names.indexOf(record[facet])}`];
      if (name !== undefined) record[facet] = name;
    }
  });
  // Units stay: they're also codes, which the browser writes "24,5 Jahre"
  // from. termPlural() has their names.
  return copy;
}

/**
 * The plural of a word ChartSignal is about to count, if it's one of these
 * terms: a unit's name, or a term as it was typed, with no English "s"
 */
export function termPlural(word: string, texts: TermTexts): string | undefined {
  return texts[unitId(word)] ?? Object.values(texts).find((text) => text === word);
}
