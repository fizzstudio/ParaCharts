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
// THAT CROSS-CHART HEARING IS KEPT ON PURPOSE. A few parts of a chart (the
// Legend and Marker dialogs, and the annotation layers) listen on `document`
// rather than to their own chart. Whether by design or not, each of them
// redoes its own chart's setup whenever ANY chart on the page sends the
// notice, and dashboards may come to rely on charts reacting to each other.
// So this module does not narrow who hears what. (A planned, deliberate way
// for charts to coordinate: _ignore/ai/claude/chart-coordination-plan.md.)
//
// WHAT THIS MODULE FIXES: THE LEAKS. Each of those parts called
// `document.addEventListener('paranotice', …)` and never removed the
// listener:
//   - The Legend and Marker dialogs added one in connectedCallback(), so a
//     dialog that was removed from the page kept listening (and kept itself
//     and its chart's state alive in memory), and a dialog that was removed
//     and attached again listened twice, doing its work twice per notice.
//   - Each annotation layer added one in its constructor. Layers are built
//     again every time the chart's document view is rebuilt
//     (ParaView.createDocumentView(): on a data load, a chart type change,
//     and so on), and the old layers' listeners stayed. After n rebuilds,
//     each notice ran the same handler n+1 times per layer kind, and each
//     run pushed the chart's annotations onto paraState._selectedAnnotations
//     again (duplicates; harmless only because that list is read with
//     includes() and cleared with filter()), and kept every old layer, and
//     everything it pointed to, in memory.
//
// HOW. Two small tools, both returning or keeping the means to stop
// listening, so every listener has an owner that removes it:
//   - listenForPageNotices(): add one listener; returns a stop function.
//     For things with a clear lifetime, such as a dialog (listen when
//     connected, stop when disconnected).
//   - PageNoticeSlots: at most one listener per (owner, slot). Listening
//     again in the same slot replaces the old listener. For things that
//     are rebuilt with no teardown of their own, such as the annotation
//     layers: the new layer replaces the old one's listener. The owner can
//     also pause all its listeners (when its chart leaves the page) and
//     resume them (when it comes back).
//
// Tests: src/tests/unit/common/page_notices.test.ts.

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

/**
 * Page-notice listeners, at most one per (owner, slot).
 *
 * The owner is what the listeners belong to (for the annotation layers, the
 * chart's ParaView); the slot names which listener of the owner's it is (the
 * layer's kind, 'foreground' or 'background'). Owners are held weakly: once
 * an owner is gone and its listeners are paused, nothing here keeps it in
 * memory.
 */
export class PageNoticeSlots<Owner extends object> {
  // Each owner's slots: the handler (kept so a paused slot can resume) and,
  // while listening, the function that stops it
  protected _owners = new WeakMap<Owner, Map<string, { handler: PageNoticeHandler; stop?: () => void }>>();
  // Owners paused now: their slots keep handlers but don't listen, and a
  // slot filled while paused waits for resume() too (a chart can be taken
  // off the page before, or while, its layers are built)
  protected _paused = new WeakSet<Owner>();

  // The target is looked up when listening, not here: an instance is made
  // at module load (annotation_notices.ts), and merely importing a module
  // shouldn't touch `document`, which a page without a DOM doesn't have
  constructor(protected _target?: EventTarget) {}

  /**
   * Listen in this slot, replacing (and stopping) whatever listened there
   * before. If the owner is paused, the handler is kept and starts
   * listening when the owner resumes.
   */
  listen(owner: Owner, slot: string, handler: PageNoticeHandler) {
    let slots = this._owners.get(owner);
    if (!slots) {
      slots = new Map();
      this._owners.set(owner, slots);
    }
    // THE FIX FOR REBUILT LAYERS: the slot's previous listener (an old
    // layer's) stops here, instead of listening forever
    slots.get(slot)?.stop?.();
    slots.set(slot, {
      handler,
      stop: this._paused.has(owner) ? undefined : listenForPageNotices(handler, this._target ?? document),
    });
  }

  /** Stop all the owner's listeners, keeping their handlers for resume(). */
  pause(owner: Owner) {
    this._paused.add(owner);
    for (const entry of this._owners.get(owner)?.values() ?? []) {
      entry.stop?.();
      entry.stop = undefined;
    }
  }

  /** Start the owner's paused listeners again. Listening ones are left alone. */
  resume(owner: Owner) {
    this._paused.delete(owner);
    for (const entry of this._owners.get(owner)?.values() ?? []) {
      entry.stop ??= listenForPageNotices(entry.handler, this._target ?? document);
    }
  }

  /** How many of the owner's slots are listening now (for tests). */
  listeningCount(owner: Owner): number {
    return [...this._owners.get(owner)?.values() ?? []].filter(entry => entry.stop).length;
  }
}
