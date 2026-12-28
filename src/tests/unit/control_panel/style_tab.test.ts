// THE STYLE TAB: it was the Colors tab. The chart style moved to it from the
// Chart tab, and low vision mode moved from it to the Chart tab. This puts a
// real <para-chart> on the page and checks where each one is, and that its
// gear opens its dialog.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { LitElement } from 'lit';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';
import en from '../../../../lib/assets/locales/en.json';

/** Every element under `root`, inside shadow roots too */
function deep(root: Element | ShadowRoot): Element[] {
  return [...root.querySelectorAll('*')].flatMap(element =>
    [element, ...element.shadowRoot ? deep(element.shadowRoot) : []]);
}

async function panels() {
  const chart = document.createElement('para-chart') as ParaChart;
  document.body.append(chart);
  let count = 0;
  for (let all = [chart as Element]; all.length !== count;) {
    count = all.length;
    await Promise.all(all.map(element => element instanceof LitElement && element.updateComplete));
    all = [chart, ...deep(chart.shadowRoot!)];
  }
  const named = (name: string) => deep(chart.shadowRoot!).find(({ localName }) => localName === name)!;
  return { chart, style: named('para-colors-panel'), chartTab: named('para-chart-panel'), controlPanel: named('para-control-panel') };
}

/** The Style dropdowns in part of a panel. (A tab's dialogs are outside its .tab-content.) */
const dropdowns = (part: Element) => [part, ...deep(part)]
  .filter(element => element instanceof HTMLSelectElement)
  .filter(select => [...select.options].some(({ value, text }) => /sketchbook/i.test(`${value} ${text}`)));

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

describe('the Style tab', () => {
  it('is called Style', () => {
    expect(en.en.cpanel.tabs.colors.title).toBe('style');
  });

  it('starts with the chart style, which the Chart tab no longer has', async () => {
    const { style, chartTab } = await panels();
    const content = (panel: Element) => panel.shadowRoot!.querySelector('.tab-content')!;
    expect(dropdowns(content(style))).toHaveLength(1);
    expect(dropdowns(content(style).querySelector('.control-column > *')!)).toHaveLength(1);
    expect(dropdowns(content(chartTab))).toHaveLength(0);
  });

  it('opens the Chart Style dialog from its gear', async () => {
    const { style, controlPanel } = await panels();
    const show = vi.spyOn(controlPanel as any, 'showStyleDialog').mockImplementation(() => undefined);
    style.shadowRoot!.querySelector<HTMLButtonElement>('.control-column > :first-child button')!.click();
    expect(show).toHaveBeenCalledTimes(1);
  });
});

describe('low vision mode', () => {
  it('is on the Chart tab, between dyslexia mode and tactile mode, and not on the Style tab', async () => {
    const { style, chartTab } = await panels();
    const text = (panel: Element) => [panel.shadowRoot!.querySelector('.tab-content')!]
      .flatMap(content => deep(content))
      .filter(({ localName }) => localName === 'label' || localName === 'span')
      .map(element => element.textContent!.trim().toLowerCase());
    const { colors, chart, controls } = en.en.cpanel.tabs;
    const modes = [controls.dyslexia_mode, colors.low_vision, chart.tactile_mode].map(name => name.toLowerCase());
    const shown = text(chartTab).filter((each, i, all) => modes.includes(each) && all.indexOf(each) === i);
    expect(shown).toEqual(modes);
    expect(text(style)).not.toContain(modes[1]);
  });

  it('opens its options from its gear', async () => {
    const { chartTab } = await panels();
    const dialog = chartTab.shadowRoot!.querySelector('para-low-vision-dialog')!;
    const show = vi.spyOn(dialog, 'show').mockResolvedValue(undefined as never);
    const gear = [...chartTab.shadowRoot!.querySelectorAll<HTMLButtonElement>('#dialogs button')]
      .find(button => [button.title, button.getAttribute('aria-label')].some(name => name?.toLowerCase() === en.en.cpanel.gear.low_vision.toLowerCase()))!;
    gear.click();
    expect(show).toHaveBeenCalledTimes(1);
  });
});
