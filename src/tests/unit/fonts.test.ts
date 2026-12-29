// FONT UNIFICATION (Plan A): the chart and caption font dropdowns are defined
// in JSON config, which can't import lib/common/fonts.ts. These tests keep
// both lists identical to FONT_FAMILIES, so every offered family has a stack
// and chart and caption text offer the same choices.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FONT_FAMILIES, fontStack, primaryFamily } from '../../../lib/common/fonts';

const CONFIG_DIR = resolve(__dirname, '../../../lib/config');

function fontFamilySetting(file: string) {
  const json = JSON.parse(readFileSync(resolve(CONFIG_DIR, file), 'utf-8'));
  return json.settings.fontFamily;
}

describe('font family options', () => {
  // Dyslexia mode's and Minimal mode's font settings offer the same list
  for (const file of ['chart/index.json', 'controlPanel/caption.json', 'ui/dyslexia.json', 'ui/minimal.json']) {
    it(`${file} offers exactly FONT_FAMILIES, in order`, () => {
      expect(fontFamilySetting(file).controlOptions.options).toEqual(FONT_FAMILIES);
    });
    it(`${file} default is one of FONT_FAMILIES`, () => {
      expect(FONT_FAMILIES).toContain(fontFamilySetting(file).default);
    });
  }
});

describe('fontStack', () => {
  it('ends every known stack with a generic family', () => {
    for (const family of FONT_FAMILIES) {
      expect(fontStack(family)).toMatch(/, (sans-serif|serif|monospace|cursive)$/);
    }
  });
  it('gives the default its own fallback (was "Atkinson Hyperlegible,undefined")', () => {
    expect(fontStack('Atkinson Hyperlegible')).toBe('"Atkinson Hyperlegible", sans-serif');
  });
  it('quotes an unknown family and adds a fallback', () => {
    expect(fontStack('Fira Sans')).toBe('"Fira Sans", sans-serif');
  });
});

describe('Indie Flower', () => {
  it('is bundled, as a WOFF2 file, with its license', () => {
    const assets = resolve(__dirname, '../../../lib/assets');
    const font = readFileSync(resolve(assets, 'Indie-Flower-Regular.woff2'));
    expect(font.toString('latin1', 0, 4)).toBe('wOF2');
    expect(font.readUInt32BE(8)).toBe(font.length);
    const license = readFileSync(resolve(assets, 'Indie-Flower-LICENSE.txt'), 'utf-8');
    expect(license).toContain('Kimberly Geswein');
    expect(license).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});

describe('primaryFamily', () => {
  it('returns the first family of the stack, unquoted', () => {
    expect(primaryFamily('Comic Sans')).toBe('Comic Sans MS');
    expect(primaryFamily('Atkinson Hyperlegible')).toBe('Atkinson Hyperlegible');
    expect(primaryFamily('Fira Sans')).toBe('Fira Sans');
  });
});
