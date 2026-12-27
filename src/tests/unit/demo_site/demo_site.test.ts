// THE DEMO SITE (demo-site/): what its pages rely on
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

describe('the Dark mode switch', () => {
  const PREFERENCES = 'paracharts:preferences:v1';
  const script = readFileSync(resolve(SITE, 'public/demo-theme.js'), 'utf8');
  const theme = () => document.documentElement.dataset.theme;
  const button = () => document.querySelector<HTMLButtonElement>('#dark-mode')!;

  /** The page's own HTML, with its script run as the browser would */
  const open = (name: string, { systemDark = false } = {}) => {
    vi.stubGlobal('matchMedia', () => ({ matches: systemDark, addEventListener() {} }));
    document.body.innerHTML = page(name).querySelector('header')!.outerHTML;
    // Its listeners are removed again, or the next page's button would have them too
    const listen = vi.spyOn(document, 'addEventListener');
    new Function(script)();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    for (const [type, listener] of listen.mock.calls) document.removeEventListener(type, listener);
    listen.mockRestore();
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    delete document.documentElement.dataset.theme;
  });

  it('starts light on every page, even if the system is dark', () => {
    for (const name of ['demo', 'team', 'tools/localization', 'tools/palettes']) {
      open(name, { systemDark: true });
      expect(theme()).toBe('light');
      expect(button().hidden).toBe(false);
      expect(button().getAttribute('aria-checked')).toBe('false');
    }
  });

  it('saves the choice as the charts\' theme, and keeps their other settings', () => {
    localStorage.setItem(PREFERENCES, '{"contrast":"higher"}');
    open('team');
    button().click();
    expect(theme()).toBe('dark');
    expect(button().getAttribute('aria-checked')).toBe('true');
    expect(JSON.parse(localStorage.getItem(PREFERENCES)!)).toEqual({ contrast: 'higher', theme: 'dark' });
    button().click();
    expect(theme()).toBe('light');
    expect(JSON.parse(localStorage.getItem(PREFERENCES)!).theme).toBe('light');
  });

  it('starts with the theme saved by a chart, following the system for Auto', () => {
    localStorage.setItem(PREFERENCES, '{"theme":"dark"}');
    open('demo');
    expect(theme()).toBe('dark');
    localStorage.setItem(PREFERENCES, '{"theme":"auto"}');
    open('demo', { systemDark: true });
    expect(theme()).toBe('dark');
    open('demo', { systemDark: false });
    expect(theme()).toBe('light');
  });

  it('is light if what\'s saved can\'t be read', () => {
    localStorage.setItem(PREFERENCES, 'not JSON');
    open('demo');
    expect(theme()).toBe('light');
  });

  it('changes the charts already on the page', async () => {
    if (!customElements.get('para-chart')) customElements.define('para-chart', class extends HTMLElement {});
    open('demo');
    const setConfigSetting = vi.fn();
    const chart = document.createElement('para-chart');
    Object.assign(chart, { ready: Promise.resolve(), api: { setConfigSetting } });
    document.body.append(chart);
    button().click();
    await vi.waitFor(() => expect(setConfigSetting).toHaveBeenCalledWith('color.themeMode', 'dark'));
  });
});
