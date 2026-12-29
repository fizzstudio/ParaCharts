// FONT LICENSES (shipFontLicenses() in vite.config.ts): every font the
// library bundles has its license in the build
import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import config from '../../../../vite.config';

interface Asset { fileName: string; source: Uint8Array }

/** What the plugin adds to a build */
function shipped(): Asset[] {
  const plugin = (config.plugins as { name: string; generateBundle?: (this: unknown) => void }[])
    .find(({ name }) => name === 'paracharts:ship-font-licenses')!;
  const assets: Asset[] = [];
  plugin.generateBundle!.call({ emitFile: (asset: Asset) => assets.push(asset) });
  return assets;
}

describe('the build', () => {
  // A font and its license start with the same name (Inter-Latin-Variable.woff2, Inter-LICENSE.txt)
  const fonts = readdirSync(resolve(__dirname, '../../../../lib/assets')).filter(name => name.endsWith('.woff2'));
  it.each(fonts)('has the license for %s', (font) => {
    const license = shipped().find(({ fileName }) =>
      font.startsWith(fileName.replace(/^licenses\//, '').replace('-LICENSE.txt', '')));
    const text = new TextDecoder().decode(license?.source);
    expect(text).toMatch(/^Copyright /);
    expect(text).toContain('SIL OPEN FONT LICENSE');
  });

  it('has fonts to check', () => {
    expect(fonts.length).toBeGreaterThanOrEqual(3);
  });
});
