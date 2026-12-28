// PAGE NOTICES: listening for the `paranotice` events every chart on the
// page sends, without leaking listeners.
//
// WHAT A PAGE NOTICE IS. ParaChart.postNotice() (lib/parachart/parachart.ts)
// tells its own parts about a change by calling their noticePosted()
// directly, and then also dispatches a `paranotice` DOM event from the
// chart's element, with `bubbles: true, composed: true`. That event climbs
// out of the chart's shadow DOM to `document`, so anything listening on
// `document` hears the notices of EVERY chart on the page, not just its own.
//
// WHO STILL LISTENS, AND WHY IT'S EVERY CHART. The Legend and Marker
// dialogs listen for 'docView created' on `document`, so each redoes its own
// chart's controls whenever any chart on the page loads data. Nothing passes
// between the charts; each just redoes its own work. That is kept for now,
// in case dashboards rely on it (Doug, 2026-12-20); charts that should
// coordinate will do it on purpose (_ignore/ai/claude/chart-coordination-plan.md).
//
// The annotation layers used to listen too, for 'dataLayerSet'. A review
// found that their cross-chart reaction did harm: every chart's rebuild
// re-selected the annotations the reader had deselected in every other
// chart. Doug chose to drop it: their set-up now runs once per build, for
// their own chart only, from DocumentView (setUpModelAnnotations() in
// lib/view/layers/annotation/annotation_layer.ts explains). This module
// had a second tool for them, PageNoticeSlots (one listener per chart and
// layer kind, replaced on rebuild, paused off the page); removed with them.
//
// WHAT THIS MODULE FIXES: THE LEAKS. The dialogs called
// `document.addEventListener('paranotice', …)` in connectedCallback() and
// never removed the listener, so a dialog removed from the page kept
// listening (and kept itself and its chart's state alive in memory), and a
// dialog removed and attached again listened twice, doing its work twice
// per notice. listenForPageNotices() returns a function that stops the
// listener; the dialogs call it in disconnectedCallback().
//
// Tests: src/tests/unit/common/page_notices.test.ts, and
// src/tests/unit/view/page_notice_listeners.test.ts for the dialogs.

/** The DOM event name ParaChart.postNotice() dispatches. */
export const PAGE_NOTICE_EVENT = 'paranotice';

/** What a page notice carries: ParaChart.postNotice()'s key and value. */
export interface PageNoticeDetail {
  key: string;
  value: unknown;
}

/** Called with each page notice's key and value. */
export type PageNoticeHandler = (detail: PageNoticeDetail) => void;

/**
 * Listen for every chart's page notices (see the header for why it's every
 * chart). Returns a function that stops listening; calling it again does
 * nothing.
 *
 * `target` is `document` in the library; tests pass their own EventTarget.
 */
export function listenForPageNotices(
  handler: PageNoticeHandler,
  target: EventTarget = document
): () => void {
  // One listener object, kept so the very same one can be removed (a
  // different function, even an identical one, wouldn't match)
  const listener = (event: Event) => {
    handler((event as CustomEvent<PageNoticeDetail>).detail);
  };
  target.addEventListener(PAGE_NOTICE_EVENT, listener);
  let isListening = true;
  return () => {
    if (isListening) {
      target.removeEventListener(PAGE_NOTICE_EVENT, listener);
      isListening = false;
    }
  };
}
