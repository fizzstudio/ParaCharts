// THE DEMO SITE (demo-site/): what its pages rely on
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fillBuildInfo } from '../../../../demo-site/src/build_info';
import { clearSavedSettings } from '../../../../demo-site/src/reset_settings';

const SITE = resolve(__dirname, '../../../../demo-site');
const page = (name: string) =>
  new DOMParser().parseFromString(readFileSync(resolve(SITE, name, 'index.html'), 'utf8'), 'text/html');

describe('which build this is', () => {
  const info = { version: '1.2.3', commit: '0123456789abcdef', date: '2026-12-25T23:30:00-05:00' };

  it('fills in the version, commit, and date, in UTC', () => {
    expect(fillBuildInfo('{{version}} {{commit}} {{shortCommit}} {{date}}', info))
      .toBe('1.2.3 0123456789abcdef 01234567 2026-12-25T23:30:00-05:00');
    expect(fillBuildInfo('{{dateText}}', info)).toMatch(/^December 26, 2026.*4:30.AM UTC$/);
  });

  it('knows every name the pages use', () => {
    for (const name of ['demo', 'team']) {
      const html = readFileSync(resolve(SITE, name, 'index.html'), 'utf8');
      expect(fillBuildInfo(html, info)).not.toMatch(/\{\{/);
    }
  });
});

describe('resetting the chart settings', () => {
  beforeEach(() => localStorage.clear());

  it('removes everything ParaCharts saved, and nothing else', () => {
    localStorage.setItem('paracharts:preferences:v1', '{}');
    localStorage.setItem('someone-else', 'kept');
    localStorage.setItem('paracharts:voicePreferences:v1', '{}');
    clearSavedSettings(localStorage);
    expect(localStorage.length).toBe(1);
    expect(localStorage.getItem('someone-else')).toBe('kept');
  });
});

describe('the showcase', () => {
  it('has a data file for every chart', () => {
    const charts = [...page('demo').querySelectorAll('para-chart')];
    expect(charts).toHaveLength(6);
    for (const chart of charts) {
      const file = resolve(SITE, 'public/demo', chart.getAttribute('manifest')!);
      expect(() => JSON.parse(readFileSync(file, 'utf8')), file).not.toThrow();
    }
  });

  it('has something to go to for every link and label within a page', () => {
    for (const name of ['demo', 'team']) {
      const doc = page(name);
      const ids = [
        ...[...doc.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')!.slice(1)),
        ...[...doc.querySelectorAll('[aria-labelledby]')].map((e) => e.getAttribute('aria-labelledby')!),
      ];
      for (const id of ids) expect(doc.getElementById(id), id).not.toBeNull();
    }
  });
});
