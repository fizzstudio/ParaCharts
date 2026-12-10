// SETTING CONTROLS INSERTED: every setting whose JSON gives it a control and
// a place in the Control Panel (`control` and `parentView`) is actually
// shown there.
//
// Why: the JSON only says where a setting's control goes and what kind it
// is. Nothing makes the control until some dialog or tab calls
// `settingControls.insert('<key>')`, and nothing complains when none does,
// so a new setting can be added to the JSON and simply never appear. (This
// happened with crosshair.labelSide.)
//
// How: a plain text check of the source, not a running Control Panel. It
// reads every file under lib/ that calls settingControls.insert(), collects
// the setting keys it names, and checks each setting in the config against
// them. The keys are taken from every quoted string in those files, not
// only from inside insert(...), because some dialogs keep their keys in a
// list and insert them in a loop (language_dialog.ts). A template string
// such as `type.${this._type}.explode` matches any one key segment in place
// of each ${...}.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { configMetadata } from '../../../../lib/config/config_metadata';

const LIB_DIR = resolve(__dirname, '../../../../lib');

// Settings that are meant to have no control of their own, though their
// JSON gives them one. Each needs a reason; keep this list short.
const NOT_SHOWN = new Map<string, string>([
  // Found by this test on 2026-12-10: a "Ring thickness" slider for pie and
  // donut charts (type.pastry, which pie and donut take theirs from) that
  // no dialog or tab has ever inserted. Listed here until someone decides
  // whether it should be shown; then insert it (pastry_chart.ts, beside
  // the other pastry controls) and take these off the list.
  ['type.pastry.annularThickness', 'never shown; undecided'],
  ['type.pie.annularThickness', 'never shown; undecided'],
  ['type.donut.annularThickness', 'never shown; undecided'],
]);

/** Every .ts file under `dir`, recursively. */
function tsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return tsFiles(path);
    }
    return name.endsWith('.ts') ? [path] : [];
  });
}

/**
 * Matchers for the keys the inserting files name: a plain string matches
 * itself; a template string matches with each ${...} standing for one key
 * segment.
 */
function insertedKeyMatchers(): ((key: string) => boolean)[] {
  const matchers: ((key: string) => boolean)[] = [];
  for (const file of tsFiles(LIB_DIR)) {
    const source = readFileSync(file, 'utf-8');
    if (!source.includes('settingControls.insert(')) {
      continue;
    }
    // Single- and double-quoted strings
    for (const [, , text] of source.matchAll(/(['"])([\w.]+)\1/g)) {
      matchers.push(key => key === text);
    }
    // Template strings made of key characters and ${...} parts
    for (const [, text] of source.matchAll(/`((?:[\w.]|\$\{[^}]+\})+)`/g)) {
      if (!text.includes('${')) {
        matchers.push(key => key === text);
        continue;
      }
      // Escape the dots, and let each ${...} match one segment
      const pattern = text
        .split(/\$\{[^}]+\}/)
        .map(part => part.replace(/\./g, '\\.'))
        .join('[^.]+');
      const regex = new RegExp(`^${pattern}$`);
      matchers.push(key => regex.test(key));
    }
  }
  return matchers;
}

/** Every setting key whose JSON gives it both a control and a parentView. */
function settingsWithControls(): string[] {
  const keys: string[] = [];
  for (const [group, metadata] of Object.entries(configMetadata)) {
    for (const [name, setting] of Object.entries(metadata.settings ?? {})) {
      // `as`: the generated metadata type doesn't promise these fields on
      // every setting, so read them loosely
      const { control, parentView } = setting as { control?: string; parentView?: string };
      if (control && parentView) {
        keys.push(`${group}.${name}`);
      }
    }
  }
  return keys;
}

describe('setting controls', () => {
  const matchers = insertedKeyMatchers();
  const isInserted = (key: string) => matchers.some(matches => matches(key));

  it('finds settings with controls, and files that insert them', () => {
    // Guards the test itself: if either search found nothing, the check
    // below would pass without checking anything
    expect(settingsWithControls().length).toBeGreaterThan(50);
    expect(matchers.length).toBeGreaterThan(50);
  });

  it('shows every setting whose JSON gives it a control and a parentView', () => {
    const missing = settingsWithControls()
      .filter(key => !NOT_SHOWN.has(key) && !isInserted(key));
    // The list itself in the failure message says which ones to add
    expect(missing).toEqual([]);
  });

  it('lists only settings that would otherwise fail in NOT_SHOWN', () => {
    // A setting listed there but inserted after all should come off the list
    const stale = [...NOT_SHOWN.keys()].filter(isInserted);
    expect(stale).toEqual([]);
  });
});
