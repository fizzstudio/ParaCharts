// READER PRESENCE: self-voicing speaks only to a reader who's there. A page
// reloading in a background window announced "Self-voicing enabled" (Doug,
// 2026-12-18); a chart the reader isn't in shouldn't talk either. So speech
// is dropped, not held, unless the window has focus and the focus is in the
// chart (the <para-chart> element: the chart, its caption, its Control
// Panel) or the pointer is over it. Dropped as screen readers do: speech
// held until the reader comes back would be out of date. Speech already
// playing when the reader leaves isn't stopped, as screen readers finish
// what they're saying (Doug, 2026-12-18). The aria-live region is left
// alone: screen readers make their own choices about what to read.

/**
 * What self-voicing says when it's switched on or off (`isEnabled` is the new
 * state), as a path in the language files, or null for nothing. Said only when the reader switches it (the
 * Control Panel, the keyboard shortcut, the API, or the Tour Guide), not when
 * the preference manager does (`isProgrammatic`): saved preferences applied
 * after the chart has rendered (on a reload, when the manifest loads), Reset,
 * or an import. Decided by where the change came from, not by timing. The
 * Tour Guide switches self-voicing as a programmatic update too (so it isn't
 * saved), so a change while the Tour Guide is on is still said.
 */
export function voicingSwitchMessage(isEnabled: boolean, isTourGuideEnabled: boolean,
  isProgrammatic: boolean): string | null {
  if (isProgrammatic && !isTourGuideEnabled) return null;
  const what = isTourGuideEnabled ? 'tour_guide' : 'self_voicing';
  return `messages.${what}_${isEnabled ? 'on' : 'off'}`;
}

/**
 * Whether the focused element is `chart` or inside it, following focus into
 * shadow roots (the chart may itself be inside another component's shadow
 * root, where the document's activeElement is that component)
 */
export function focusIsIn(chart: Element, doc: Document): boolean {
  let active: Element | null = doc.activeElement;
  while (active) {
    if (active === chart || chart.contains(active)) return true;
    active = active.shadowRoot?.activeElement ?? null;
  }
  return false;
}

/**
 * The <para-chart> element `from` is in, crossing shadow roots outward;
 * null if it isn't in one
 */
export function chartOf(from: Element): Element | null {
  let node: Node | null = from;
  while (node) {
    if (node instanceof Element && node.localName === 'para-chart') return node;
    node = node.parentNode ?? (node instanceof ShadowRoot ? node.host : null);
  }
  return null;
}

/**
 * Whether the pointer is over `chart` (`:hover` on a shadow host includes
 * its shadow root's contents)
 */
export function pointerIsOver(chart: Element): boolean {
  return chart.matches(':hover');
}

/**
 * Whether the reader is at this chart: its window has focus, and the chart
 * has focus or the pointer is over it (hovering doesn't move focus, and a
 * mouse reader who hasn't clicked into the chart should still hear what
 * hovering says: Doug, 2026-12-18). A component not in a chart (as in a
 * test) counts as there.
 */
export function readerIsAt(from: Element, doc: Document = from.ownerDocument,
  isOver: (chart: Element) => boolean = pointerIsOver): boolean {
  const chart = chartOf(from);
  if (!chart) return true;
  return doc.hasFocus() && (focusIsIn(chart, doc) || isOver(chart));
}
