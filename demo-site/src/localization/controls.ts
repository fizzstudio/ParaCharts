// THE CONTROL PANEL'S TEXT AND THE SYSTEM MESSAGES: checking their
// translations, using one for every place with the same English, and showing
// them in the chart. They're in ParaCharts' language files
// (lib/assets/locales), by path. panel_outline.ts has where each one is.
import { en, Localization } from '../../../lib/l10n/l10n';
import { type Drafts } from './drafts';

const englishStrings = new Localization();

/** The English for a path; undefined if there's none */
export function englishAt(path: string): string | undefined {
  const text: unknown = englishStrings.localize(path);
  return typeof text === 'string' ? text : undefined;
}

/** The paths of every string in a part of the language file, in its order */
export function stringsUnder(path: string): string[] {
  const found: unknown = englishStrings.localize(path);
  return typeof found === 'string' ? [path] : Object.keys(pathsIn(found as object)).map((inner) => `${path}.${inner}`);
}

/** Every string in part of a language file, by its path in that part */
export function pathsIn(group: object): Record<string, string> {
  return Object.fromEntries(Object.entries(group).flatMap(([name, value]: [string, unknown]) =>
    typeof value === 'string' ? [[name, value]]
      : Object.entries(pathsIn(value as object)).map(([inner, text]) => [`${name}.${inner}`, text])));
}

// Every path, by its English. Capitals don't count: the panel capitalizes
// most text itself, so "popups" and "Popups" look the same there.
const pathsByEnglish = new Map<string, string[]>();
for (const path of Object.keys(en.en).flatMap(stringsUnder)) {
  const english = englishAt(path)!.toLowerCase();
  pathsByEnglish.set(english, [...pathsByEnglish.get(english) ?? [], path]);
}

/** Every path with the same English as this one, which is one of them */
export const placesWithSameText = (path: string): readonly string[] =>
  pathsByEnglish.get(englishAt(path)?.toLowerCase() ?? '') ?? [path];

/**
 * What's wrong with a translation, in words for its translator; empty if
 * nothing is. An empty one is fine: the English is used.
 *
 * THIS IS A SECURITY CHECK TOO, like checkPhrase(): charts put their messages
 * on the page as HTML.
 */
export function checkControlText(english: string, translation: string): string[] {
  if (translation.trim() === '') return [];
  const names = (text: string): string[] => text.match(/\{[^{}]*\}/g) ?? [];
  const expected = names(english);
  const found = names(translation);
  const problems: string[] = [];
  for (const name of new Set([...expected, ...found])) {
    if (!found.includes(name)) problems.push(`${name} is missing.`);
    if (!expected.includes(name)) problems.push(`${name} isn't in the English.`);
  }
  if (/[<>]/.test(translation)) problems.push('It can\'t have < or >.');
  return problems;
}

/** The translation given for this place itself, if it can be used */
function ownText(path: string, drafts: Drafts): string | undefined {
  const text = drafts[path];
  if (!text?.trim()) return undefined;
  const english = englishAt(path);
  return english !== undefined && checkControlText(english, text).length === 0 ? text : undefined;
}

/** Those that are for controls and messages, and can be used */
export const usableControls = (drafts: Drafts): Drafts =>
  Object.fromEntries(Object.entries(drafts).filter(([path]) => ownText(path, drafts) !== undefined));

/** The translation of another place with the same English, if there is one */
export function sharedText(path: string, drafts: Drafts): string | undefined {
  for (const other of placesWithSameText(path)) {
    const text = other === path ? undefined : ownText(other, drafts);
    if (text !== undefined) return text;
  }
  return undefined;
}

/** A translation, and where it's from: this place, earlier work on this place, or another place */
export interface FoundText {
  text: string;
  from: 'here' | 'earlier' | 'shared';
}

/** The translation for a place. The translator's own come before `earlier` ones (earlier.ts). */
export function translationFor(path: string, drafts: Drafts, earlier: Drafts = {}): FoundText | undefined {
  const found = (text: string | undefined, from: FoundText['from']) => text === undefined ? undefined : { text, from };
  return found(ownText(path, drafts), 'here') ?? found(ownText(path, earlier), 'earlier')
    ?? found(sharedText(path, drafts) ?? sharedText(path, earlier), 'shared');
}

/** The translation to show in the chart, or undefined for the English */
export function controlTextInUse(path: string, drafts: Drafts, earlier: Drafts = {}): string | undefined {
  return translationFor(path, drafts, earlier)?.text;
}

/**
 * The changes, with each shared translation in every place that uses it. A
 * place with an earlier one of its own doesn't.
 */
export function withSharedTexts(drafts: Drafts, earlier: Drafts = {}): Drafts {
  const all: Drafts = Object.fromEntries(Object.entries(drafts).filter(([, text]) => text !== ''));
  for (const path of Object.keys(all)) {
    if (englishAt(path) === undefined) continue;
    for (const place of placesWithSameText(path)) {
      const text = all[place] === undefined && ownText(place, earlier) === undefined
        ? sharedText(place, drafts) : undefined;
      if (text !== undefined) all[place] = text;
    }
  }
  return all;
}

/**
 * The other way: without the ones at `paths` that their places would share
 * anyway. A downloaded file has a shared translation in every place, and if
 * each were saved, changing one would no longer change the others.
 */
export function withoutRepeats(drafts: Drafts, paths: readonly string[], earlier: Drafts = {}): Drafts {
  let kept = drafts;
  for (const path of paths) {
    // One that can't be used yet is kept, since it's the translator's work
    if (ownText(path, kept) === undefined) continue;
    const { [path]: _, ...rest } = kept;
    const isSame = placesWithSameText(path).every((place) =>
      controlTextInUse(place, rest, earlier) === controlTextInUse(place, kept, earlier));
    if (isSame) kept = rest;
  }
  return kept;
}

/** Have the Control Panel, and everything in it, show its text again */
export function refreshControls(panel: Element): void {
  const update = (element: Element) => {
    (element as Element & { requestUpdate?: () => void }).requestUpdate?.();
    for (const child of element.shadowRoot?.children ?? []) update(child);
    for (const child of element.children) update(child);
  };
  update(panel);
}
