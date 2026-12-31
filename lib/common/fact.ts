// ONE THING THAT'S SAID ABOUT A CHART. Several together are a list in the
// exploration bar (ParaState.announce()), which is easier to read, for sighted
// readers and screen reader users alike, and with dyslexia.

/**
 * A fact in words, or also a shorter form to show with others: "$224.8M" for
 * "$224.8 million". One that leads is what the others are about, so it goes
 * before their list, not in it.
 */
export type Fact = string | { text: string; short: string; isLead?: boolean };

/** A fact that has an amount in it, written in full, and then with its amounts shortened */
export const factWith = (write: (isShort: boolean) => string): Fact => {
  const [text, short] = [write(false), write(true)];
  return text === short ? text : { text, short };
};

/** The same, for what the facts after it are about */
export const leadWith = (write: (isShort: boolean) => string): Fact => ({ text: write(false), short: write(true), isLead: true });

/** What's said, which is always in full */
export const factText = (fact: Fact): string => typeof fact === 'string' ? fact : fact.text;

const escapeHTML = (text: string) =>
  text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

const asSentence = (text: string) => /[.,?:;!。！？]$/.test(text) ? text : `${text}.`;

/**
 * Facts to show: a list, or, if there's only one, just that; after the one
 * that leads, if any. Or sentences, one after another, with their amounts in
 * full. Escaped, since they have the data's own words in them.
 */
export function factsHTML(facts: readonly Fact[], format: 'list' | 'sentences' = 'list'): string {
  const said = facts.filter(fact => factText(fact).trim());
  if (said.length < 2) return escapeHTML(said.map(factText).join(''));
  if (format === 'sentences') return `<p>${escapeHTML(said.map(fact => asSentence(factText(fact).trim())).join(' '))}</p>`;
  const isLead = (fact: Fact) => typeof fact !== 'string' && !!fact.isLead;
  const write = (fact: Fact, tag: string) =>
    `<${tag}>${escapeHTML(asSentence(typeof fact === 'string' ? fact : fact.short))}</${tag}>`;
  const others = said.filter(fact => !isLead(fact));
  const leads = said.filter(isLead).map(fact => write(fact, 'p')).join('');
  return leads + (others.length > 1 ? `<ul>${others.map(fact => write(fact, 'li')).join('')}</ul>` : others.map(fact => write(fact, 'p')).join(''));
}
