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
// the setting keys it inserts, and checks each setting in the config against
// them. A key is the first argument of an insert() call. A template string
// such as `type.${this._type}.explode` matches any one key segment in place
// of each ${...}. Where a file inserts a variable instead (language_dialog.ts
// keeps its keys in a list and inserts them in a loop), every plainly quoted
// string in that file counts. (Every quoted string in every file was too loose: a
// dialog that builds a control by hand but names the key elsewhere, such as
// in a reset, looked as if it inserted it.)
//
// It also checks labels. A setting's `label` is a localization key, looked
// up in lib/assets/locales/en.json; plain text (as the ring thickness
// slider had, "Ring thickness") looks up nothing, so the control shows with
// no label at all. Every shown control must have one, and every label, on
// any setting, must be such a key.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { configMetadata } from '../../../../lib/config/config_metadata';

const LIB_DIR = resolve(__dirname, '../../../../lib');
// The English strings, which every label must be found in (other languages
// fall back to English: l10n.ts)
const EN = JSON.parse(readFileSync(resolve(LIB_DIR, 'assets/locales/en.json'), 'utf-8')).en;

/** The English string at a dotted key such as 'cpanel.tabs.chart.pastry_explode'. */
function english(key: string): unknown {
  // Step into the nested groups one key segment at a time; `?.` stops at
  // a missing group instead of throwing
  return key.split('.').reduce<any>((group, part) => group?.[part], EN);
}

// Settings that are meant to have no control of their own, though their
// JSON gives them one. Each needs a reason; keep this list short.
const NOT_SHOWN = new Map<string, string>([
  // Color Preferences builds the contrast choices by hand (radio buttons,
  // with a level slider that only the 'custom' choice enables), so the
  // generated control isn't used
  ['color.contrastMode', 'built by hand in color_prefs_dialog.ts'],
  // The dark mode palette's dropdown adds "same as light" ('') to the
  // chart's palette list, so Color Preferences builds it by hand
  ['color.darkPalette', 'built by hand in color_prefs_dialog.ts'],
  // One width setting holds both the choice (hidden, on hover, always) and
  // the width, shown as radio buttons and a slider (gridline_choice.ts)
  ['grid.horizStrokeWidth', 'built by hand in axes_dialog.ts'],
  ['grid.vertStrokeWidth', 'built by hand in axes_dialog.ts'],
  // Its default, '' (the axis lines' gray), isn't a color the generated
  // picker can show, so a plain color input shows the color in effect
  ['grid.color', 'built by hand in axes_dialog.ts'],
  // Each style's radio button has its own setting under it, which a radio
  // group control can't do
  ['highlight.visitedStyle', 'built by hand in highlight_dialog.ts'],
  // One setting of one to four numbers, shown as two sliders, top and
  // bottom, and left and right (padding_sides.ts)
  ['chart.padding', 'built by hand in spacing_dialog.ts'],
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
 * A matcher for one key as written in the source: a plain string matches
 * itself; a template string matches with each ${...} standing for one key
 * segment.
 */
function keyMatcher(text: string): (key: string) => boolean {
  if (!text.includes('${')) {
    return key => key === text;
  }
  // Escape the dots, and let each ${...} match one segment
  const pattern = text
    .split(/\$\{[^}]+\}/)
    .map(part => part.replace(/\./g, '\\.'))
    .join('[^.]+');
  const regex = new RegExp(`^${pattern}$`);
  return key => regex.test(key);
}

// A quoted key: single, double, or template quotes around key characters
// (and ${...} parts, in a template)
const QUOTED_KEY = String.raw`(['"\`])((?:[\w.]|\$\{[^}]+\})+)\1`;

/** Matchers for every key the source inserts (see the header for the rules). */
function insertedKeyMatchers(): ((key: string) => boolean)[] {
  const matchers: ((key: string) => boolean)[] = [];
  for (const file of tsFiles(LIB_DIR)) {
    const source = readFileSync(file, 'utf-8');
    const calls = [...source.matchAll(/settingControls\.insert\(\s*([^,)]+)/g)].map(match => match[1].trim());
    if (calls.length === 0) {
      continue;
    }
    // A quoted first argument: that key
    for (const argument of calls) {
      const quoted = argument.match(new RegExp(`^${QUOTED_KEY}$`));
      if (quoted) {
        matchers.push(keyMatcher(quoted[2]));
      }
    }
    // A variable as the first argument: every plainly quoted key in the
    // file. Not template strings: there, one such as `${KEY}.${key}`
    // (language_dialog.ts, for localization keys) would match every
    // two-part setting key.
    if (calls.some(argument => !new RegExp(`^${QUOTED_KEY}$`).test(argument))) {
      for (const [, , text] of source.matchAll(new RegExp(QUOTED_KEY, 'g'))) {
        if (!text.includes('${')) {
          matchers.push(keyMatcher(text));
        }
      }
    }
  }
  return matchers;
}

/** Every setting whose JSON gives it both a control and a parentView, with its label. */
function settingsWithControls(): { key: string; label?: string }[] {
  const settings: { key: string; label?: string }[] = [];
  for (const [group, metadata] of Object.entries(configMetadata)) {
    for (const [name, setting] of Object.entries(metadata.settings ?? {})) {
      // `as`: the generated metadata type doesn't promise these fields on
      // every setting, so read them loosely
      const { control, parentView, label } =
        setting as { control?: string; parentView?: string; label?: string };
      if (control && parentView) {
        settings.push({ key: `${group}.${name}`, label });
      }
    }
  }
  return settings;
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
      .map(setting => setting.key)
      .filter(key => !NOT_SHOWN.has(key) && !isInserted(key));
    // The list itself in the failure message says which ones to add
    expect(missing).toEqual([]);
  });

  it('labels every shown control with a localization key that has English text', () => {
    const unlabeled = settingsWithControls()
      .filter(({ key }) => isInserted(key))
      .filter(({ label }) => !label || typeof english(label) !== 'string')
      // The label as well as the key, so the failure says what's wrong
      .map(({ key, label }) => `${key}: ${label ?? '(no label)'}`);
    expect(unlabeled).toEqual([]);
  });

  it('gives every setting that has a label a localization key with English text, shown or not', () => {
    // Shown or not: a label is also shown when preferences are imported
    // (preference_manager.ts), and a plain-text label would come up blank
    // the day its setting gets a control. All 21 plain-text labels were
    // turned into keys when this check was added.
    const plain: string[] = [];
    for (const [group, metadata] of Object.entries(configMetadata)) {
      for (const [name, setting] of Object.entries(metadata.settings ?? {})) {
        const { label } = setting as { label?: string };
        if (label !== undefined && typeof english(label) !== 'string') {
          plain.push(`${group}.${name}: ${label}`);
        }
      }
    }
    expect(plain).toEqual([]);
  });

  it('lists only settings that would otherwise fail in NOT_SHOWN', () => {
    // A setting listed there but inserted after all should come off the list
    const stale = [...NOT_SHOWN.keys()].filter(isInserted);
    expect(stale).toEqual([]);
  });
});
