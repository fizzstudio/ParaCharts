// PUTTING THE PUBLISHED SITE TOGETHER (scripts/assembleSite.ts): it must stop,
// rather than publish a site with a part missing or overwritten
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assembleSite } from '../../../../scripts/assembleSite';

describe('assembling the site', () => {
  let folder: string;
  const at = (name: string) => path.join(folder, name);
  const write = (name: string, text = name) => {
    fs.mkdirSync(path.dirname(at(name)), { recursive: true });
    fs.writeFileSync(at(name), text);
  };
  const parts = () => [
    { from: at('docs'), to: '' },
    { from: at('pages'), to: '' },
    { from: at('stories'), to: 'storybook' },
  ];
  const pages = ['index.html', 'demo/index.html', 'storybook/index.html'];

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'assemble-site-'));
    write('docs/index.html');
    write('pages/demo/index.html');
    write('stories/index.html');
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('puts each part in its place, and clears out the last site', () => {
    write('site/old.html');
    expect(assembleSite(parts(), at('site'), pages)).toBe(3);
    expect(fs.readFileSync(at('site/index.html'), 'utf8')).toBe('docs/index.html');
    expect(fs.readFileSync(at('site/storybook/index.html'), 'utf8')).toBe('stories/index.html');
    expect(fs.existsSync(at('site/old.html'))).toBe(false);
  });

  it('stops if a part isn\'t built, and leaves the last site alone', () => {
    write('site/old.html');
    fs.rmSync(at('stories'), { recursive: true });
    expect(() => assembleSite(parts(), at('site'), pages)).toThrow(/Not built yet: .*stories/);
    expect(fs.existsSync(at('site/old.html'))).toBe(true);
  });

  it('stops if two parts have the same file', () => {
    write('pages/Index.html');
    expect(() => assembleSite(parts(), at('site'), pages)).toThrow(/both have Index.html/);
  });

  it('stops if a page is missing', () => {
    fs.rmSync(at('pages/demo/index.html'));
    expect(() => assembleSite(parts(), at('site'), pages)).toThrow(/Missing from the site: demo/);
  });
});
