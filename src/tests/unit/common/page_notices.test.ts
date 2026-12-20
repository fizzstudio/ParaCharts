// PAGE NOTICES: listeners for every chart's `paranotice` events that can
// always be stopped (lib/common/page_notices.ts).
//
// Why: the Legend and Marker dialogs and the annotation layers listened on
// `document` and never stopped, so removed dialogs and every rebuilt layer
// kept listening (and stayed in memory), and their handlers ran once per
// leftover listener. These tests pin down the two tools that replaced those
// listeners, including what must NOT change: every chart still hears every
// chart's notices (kept on purpose; see the module's header).
//
// How: each test uses its own EventTarget in place of `document`, and
// dispatches `paranotice` events on it as ParaChart.postNotice() does.
import { describe, it, expect } from 'vitest';
import {
  listenForPageNotices, PageNoticeSlots, PAGE_NOTICE_EVENT, type PageNoticeDetail,
} from '../../../../lib/common/page_notices';

/** Post a notice the way ParaChart.postNotice() does. */
function post(target: EventTarget, key: string, value: unknown = null) {
  target.dispatchEvent(new CustomEvent<PageNoticeDetail>(PAGE_NOTICE_EVENT, { detail: { key, value } }));
}

/** A handler that records the keys it hears. */
function recorder() {
  const keys: string[] = [];
  return { keys, handler: (detail: PageNoticeDetail) => { keys.push(detail.key); } };
}

describe('listenForPageNotices', () => {
  it('hears notices, with their key and value', () => {
    const page = new EventTarget();
    const heard: PageNoticeDetail[] = [];
    listenForPageNotices(detail => heard.push(detail), page);
    post(page, 'docView created', 42);
    expect(heard).toEqual([{ key: 'docView created', value: 42 }]);
  });

  it('stops hearing them once stopped (the leak: nothing used to stop)', () => {
    const page = new EventTarget();
    const { keys, handler } = recorder();
    const stop = listenForPageNotices(handler, page);
    post(page, 'first');
    stop();
    post(page, 'second');
    expect(keys).toEqual(['first']);
  });

  it('can be stopped twice without harm', () => {
    const page = new EventTarget();
    const { keys, handler } = recorder();
    const stop = listenForPageNotices(handler, page);
    stop();
    stop();
    post(page, 'after');
    expect(keys).toEqual([]);
  });
});

describe('PageNoticeSlots', () => {
  it('a new listener in a slot replaces the old one (a rebuilt layer)', () => {
    // Before the fix, each rebuilt annotation layer added a listener and the
    // old ones stayed: two builds, two runs per notice
    const page = new EventTarget();
    const slots = new PageNoticeSlots<object>(page);
    const chart = {};
    const oldLayer = recorder();
    const newLayer = recorder();
    slots.listen(chart, 'foreground', oldLayer.handler);
    slots.listen(chart, 'foreground', newLayer.handler);
    post(page, 'dataLayerSet');
    expect(oldLayer.keys).toEqual([]);
    expect(newLayer.keys).toEqual(['dataLayerSet']);
    expect(slots.listeningCount(chart)).toBe(1);
  });

  it('keeps different slots of one owner apart (foreground and background)', () => {
    const page = new EventTarget();
    const slots = new PageNoticeSlots<object>(page);
    const chart = {};
    const foreground = recorder();
    const background = recorder();
    slots.listen(chart, 'foreground', foreground.handler);
    slots.listen(chart, 'background', background.handler);
    post(page, 'dataLayerSet');
    expect(foreground.keys).toEqual(['dataLayerSet']);
    expect(background.keys).toEqual(['dataLayerSet']);
  });

  it('still lets every chart hear every notice (kept on purpose)', () => {
    // One chart's notice reaches the other chart's listener too, as with
    // the old `document` listeners
    const page = new EventTarget();
    const slots = new PageNoticeSlots<object>(page);
    const chartA = recorder();
    const chartB = recorder();
    slots.listen({}, 'foreground', chartA.handler);
    slots.listen({}, 'foreground', chartB.handler);
    post(page, 'dataLayerSet');
    expect(chartA.keys).toEqual(['dataLayerSet']);
    expect(chartB.keys).toEqual(['dataLayerSet']);
  });

  it('pauses an owner (its chart off the page) and resumes it (back on)', () => {
    const page = new EventTarget();
    const slots = new PageNoticeSlots<object>(page);
    const chart = {};
    const { keys, handler } = recorder();
    slots.listen(chart, 'foreground', handler);
    slots.pause(chart);
    post(page, 'while away');
    expect(slots.listeningCount(chart)).toBe(0);
    slots.resume(chart);
    post(page, 'back');
    expect(keys).toEqual(['back']);
  });

  it('resuming twice still listens once', () => {
    const page = new EventTarget();
    const slots = new PageNoticeSlots<object>(page);
    const chart = {};
    const { keys, handler } = recorder();
    slots.listen(chart, 'foreground', handler);
    slots.resume(chart);
    slots.resume(chart);
    post(page, 'once');
    expect(keys).toEqual(['once']);
  });

  it('a slot filled while its owner is paused waits for resume()', () => {
    // A chart taken off the page while its layers are being built
    const page = new EventTarget();
    const slots = new PageNoticeSlots<object>(page);
    const chart = {};
    const { keys, handler } = recorder();
    slots.pause(chart);
    slots.listen(chart, 'foreground', handler);
    post(page, 'while away');
    slots.resume(chart);
    post(page, 'back');
    expect(keys).toEqual(['back']);
  });

  it('pausing one owner leaves the others listening', () => {
    const page = new EventTarget();
    const slots = new PageNoticeSlots<object>(page);
    const away = {};
    const present = recorder();
    slots.listen(away, 'foreground', () => {});
    slots.listen({}, 'foreground', present.handler);
    slots.pause(away);
    post(page, 'dataLayerSet');
    expect(present.keys).toEqual(['dataLayerSet']);
  });
});
