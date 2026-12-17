import { type Announcement } from '../../state';
import { type HighlightReaderBridge } from './highlightreaderbridge';

/**
 * Hands an announcement to the aria-live region's screen reader bridge.
 *
 * This is a separate function, rather than code in `AriaLive.willUpdate()`,
 * so it can be unit-tested without building the component.
 *
 * The bridge is created in `AriaLive.firstUpdated()`, after the region's
 * first render, but `willUpdate()` runs before that render. An announcement
 * made while the chart is loading (for example, a saved preference turning
 * Dyslexia mode back on) reaches `willUpdate()` before the bridge exists.
 * Calling the bridge then threw, and because the throw happened inside the
 * first update, `firstUpdated()` never ran and every later update threw too.
 * So with no bridge yet this returns false, and `AriaLive.firstUpdated()`
 * delivers the announcement once it has made the bridge.
 *
 * @param bridge - The region's bridge, or undefined before its first render
 * @param announcement - The announcement to deliver
 * @returns false if there was no bridge to deliver to; true otherwise,
 *   including when the announcement had nothing for the screen reader
 */
export function deliverAnnouncement(
  bridge: Pick<HighlightReaderBridge, 'clear' | 'renderHighlights'> | undefined,
  announcement: Announcement
): boolean {
  // Empty text, or a self-voicing-only announcement ('sv'), has nothing for
  // the screen reader
  const target = announcement.target;
  const sendToSR = target === 'all' || target === 'sr' || target === 'voice';
  if (!announcement.text || !sendToSR) {
    return true;
  }
  if (!bridge) {
    return false;
  }
  if (announcement.clear) {
    bridge.clear();
  }
  bridge.renderHighlights(announcement.text, announcement.highlights);
  return true;
}
