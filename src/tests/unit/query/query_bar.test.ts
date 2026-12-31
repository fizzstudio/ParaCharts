// What a reader can ask, as buttons in the exploration bar
// (controlPanel.caption.queryPlace), with a real chart's state, a real caption
// box, and a stand-in for the page around them
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../../../../lib/parachart/parachart';
import type { QueryBar } from '../../../../lib/components';
import { ParaView } from '../../../../lib/paraview';
import { GlobalState } from '../../../../lib/state';

const manifest = () => JSON.parse(readFileSync(resolve(__dirname, '../../../..', 'src/stories/uncertainty/nfl-salary-cap.json'), 'utf8'));

async function setUp({ queryPlace = 'explorationBar', isBarOn = true, isPanelOpen = false, tab = 'captions', isCaptionVisible = true } = {}) {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  const { paraState } = globalState;
  await paraState.setManifest(manifest());
  paraState.updateConfig(draft => {
    draft.controlPanel.caption.queryPlace = queryPlace as 'datapoint' | 'explorationBar';
    draft.controlPanel.isExplorationBarVisible = isBarOn;
    draft.controlPanel.isCaptionVisible = isCaptionVisible;
  });
  const chart = paraState.chartInfo;
  const [series] = chart.model!.series;
  // Where the reader is, without a drawn chart
  const cursor = { type: 'datapoint', isNodeType: (type: string) => type === cursor.type, datapoints: [series.datapoints[0]] };
  vi.spyOn(chart, 'navMap', 'get').mockReturnValue({ cursor } as any);
  (chart as any)._navMap = { cursor };

  // The real ParaView's questions, without its drawing
  const events: string[] = [];
  const view: any = Object.create(ParaView.prototype, {
    _paraState: { get: () => paraState }, _globalState: { value: globalState }, disableFocus: { value: false },
    _isFullscreen: { value: false, writable: true }, _queryMenuRef: { value: {} },
    _speakInMenu: { value: (text: string) => events.push(`speak: ${text}`) },
    _focusChart: { value: () => events.push('chart focused') },
    _showSources: { value: () => events.push('details') },
  });
  const announce = paraState.announce.bind(paraState);
  vi.spyOn(paraState, 'announce').mockImplementation((...args) => { events.push('announced'); announce(...args); });

  const box: any = document.createElement('para-caption-box');
  box.globalState = globalState;
  box.parachart = { isControlPanelOpen: isPanelOpen, paraView: view, controlPanel: { isTabActive: (name: string) => name === tab } };
  Object.defineProperty(view, 'paraChart', { value: { captionBox: box } });
  document.body.append(box);
  await box.updateComplete;

  const bar = () => box.shadowRoot.querySelector('para-query-bar') as QueryBar | null;
  const buttons = () => [...bar()!.shadowRoot!.querySelectorAll<HTMLElement>('button, a')];
  const settle = async () => { await box.updateComplete; await bar()?.updateComplete; await Promise.resolve(); };
  await settle();
  return {
    paraState, view, box, bar, buttons, events, settle,
    labels: () => buttons().map(({ textContent }) => textContent),
    focused: () => bar()!.shadowRoot!.activeElement?.textContent,
    text: () => box.shadowRoot.querySelector('#exploration-bar-text article')?.textContent.trim(),
    press: (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      bar()!.shadowRoot!.activeElement!.dispatchEvent(event);
      return event;
    },
    moveTo: async (type: string, index?: number) => {
      cursor.type = type;
      cursor.datapoints = index === undefined ? [] : [series.datapoints[index]];
      box.requestUpdate();
      await settle();
    },
  };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('where the questions are', () => {
  it('only shows the buttons when they\'re set to be in the bar, and it\'s on', async () => {
    expect((await setUp({ queryPlace: 'datapoint' })).bar()).toBeNull();
    expect((await setUp({ isBarOn: false })).bar()).toBeNull();
  });

  it('shows the bar with them before anything has been said, so that it doesn\'t appear later', async () => {
    const { box, labels } = await setUp();
    expect(box.shadowRoot.querySelector('#exploration-bar').className).toBe('');
    expect(labels()).toEqual(['Compare', 'Describe', 'Source']);
  });

  it('goes to them from the chart, on the usual one', async () => {
    const { view, focused, events, settle } = await setUp();
    expect(view.openQueryMenu()).toBe(true);
    await settle();
    expect(focused()).toBe('Compare');
    expect(events).toEqual(['speak: Ask about 2022\r\nCompare']);
  });

  it('leaves it to the list where the bar can\'t be seen', async () => {
    expect((await setUp({ isPanelOpen: true, tab: 'data' })).box.enterQueryBar()).toBe(false);
    expect((await setUp({ isPanelOpen: true })).box.enterQueryBar()).toBe(true);
    expect((await setUp({ isCaptionVisible: false })).box.enterQueryBar()).toBe(false);
    const { view, box } = await setUp();
    const enter = vi.spyOn(box, 'enterQueryBar');
    view._isFullscreen = true;
    expect(view.openQueryMenu()).toBe(false);
    expect(enter).not.toHaveBeenCalled();
  });
});

describe('asking from the bar', () => {
  it('goes back to the chart, then answers, with the answer and the buttons both there', async () => {
    const { buttons, events, settle, text, labels } = await setUp();
    buttons()[0].click();
    await settle();
    expect(events).toEqual(['chart focused', 'announced']);
    expect(text()).toContain('208.2');
    expect(labels()).toEqual(['Compare', 'Describe', 'Source']);
  });

  it('adds what can be done after Source, and goes to it, until the reader moves', async () => {
    const { buttons, events, settle, labels, focused, text, moveTo } = await setUp();
    buttons()[2].click();
    await settle();
    expect(text()).toContain('From FOX Sports');
    expect(labels()).toEqual(['Compare', 'Describe', 'Source', 'Open FOX Sports', 'Open Source Details']);
    expect(focused()).toBe('Open FOX Sports');
    expect(events).toEqual(['announced']);
    const link = buttons()[3];
    expect([link.getAttribute('target'), link.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    buttons()[4].click();
    expect(events.slice(1)).toEqual(['chart focused', 'details']);
    await moveTo('datapoint', 1);
    expect(labels()).toEqual(['Compare', 'Describe', 'Source']);
    expect(buttons()[0].tabIndex).toBe(0);
  });

  it('dims Compare where there\'s nothing to compare, says so, and starts on Describe', async () => {
    const { buttons, view, moveTo, settle, focused, text, bar } = await setUp();
    await moveTo('top');
    expect(buttons().map(button => button.getAttribute('aria-disabled'))).toEqual(['true', null, null]);
    expect(bar()!.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute('aria-label')).toBe('Ask about this chart');
    view.openQueryMenu();
    await settle();
    expect(focused()).toBe('Describe');
    buttons()[0].click();
    await settle();
    expect(text()).toBe('There\'s nothing to compare here.');
  });
});

describe('keys in the bar', () => {
  it('moves with either pair of arrows, and first letters, and is one Tab stop', async () => {
    const { view, press, focused, settle, buttons, events } = await setUp();
    view.openQueryMenu();
    await settle();
    const seen = [];
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'End', 'ArrowRight', 's']) {
      expect(press(key).defaultPrevented).toBe(true);
      await settle();
      seen.push(focused());
    }
    expect(seen).toEqual(['Describe', 'Source', 'Describe', 'Source', 'Compare', 'Source']);
    expect(events.at(-1)).toBe('speak: Source');
    expect(buttons().map(({ tabIndex }) => tabIndex)).toEqual([-1, -1, 0]);
    expect(press('Tab').defaultPrevented).toBe(false);
  });

  it('goes back to the chart with Escape, silent, with nothing asked', async () => {
    const { view, press, settle, events } = await setUp();
    view.openQueryMenu();
    await settle();
    press('Escape');
    expect(events.slice(1)).toEqual(['speak: ', 'chart focused']);
  });
});
