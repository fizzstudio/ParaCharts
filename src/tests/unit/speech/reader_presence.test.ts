// READER PRESENCE: self-voicing speaks only to a reader who's at the chart,
// and says it was switched on or off only when the reader switched it
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  focusIsIn, chartOf, readerIsAt, voicingSwitchMessage,
} from '../../../../lib/components/aria_live/reader_presence';
import { Voicing } from '../../../../lib/components/aria_live/voicing';
import { MockSpeechProvider } from '../mock_speech_provider';

/** A <para-chart> with a button in its shadow root, and one outside it */
function makePage() {
  const chart = document.createElement('para-chart');
  const root = chart.attachShadow({ mode: 'open' });
  const inner = document.createElement('button');
  root.append(inner);
  const outside = document.createElement('button');
  document.body.append(chart, outside);
  return { chart, inner, outside };
}

/** A document whose focus is on `active`, with its window focused or not */
const docWith = (active: Element | null, focused = true) =>
  ({ activeElement: active, hasFocus: () => focused }) as unknown as Document;

describe('reader presence', () => {
  let page: ReturnType<typeof makePage>;
  beforeEach(() => { page = makePage(); });
  afterEach(() => { document.body.replaceChildren(); });

  it('finds the chart a component is in, across shadow roots', () => {
    expect(chartOf(page.inner)).toBe(page.chart);
    expect(chartOf(page.outside)).toBeNull();
  });

  it('sees focus on the chart, or inside it', () => {
    expect(focusIsIn(page.chart, docWith(page.chart))).toBe(true);
    expect(focusIsIn(page.chart, docWith(page.outside))).toBe(false);
    expect(focusIsIn(page.chart, docWith(null))).toBe(false);
  });

  it('follows focus into a component that holds the chart in its shadow root', () => {
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const chart = document.createElement('para-chart');
    shadow.append(chart);
    // The document sees only the outer host; its shadow root, the chart
    Object.defineProperty(shadow, 'activeElement', { get: () => chart });
    expect(focusIsIn(chart, docWith(host))).toBe(true);
  });

  it('needs the window focused and the focus in the chart', () => {
    expect(readerIsAt(page.inner, docWith(page.chart))).toBe(true);
    // A background window, or tab: the page reloading there said "Self-voicing enabled"
    expect(readerIsAt(page.inner, docWith(page.chart, false))).toBe(false);
    // The reader is elsewhere on the page
    expect(readerIsAt(page.inner, docWith(page.outside))).toBe(false);
  });

  it('counts the pointer over the chart as there, with the window focused', () => {
    const over = () => true;
    // Hovering doesn't move focus: a mouse reader who hasn't clicked in
    expect(readerIsAt(page.inner, docWith(page.outside), over)).toBe(true);
    expect(readerIsAt(page.inner, docWith(null), over)).toBe(true);
    // Not in a background window
    expect(readerIsAt(page.inner, docWith(page.outside, false), over)).toBe(false);
    // Neither focus nor the pointer
    expect(readerIsAt(page.inner, docWith(page.outside), () => false)).toBe(false);
  });

  it('counts a component outside any chart as there', () => {
    expect(readerIsAt(page.outside, docWith(null, false))).toBe(true);
  });
});

describe('Voicing with the reader away', () => {
  let speech: MockSpeechProvider;
  let here: boolean;
  let voicing: Voicing;

  beforeEach(() => {
    speech = new MockSpeechProvider();
    here = true;
    const paraState = { postNotice: () => {} };
    voicing = new Voicing(paraState as never, speech, () => here);
  });

  it('says nothing, and leaves speech already playing alone', async () => {
    void voicing.speak('First.', []);
    expect(speech.spoken).toHaveLength(1);
    const cancels = speech.cancelCount;
    here = false;
    await voicing.speak('Second.', []);
    voicing.speakPhrase('A phrase.', { phrasecode: 'A', start: 0, end: 9 } as never);
    expect(speech.spoken.map(u => u.text)).toEqual(['First.']);
    expect(speech.cancelCount).toBe(cancels);
  });

  it('speaks again once the reader is back', () => {
    here = false;
    void voicing.speak('Dropped.', []);
    here = true;
    void voicing.speak('Heard.', []);
    expect(speech.spoken.map(u => u.text)).toEqual(['Heard.']);
  });
});

describe('voicingSwitchMessage', () => {
  it('says the reader\'s switch', () => {
    expect(voicingSwitchMessage(true, false, false)).toBe('messages.self_voicing_on');
    expect(voicingSwitchMessage(false, false, false)).toBe('messages.self_voicing_off');
  });

  it('says nothing for a restored preference, Reset, or an import', () => {
    expect(voicingSwitchMessage(true, false, true)).toBeNull();
    expect(voicingSwitchMessage(false, false, true)).toBeNull();
  });

  it('says the Tour Guide\'s switch, which is programmatic so it isn\'t saved', () => {
    expect(voicingSwitchMessage(true, true, true)).toBe('messages.tour_guide_on');
    expect(voicingSwitchMessage(false, true, true)).toBe('messages.tour_guide_off');
    expect(voicingSwitchMessage(true, true, false)).toBe('messages.tour_guide_on');
  });
});
