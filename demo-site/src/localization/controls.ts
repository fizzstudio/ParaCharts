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
  const pathsIn = (value: unknown, at: string): string[] => typeof value === 'string'
    ? [at]
    : Object.entries(value as object).flatMap(([name, inner]) => pathsIn(inner, `${at}.${name}`));
  return pathsIn(englishStrings.localize(path), path);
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

/** The translation of another place with the same English, if there is one */
export function sharedText(path: string, drafts: Drafts): string | undefined {
  for (const other of placesWithSameText(path)) {
    const text = other === path ? undefined : ownText(other, drafts);
    if (text !== undefined) return text;
  }
  return undefined;
}

/** The translation to show in the chart, or undefined for the English */
export function controlTextInUse(path: string, drafts: Drafts): string | undefined {
  return ownText(path, drafts) ?? sharedText(path, drafts);
}

/** The changes, with each shared translation in every place that uses it */
export function withSharedTexts(drafts: Drafts): Drafts {
  const all: Drafts = Object.fromEntries(Object.entries(drafts).filter(([, text]) => text !== ''));
  for (const path of Object.keys(all)) {
    if (englishAt(path) === undefined) continue;
    for (const place of placesWithSameText(path)) {
      const text = all[place] === undefined ? sharedText(place, drafts) : undefined;
      if (text !== undefined) all[place] = text;
    }
  }
  return all;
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
