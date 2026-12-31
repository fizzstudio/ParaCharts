// ONE THING THAT'S SAID ABOUT A CHART. Several together are a list in the
// exploration bar (ParaState.announce()), which is easier to read, for sighted
// readers and screen reader users alike, and with dyslexia.

/** A fact in words, or also a shorter form to show in a list: "$224.8M" for "$224.8 million" */
export type Fact = string | { text: string; short: string };

/** A fact that has an amount in it, written in full, and then with its amounts shortened */
export const factWith = (write: (isShort: boolean) => string): Fact => {
  const [text, short] = [write(false), write(true)];
  return text === short ? text : { text, short };
};

/** What's said, which is always in full */
export const factText = (fact: Fact): string => typeof fact === 'string' ? fact : fact.text;

const escapeHTML = (text: string) =>
  text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);

const asSentence = (text: string) => /[.,?:;!。！？]$/.test(text) ? text : `${text}.`;

/** Facts to show: a list, or, if there's only one, just that. Escaped, since they have the data's own words in them. */
export function factsHTML(facts: readonly Fact[]): string {
  const said = facts.filter(fact => factText(fact).trim());
  if (said.length < 2) return escapeHTML(said.map(factText).join(''));
  return `<ul>${said.map(fact => `<li>${escapeHTML(asSentence(typeof fact === 'string' ? fact : fact.short))}</li>`).join('')}</ul>`;
}
