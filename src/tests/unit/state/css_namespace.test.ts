// ONE PUBLIC WAY IN (Doug, 2026-12-17): the page's CSS reaches a chart only
// through the settings, each with a custom property derived from its path
// (--para- and the path in kebab case, css_settings.ts), so a new setting
// has its property with nothing to add. No hand-made --para-* hooks, no
// --paracharts-* page hooks, and no --fizz-* names: the chart's own
// variables are unprefixed and set on its figure, where the page can't
// reach them (parachart.ts). The one exception: series colors and symbols
// (--para-palette, --para-series-N-color, --para-series-N-symbol), which
// aren't settings yet (todo.md).
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cssPropertyName } from '../../../../lib/state/css_settings';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { defaultConfig } from '../../../../lib/config/config_defaults';
import type { ConfigGroup } from '../../../../lib/config/config_types';

// Every .ts file under lib/
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : path.endsWith('.ts') ? [path] : [];
  });
}
const files = sources('lib').map(path => ({ path, text: readFileSync(path, 'utf8') }));

const settingProperties = new Set(
  Object.keys(SettingsManager.getAllSettings(defaultConfig as unknown as ConfigGroup)).map(cssPropertyName));
// Series colors and symbols, the documented exception
// (in code, often built from '--para-series-' and a number)
const isSeriesProperty = (name: string) => name === '--para-palette' || /^--para-series(-|$)/.test(name);

describe('the CSS custom property namespace', () => {
  it('uses --para-* only for settings\' own properties (and series colors and symbols)', () => {
    const strays: string[] = [];
    for (const { path, text } of files) {
      for (const [name] of text.matchAll(/--para-[a-z0-9-]*[a-z0-9]/g)) {
        if (!settingProperties.has(name) && !isSeriesProperty(name)) strays.push(`${path}: ${name}`);
      }
    }
    expect(strays).toEqual([]);
  });

  it('has no --paracharts-* page hooks or --fizz-* properties left', () => {
    const strays: string[] = [];
    for (const { path, text } of files) {
      // Change-log comments in the vendored components may name the old ones
      const code = text.split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
      for (const [name] of code.matchAll(/--(?:paracharts|fizz)-[a-z0-9-]+/g)) strays.push(`${path}: ${name}`);
    }
    expect(strays).toEqual([]);
  });
});
