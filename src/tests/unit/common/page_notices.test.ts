// PAGE NOTICES: listeners for every chart's `paranotice` events that can
// always be stopped (lib/common/page_notices.ts).
//
// Why: the Legend and Marker dialogs listened on `document` and never
// stopped, so removed dialogs kept listening (and stayed in memory), and
// their handlers ran once per leftover listener. These tests pin down the
// tool that replaced those listeners. (A second tool, PageNoticeSlots, for
// the annotation layers, was removed when they stopped listening; see the
// module's header.)
//
// How: each test uses its own EventTarget in place of `document`, and
// dispatches `paranotice` events on it as ParaChart.postNotice() does.
import { describe, it, expect } from 'vitest';
import {
  listenForPageNotices, PAGE_NOTICE_EVENT, type PageNoticeDetail,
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
