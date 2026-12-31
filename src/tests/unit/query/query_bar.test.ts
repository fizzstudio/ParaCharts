// What a reader can ask, as icons in the exploration bar
// (controlPanel.caption.queryPlace), with a real chart's state, a real caption
// box, and a stand-in for the page around them
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import '../../../../lib/parachart/parachart';
import type { QueryBar } from '../../../../lib/components';
import { ParaView } from '../../../../lib/paraview';
import { GlobalState, makeDatapointId } from '../../../../lib/state';

const manifest = () => JSON.parse(readFileSync(resolve(__dirname, '../../../..', 'src/stories/uncertainty/nfl-salary-cap.json'), 'utf8'));

const nameOf = (element?: Element | null) => element?.getAttribute('aria-label') ?? element?.textContent?.trim();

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
    _showSources: { value: (_: unknown, returnFocus: () => void) => { events.push('details'); returnFocus(); } },
  });
  // What's said on moving to a point
  vi.spyOn(chart, 'navRunDidEnd').mockImplementation(async () => { events.push('place said'); paraState.announce('2022, 208.2. Datapoint 1 of 6.'); });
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
  const named = (name: string) => buttons().find(button => nameOf(button) === name)!;
  const settle = async () => { await box.updateComplete; await bar()?.updateComplete; await Promise.resolve(); };
  await settle();
  return {
    paraState, view, box, bar, buttons, events, settle,
    labels: () => buttons().map(nameOf),
    focused: () => nameOf(bar()!.shadowRoot!.activeElement),
    title: () => bar()!.shadowRoot!.querySelector('p')?.textContent,
    marked: () => buttons().filter(button => button.getAttribute('aria-current') === 'true').map(nameOf),
    named,
    isShown: () => !box.shadowRoot.querySelector('#exploration-bar').classList.contains('hidden'),
    // It also describes, which these tests aren't about
    open: async () => { named('Questions (Q)').click(); await settle(); events.length = 0; },
    text: () => box.shadowRoot.querySelector('#exploration-bar-text article')?.textContent.trim(),
    press: (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      bar()!.shadowRoot!.activeElement!.dispatchEvent(event);
      return event;
    },
    select: (...at: number[]) => paraState.selectDatapoints(at.map(i => makeDatapointId(series.datapoints[i].seriesKey, i))),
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

  it('is in the bar unless set otherwise', () => {
    const globalState = new GlobalState({});
    globalState.init();
    globalState.createParaState();
    expect(globalState.paraState.config.controlPanel.caption.queryPlace).toBe('explorationBar');
  });

  it('isn\'t shown while there\'s nothing to say, even in the Control Panel, and then has only the magnifying glass', async () => {
    for (const isPanelOpen of [false, true]) {
      const { isShown, paraState, settle, labels } = await setUp({ isPanelOpen });
      expect(isShown()).toBe(false);
      paraState.announce('2022, 208.2');
      await settle();
      expect(isShown()).toBe(true);
      expect(labels()).toEqual(['Questions (Q)']);
    }
  });

  it('shows with nothing to say, with announcements off, only while the reader is choosing', async () => {
    const { view, isShown, settle, bar, focused, paraState } = await setUp();
    paraState.updateConfig(draft => { draft.ui.isAnnouncementEnabled = false; });
    view.openQueryMenu();
    await settle();
    expect([isShown(), focused()]).toEqual([true, 'Details']);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    bar()!.dispatchEvent(new FocusEvent('focusout'));
    await settle();
    expect(isShown()).toBe(false);
  });

  it('opens the pill with the magnifying glass, and answers at once, as Q does', async () => {
    const { labels, named, events, settle, focused, title } = await setUp();
    const glass = named('Questions (Q)');
    glass.click();
    await settle();
    expect(labels()).toEqual(['Details', 'Compare', 'Summarize', 'Source', 'Questions (Q)']);
    expect(glass.getAttribute('aria-expanded')).toBe('true');
    expect([focused(), title()]).toEqual(['Details', 'Details']);
    expect(events).toEqual(['announced']);
  });

  it('opens it with Q, and describes one datapoint at once, staying on the icon', async () => {
    const { view, focused, events, settle, title, marked, text } = await setUp();
    expect(view.openQueryMenu()).toBe(true);
    await settle();
    expect([focused(), title(), marked()]).toEqual(['Details', 'Details', ['Details']]);
    expect(text()).toContain('208.2');
    // Said once, with nothing before it for self-voicing to be cut off by
    expect(events).toEqual(['announced']);
  });

  it('compares instead, if other datapoints are selected', async () => {
    const { view, focused, settle, title, text, paraState, select } = await setUp();
    select(0);
    view.openQueryMenu();
    await settle();
    // Only the one that the reader is on
    expect(title()).toBe('Details');
    select(0, 2);
    await settle();
    view.openQueryMenu();
    await settle();
    expect([focused(), title()]).toEqual(['Compare', 'Compare']);
    expect(text()).toContain('less than');
    expect(paraState.selectedDatapoints.size).toBe(2);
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
  it('shows several facts as a list, with amounts shortened, and says them in full', async () => {
    const { paraState, box, named, open, settle, select } = await setUp();
    await open();
    const items = () => [...box.shadowRoot.querySelectorAll('#exploration-bar-text li')].map((item: any) => item.textContent);
    named('Details').click();
    await settle();
    expect(items()).toEqual(['2022, $208.2M.', 'Datapoint 1 of 6.', 'Lowest in the chart.']);
    expect(paraState.announcement.text.split(/\s*\r\n/)).toEqual(['2022, $208.2 million.', 'Datapoint 1 of 6.', 'Lowest in the chart.']);
    // What's compared, on a line of its own. After it is a list, even of one.
    const lines = () => [...box.shadowRoot.querySelectorAll('#exploration-bar-text p')].map((line: any) => line.textContent);
    named('Compare').click();
    await settle();
    expect([lines(), items()]).toEqual([['2022, $208.2M.'], ['Will grow by $16.6M (8%) in 2023, to $224.8M.']]);
    select(1, 5);
    await settle();
    named('Compare').click();
    await settle();
    expect(lines()).toEqual(['2022, $208.2M.']);
    expect(items()).toEqual(['$111.8M less than 2027, with $320M (projected).', '$16.6M less than 2023, with $224.8M.']);
    // The same answer as sentences, as soon as that's chosen
    paraState.updateConfig(draft => { draft.controlPanel.caption.explorationBarFormat = 'sentences'; });
    await settle();
    expect([items(), lines()]).toEqual([[], ['2022, $208.2 million. $111.8 million less than 2027, with $320 million (projected). $16.6 million less than 2023, with $224.8 million.']]);
  });

  it('answers, titled and marked, and keeps focus, to ask one question after another', async () => {
    const { open, named, events, settle, text, labels, title, marked, focused, press } = await setUp();
    await open();
    named('Compare').click();
    await settle();
    expect(events).toEqual(['announced']);
    expect(focused()).toBe('Compare');
    expect(text()).toContain('Will grow by $16.6M');
    expect([title(), marked()]).toEqual(['Compare', ['Compare']]);
    press('ArrowLeft');
    await settle();
    named('Details').click();
    await settle();
    expect([focused(), title(), marked()]).toEqual(['Details', 'Details', ['Details']]);
    expect(events).not.toContain('chart focused');
    expect(labels()).toEqual(['Details', 'Compare', 'Summarize', 'Source', 'Questions (Q)']);
  });

  it('takes the title away once something else is said, or the reader moves', async () => {
    const { open, named, settle, title, marked, moveTo, paraState } = await setUp();
    await open();
    named('Details').click();
    await settle();
    expect(title()).toBe('Details');
    paraState.announce('Dark mode on');
    await settle();
    expect([title(), marked()]).toEqual([undefined, []]);
    named('Details').click();
    await settle();
    expect(title()).toBe('Details');
    await moveTo('datapoint', 1);
    expect([title(), marked()]).toEqual([undefined, []]);
  });

  it('has no title over older text if announcements are off', async () => {
    const { open, named, settle, title, paraState } = await setUp();
    paraState.updateConfig(draft => { draft.ui.isAnnouncementEnabled = false; });
    await open();
    named('Details').click();
    await settle();
    expect(title()).toBeUndefined();
  });

  it('adds what can be done after Source, and goes to it, until the reader moves', async () => {
    const { open, buttons, named, events, settle, labels, focused, text, title, moveTo } = await setUp();
    await open();
    named('Source').click();
    await settle();
    expect(text()).toContain('From FOX Sports');
    expect(title()).toBe('Source');
    expect(labels().slice(5)).toEqual(['Open FOX Sports', 'Open Source Details']);
    expect(focused()).toBe('Open FOX Sports');
    expect(events).toEqual(['announced']);
    const link = buttons()[5];
    expect([link.getAttribute('target'), link.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    // Only a link to another site has the icon that says it opens in a new tab
    expect(buttons().map(button => !!button.querySelector('.new-tab'))).toEqual([false, false, false, false, false, true, false]);
    await moveTo('datapoint', 1);
    expect(labels()).toEqual(['Details', 'Compare', 'Summarize', 'Source', 'Questions (Q)']);
    expect(buttons()[0].tabIndex).toBe(0);
  });

  it('goes back to Source\'s icon after Source Details, and stays on a link that\'s opened', async () => {
    const { open, named, settle, focused, events } = await setUp();
    await open();
    named('Source').click();
    await settle();
    const link = named('Open FOX Sports');
    link.addEventListener('click', event => event.preventDefault());
    link.click();
    expect(focused()).toBe('Open FOX Sports');
    named('Open Source Details').focus();
    named('Open Source Details').click();
    expect(focused()).toBe('Source');
    expect(events).toEqual(['announced', 'details']);
  });

  it('dims Compare where there\'s nothing to compare, says so, and describes with Q', async () => {
    const { buttons, named, view, moveTo, settle, focused, text, title, bar } = await setUp();
    await moveTo('top');
    view.openQueryMenu();
    await settle();
    expect(focused()).toBe('Details');
    expect(buttons().map(button => button.getAttribute('aria-disabled'))).toEqual([null, 'true', null, null, null]);
    expect(bar()!.shadowRoot!.querySelector('[role="toolbar"]')!.getAttribute('aria-label')).toBe('Ask about this chart');
    named('Compare').click();
    await settle();
    expect([title(), text()]).toEqual(['Compare', 'There\'s nothing to compare here.']);
  });

  it('summarizes the whole chart, if that\'s one series, and the selected datapoints, but not just one', async () => {
    const { buttons, named, open, moveTo, select, settle, text, title } = await setUp();
    await moveTo('top');
    await open();
    named('Summarize').click();
    await settle();
    expect([title(), text()]).toEqual(['Summarize', 'Grew by $111.8M (54%) from 2022 to 2027 (projected).Highest: 2027, $320M (projected).Lowest: 2022, $208.2M.Average: $264.8M, including projected values.']);
    await moveTo('datapoint', 0);
    expect(buttons()[2].getAttribute('aria-disabled')).toBe('true');
    named('Summarize').click();
    await settle();
    expect(text()).toContain('nothing to summarize here. Select some datapoints');
    select(1, 2);
    await settle();
    named('Summarize').click();
    await settle();
    expect(text()).toContain('Highest: 2024, $255.4M.');
  });
});

describe('keys in the bar', () => {
  it('moves with either pair of arrows, and first letters, and is one Tab stop', async () => {
    const { view, press, focused, settle, buttons, events } = await setUp();
    view.openQueryMenu();
    await settle();
    const seen = [];
    for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'End', 'ArrowRight', 's', 's']) {
      expect(press(key).defaultPrevented).toBe(true);
      await settle();
      seen.push(focused());
    }
    expect(seen).toEqual(['Compare', 'Summarize', 'Compare', 'Questions (Q)', 'Details', 'Summarize', 'Source']);
    expect(events.at(-1)).toBe('speak: Source');
    expect(buttons().map(({ tabIndex }) => tabIndex)).toEqual([-1, -1, -1, 0, -1]);
    expect(press('Tab').defaultPrevented).toBe(false);
  });

  it('closes with Q or the magnifying glass, and goes back to the chart, with what\'s said there in place of the answer', async () => {
    for (const close of ['q', 'glass']) {
      const { view, press, named, settle, events, labels, title, text } = await setUp();
      view.openQueryMenu();
      await settle();
      named('Source').click();
      await settle();
      expect([title(), labels().length]).toEqual(['Source', 7]);
      events.length = 0;
      if (close === 'q') press('q');
      else named('Questions (Q)').click();
      await settle();
      expect(events).toEqual(['speak: ', 'chart focused', 'place said', 'announced']);
      expect([title(), labels()]).toEqual([undefined, ['Questions (Q)']]);
      expect(text()).toBe('2022, 208.2. Datapoint 1 of 6.');
    }
  });

  it('doesn\'t close while Q is still held from opening it', async () => {
    const { view, bar, settle, labels } = await setUp();
    view.openQueryMenu();
    await settle();
    bar()!.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', repeat: true, bubbles: true, cancelable: true }));
    await settle();
    expect(labels()).toHaveLength(5);
  });

  it('goes back to the chart with Escape, with the pill still open', async () => {
    const { view, press, settle, events, labels } = await setUp();
    view.openQueryMenu();
    await settle();
    press('Escape');
    await settle();
    expect(events.slice(1)).toEqual(['speak: ', 'chart focused']);
    expect(labels()).toHaveLength(5);
  });
});
