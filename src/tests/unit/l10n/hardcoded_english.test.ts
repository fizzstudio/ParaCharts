// NO ENGLISH IN THE CODE: what people see or hear comes from the language
// files (lib/assets/locales/), so that it can be translated. This reads the
// templates in lib/ and lists any text, or name for screen readers, that's
// written in them. If it fails, put the text in en.json, and list it in the
// localization page (demo-site/src/localization/panel_outline.ts).
//
// It can't see English in ordinary strings, which look the same as keys.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { Colors } from '../../../../lib/common/colors';
import { choicePath, en } from '../../../../lib/l10n/l10n';

const LIB = join(__dirname, '../../../../lib');

/** Text that's meant to be there */
const ALLOWED = [
  // Only in development builds
  'control_panel/dialogs/voices_dialog.ts: Test text (dev):',
  'control_panel/dialogs/voices_dialog.ts: Chart description',
  'control_panel/dialogs/voices_dialog.ts: Sample text',
  'control_panel/dialogs/voices_dialog.ts: Voice testing (dev)',
  'control_panel/dialogs/voices_dialog.ts: Join gap:',
  // Not shown: nothing uses this tab
  'control_panel/control_panel.ts: Debug',
  // The name of a file format
  'control_panel/tab_panels/data.ts: JIM',
  // A setting's path and value, to show how to write one
  'control_panel/dialogs/advanced_controls_dialog.ts: axis.vert.line.isDrawAxisLine: false',
];

const NAMES = /(?:^|\s)(?:aria-label|aria-description|aria-roledescription|title|heading|placeholder|label|tablabel|alt)\s*=\s*"([^"]*)"/g;
const UNITS = /^(px|ms|em|rem)$/;

/** The words in one html`` template: its text, and the names in its attributes */
function wordsIn(template: ts.TemplateLiteral): string[] {
  const parts = ts.isNoSubstitutionTemplateLiteral(template) ? [template.text]
    : [template.head.text, ...template.templateSpans.map((span) => span.literal.text)];
  const markup = parts.join('\u0001')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  const names = [...markup.matchAll(NAMES)].map((match) => match[1]);
  const text = markup.replace(/<[^>]*>/g, '\u0001').split('\u0001');
  return [...names.flatMap((name) => name.split('\u0001')), ...text]
    .map((words) => words.replace(/&\w+;/g, '').trim().replace(/\s+/g, ' '))
    .filter((words) => /[A-Za-z]{2}/.test(words) && !UNITS.test(words));
}

function englishIn(path: string): string[] {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isTaggedTemplateExpression(node) && node.tag.getText(source) === 'html') {
      found.push(...wordsIn(node.template).map((words) => `${relative(LIB, path)}: ${words}`));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const files = (readdirSync(LIB, { recursive: true }) as string[])
  .filter((path) => path.endsWith('.ts') && !path.endsWith('.d.ts'))
  .map((path) => join(LIB, path));

describe('text for people', () => {
  it('isn\'t written in the templates', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(files.flatMap(englishIn).filter((found) => !ALLOWED.includes(found))).toEqual([]);
  });

  it('isn\'t a dialog\'s title', () => {
    const titled = files.filter((path) => /\.show\(\s*['"`][A-Z]/.test(readFileSync(path, 'utf8')));
    expect(titled.map((path) => relative(LIB, path))).toEqual([]);
  });

  // The dialogs in lib/ui don't know the language, and say "Close" and
  // "Confirm" if they aren't told
  it('is given to every dialog, by its component', () => {
    const missing = files.filter((path) => !path.includes('/ui/')).flatMap((path) => {
      const tags = readFileSync(path, 'utf8').match(/<fizz-(dialog|conf-dialog|msg-dialog)\n[\s\S]*?\n\s*>/g) ?? [];
      return tags.filter((tag) => !tag.includes('.closeLabel=') || !tag.includes('heading='))
        .map(() => relative(LIB, path));
    });
    expect(missing).toEqual([]);
  });
});

describe('the names of palettes and colors', () => {
  const { palettes } = new Colors({ config: { color: { colorPalette: 'diva' } } } as any);
  const table = (path: string) => path.split('.').reduce((group: any, part) => group?.[part], en.en);

  // Color blindness palettes' colors have no names. 'visit' marks the visited
  // points' color, and isn't shown.
  it('are in the English file, by the same English', () => {
    const names = palettes.flatMap(({ colors }) => colors.map(({ name }) => name));
    const missing = [...new Set(names)].filter((name) => name && name !== 'visit'
      && table(choicePath(name, 'cpanel.tabs.colors.color_names')) !== name);
    expect(missing).toEqual([]);
  });

  it('are listed in full, but for the ones that are only names', () => {
    const untranslated = palettes.filter(({ title }) => table(choicePath(title)) === undefined);
    expect(untranslated.map(({ title }) => title)).toEqual(['Diva', 'Om', 'Aum']);
  });
});
