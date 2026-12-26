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

/** The parts of a dataset that have words. ChartSignal's types allow more than our test chart has. */
interface Words {
  title: string;
  facets: Record<string, { label: string; units?: string }>;
  series: { key: string; label?: string; topic?: { baseQuantity?: string; aggregate?: string; locale?: string } }[];
}
const wordsIn = (manifest: Manifest) =>
  (manifest as unknown as { jim: { datasets: Words[] } }).jim.datasets[0];

/** Every term in the chart's data. `pluralOf` makes an English plural. */
export function termsOf(manifest: Manifest, pluralOf: (word: string) => string): Term[] {
  const { title, facets, series } = wordsIn(manifest);
  const units = new Set(Object.values(facets).flatMap((facet) => facet.units ?? []));
  const terms: Term[] = [
    ...series.flatMap(({ key, label, topic = {} }, index) => [
      // One term, since it can be one word: "median age", "Medianalter"
      { id: `quantity-${index}`, where: 'What the chart is about, in most sentences',
        english: [topic.aggregate, topic.baseQuantity].filter(Boolean).join(' ') },
      { id: `locale-${index}`, english: topic.locale ?? '', where: 'The place, in the first sentence' },
      { id: `series-${index}`, english: label ?? key, where: 'The name of the line' },
    ]),
    ...[...units].map((unit) =>
      ({ id: `units-${unit}`, english: pluralOf(unit), where: 'The units, in the sentences about the axes' })),
    { id: 'title', english: title, where: 'The chart\'s title' },
    ...Object.entries(facets).map(([name, { label }]) =>
      ({ id: `axis-${name}`, english: label, where: `The label of the ${name}-axis` })),
  ];
  return terms.filter(({ english }) => english !== '');
}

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
  words.title = texts.title ?? words.title;
  for (const [name, facet] of Object.entries(words.facets)) {
    facet.label = texts[`axis-${name}`] ?? facet.label;
  }
  words.series.forEach((series, index) => {
    // Not its key, which its data is found by
    const label = texts[`series-${index}`];
    if (label !== undefined) series.label = label;
    if (!series.topic) return;
    const quantity = texts[`quantity-${index}`];
    if (quantity !== undefined) {
      series.topic.baseQuantity = quantity;
      delete series.topic.aggregate;
    }
    series.topic.locale = texts[`locale-${index}`] ?? series.topic.locale;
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
  return texts[`units-${word}`] ?? Object.values(texts).find((text) => text === word);
}
