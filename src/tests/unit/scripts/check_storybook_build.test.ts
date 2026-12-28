// THE PUBLISHED STORYBOOK'S CHECK (scripts/checkStorybookBuild.ts): it has to
// notice a missing chart file, since nothing else does until someone opens the
// chart on the site
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assetsNamedIn, checkBuild, manifestsNamedIn, rootPathsIn,
} from '../../../../scripts/checkStorybookBuild';

describe('reading the built files', () => {
  it('finds manifests in story args and in the chart catalog, once each', () => {
    const script = `const a={args:{filename:"manifests/pie.json"}},b={filename:'manifests/pie.json'},`
      + `c=JSON.parse('[{"path":"manifests/autogen/line-1.json"}]');`;
    expect(manifestsNamedIn(script)).toEqual(['manifests/pie.json', 'manifests/autogen/line-1.json']);
  });

  it('finds files loaded relative to the script, but not data: URLs', () => {
    const script = 'new URL("venn-abc.json",import.meta.url).href;'
      + 'new URL("data:application/json;base64,e30=",import.meta.url).href';
    expect(assetsNamedIn(script)).toEqual(['venn-abc.json']);
  });

  it('leaves out the story source that Storybook keeps as text', () => {
    const script = "source:{originalSource:`{\\n  a: \\`b\\`, filename: new URL('./venn.json', import.meta.url).href\\n}`};"
      + 'new URL("real.json",import.meta.url)';
    expect(assetsNamedIn(script)).toEqual(['real.json']);
  });

  it('finds addresses that start at the top of the site, but not other sites', () => {
    const html = '<link href="/favicon.svg"><script src="./a.js"></script>'
      + '<a href="//example.com/x"></a><a href="https://example.com/"></a>';
    expect(rootPathsIn(html)).toEqual(['/favicon.svg']);
  });
});

describe('checking a build', () => {
  const DATA = 'node_modules/@fizz/chart-data/data/manifests/';
  let folder: string;

  const write = (name: string, text: string) => {
    const file = path.join(folder, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'storybook-check-'));
    write('index.html', '<script src="./sb-manager/runtime.js"></script>');
    write('iframe.html', '<script src="./assets/iframe.js"></script>');
    write('assets/iframe.js', 'x={filename:"manifests/pie.json"};new URL("venn.json",import.meta.url)');
    write('assets/venn.json', '{}');
    write(`${DATA}pie.json`, '{}');
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('passes when everything is there', () => {
    expect(checkBuild(folder)).toEqual({ problems: [], manifestCount: 1 });
  });

  it('reports a missing manifest', () => {
    fs.rmSync(path.join(folder, DATA, 'pie.json'));
    expect(checkBuild(folder).problems).toEqual([`${DATA}pie.json is missing`]);
  });

  it('reports a manifest whose name differs only in case, which GitHub Pages can\'t find', () => {
    fs.rmSync(path.join(folder, DATA, 'pie.json'));
    write(`${DATA}Pie.json`, '{}');
    expect(checkBuild(folder).problems).toEqual([`${DATA}pie.json is missing`]);
  });

  it('reports a missing file of a story\'s own', () => {
    fs.rmSync(path.join(folder, 'assets/venn.json'));
    expect(checkBuild(folder).problems).toEqual(['assets/iframe.js loads assets/venn.json, which is missing']);
  });

  it('reports a page that only works at the top of a site', () => {
    write('index.html', '<img src="/fizz-logo.svg">');
    expect(checkBuild(folder).problems).toHaveLength(1);
  });

  it('fails if it finds no manifests at all, rather than passing without checking', () => {
    write('assets/iframe.js', '');
    expect(checkBuild(folder).problems).toEqual(['No chart manifests are named in assets/*.js']);
  });
});
