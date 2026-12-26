// THE PALETTES PAGE (demo-site/tools/palettes/): its charts, and that its
// instructions match the Control Panel. The chart is a stand-in, since a real
// one can't be drawn without a browser.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import en from '../../../../lib/assets/locales/en.json';
import { CHARTS } from '../../../../demo-site/src/palettes/charts';

vi.mock('../../../../lib/index', () => ({}));

const PUBLIC = 'demo-site/public/tools/palettes';
const html = readFileSync('demo-site/tools/palettes/index.html', 'utf8');
const shown = () => [...document.querySelectorAll<HTMLElement & { config: object }>('.chart > para-chart')];

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  await import('../../../../demo-site/src/palettes/main');
});

describe('the palettes page', () => {
  it('has data for its seven charts', () => {
    expect(CHARTS).toHaveLength(7);
    for (const { data } of CHARTS) {
      const file = resolve(PUBLIC, data);
      expect(existsSync(file), file).toBe(true);
      expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveProperty(['jim', 'datasets', 0]);
    }
  });

  it('starts with the first chart, and its Control Panel open', () => {
    expect(document.querySelectorAll('#chart option')).toHaveLength(7);
    expect(shown().map((chart) => chart.getAttribute('manifest'))).toEqual([CHARTS[0].data]);
    expect(shown()[0].config).toEqual({ 'controlPanel.isControlPanelDefaultOpen': true });
  });

  it('replaces the chart with the one chosen', () => {
    const before = shown()[0];
    const menu = document.querySelector<HTMLSelectElement>('#chart')!;
    menu.value = '4';
    menu.dispatchEvent(new Event('change'));
    expect(shown()).toHaveLength(1);
    expect(shown()[0]).not.toBe(before);
    expect(shown()[0].getAttribute('manifest')).toBe(CHARTS[4].data);
    expect(shown()[0].config).toMatchObject({ 'type.column.isDrawTotalLabels': false });
  });

  it('calls everything what the Control Panel calls it', () => {
    const { tabs } = en.en.cpanel;
    const dialog = tabs.controls.advanced_dialog;
    const names = [
      tabs.colors.title, tabs.colors.palette_group, 'Custom', 'OK', tabs.controls.title,
      tabs.controls.preferences, dialog.export_preferences, dialog.import_preferences,
    ];
    expect([...document.querySelectorAll('b')].map((b) => b.textContent!.toLowerCase()))
      .toEqual(names.map((name) => name.toLowerCase()));
  });

  it('links one stylesheet, which starts with the site\'s', () => {
    expect(html.match(/rel="stylesheet"/g)).toHaveLength(1);
    expect(readFileSync('demo-site/src/palettes/palettes.css', 'utf8').replace(/\/\*[^]*?\*\//g, '').trim())
      .toMatch(/^@import '\.\.\/site\.css';/);
  });
});
