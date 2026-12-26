// THE CONTROL PANEL'S TEXT AND THE SYSTEM MESSAGES: which ones the tool has,
// checking their translations, and showing them in the chart. They're in
// ParaCharts' language files (lib/assets/locales), by path.
//
// Only one tab for now. In the finished tool, the list should come from what
// each tab and dialog shows, since every string goes through localize().
import { Localization } from '../../../lib/l10n/l10n';
import { type Drafts } from './drafts';

export interface ControlText {
  path: string;
  /** When it's said, if the text doesn't make that clear */
  when?: string;
}

export interface ControlGroup {
  title: string;
  texts: ControlText[];
}

const at = (group: string, names: string[]): ControlText[] =>
  names.map((name) => ({ path: `${group}.${name}` }));

export const CONTROL_GROUPS: readonly ControlGroup[] = [
  {
    title: 'Tabs',
    texts: at('cpanel.tabs', [
      'description.title', 'annotations.title', 'data.title', 'colors.title', 'audio.title',
      'chart.title', 'controls.title',
    ]),
  },
  {
    title: 'Controls tab',
    texts: [
      ...at('cpanel.tabs.controls', [
        'fullscreen', 'animation', 'control_panel', 'preferences', 'keyboard_controls', 'help',
      ]),
      { path: 'cpanel.gear.animation', when: 'The name of the gear button beside "animation"' },
    ],
  },
  {
    title: 'System messages',
    texts: [
      { path: 'messages.no_further', when: 'When a reader keeps pressing an arrow key at the end of the line' },
      { path: 'messages.no_selection', when: 'When a reader clears the data points they selected' },
      ...at('messages', [
        'self_voicing_on', 'self_voicing_off', 'tour_guide_on', 'tour_guide_off',
        'sonification_on', 'sonification_off', 'trend_navigation_on', 'trend_navigation_off',
        'announcements_on', 'announcements_off', 'low_vision_on', 'low_vision_off',
        'dyslexia_on', 'dyslexia_off', 'theme_auto', 'theme_light', 'theme_dark',
      ]),
    ],
  },
];

const englishStrings = new Localization();

/** The English for a path; undefined if there's none */
export function englishAt(path: string): string | undefined {
  const text: unknown = englishStrings.localize(path);
  return typeof text === 'string' ? text : undefined;
}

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

/** The translation to show in the chart, or undefined for the English */
export function controlTextInUse(path: string, drafts: Drafts): string | undefined {
  const text = drafts[path];
  if (!text?.trim()) return undefined;
  const english = englishAt(path);
  return english !== undefined && checkControlText(english, text).length === 0 ? text : undefined;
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
