/**
 * Tests for deliverAnnouncement(), which AriaLive uses to hand announcements
 * to its screen reader bridge. An announcement made while the chart loads
 * (a saved Dyslexia mode turned back on) used to arrive before the bridge
 * existed and throw "Cannot read properties of undefined (reading
 * 'renderHighlights')".
 */
import { describe, it, expect, vi } from 'vitest';
import { deliverAnnouncement } from '../../../lib/components/aria_live/deliver_announcement';
import { type Announcement } from '../../../lib/state';

function announcement(overrides: Partial<Announcement> = {}): Announcement {
  return { text: 'Dyslexia mode enabled', html: '', highlights: [], startFrom: 0, target: 'all', ...overrides };
}

function fakeBridge() {
  return { clear: vi.fn(), renderHighlights: vi.fn() };
}

describe('deliverAnnouncement', () => {
  it('returns false, without throwing, when there is no bridge yet', () => {
    expect(deliverAnnouncement(undefined, announcement())).toBe(false);
  });

  it('delivers the held announcement once the bridge exists', () => {
    const held = announcement();
    expect(deliverAnnouncement(undefined, held)).toBe(false);
    const bridge = fakeBridge();
    expect(deliverAnnouncement(bridge, held)).toBe(true);
    expect(bridge.renderHighlights).toHaveBeenCalledWith('Dyslexia mode enabled', []);
  });

  it('clears the region first when the announcement asks to', () => {
    const bridge = fakeBridge();
    deliverAnnouncement(bridge, announcement({ clear: true }));
    expect(bridge.clear).toHaveBeenCalledOnce();
    expect(bridge.clear.mock.invocationCallOrder[0])
      .toBeLessThan(bridge.renderHighlights.mock.invocationCallOrder[0]);
  });

  it('does not clear when the announcement does not ask to', () => {
    const bridge = fakeBridge();
    deliverAnnouncement(bridge, announcement());
    expect(bridge.clear).not.toHaveBeenCalled();
  });

  it.each(['all', 'sr', 'voice'] as const)('sends target "%s" to the screen reader', (target) => {
    const bridge = fakeBridge();
    deliverAnnouncement(bridge, announcement({ target }));
    expect(bridge.renderHighlights).toHaveBeenCalledOnce();
  });

  it.each(['sv', 'explorationbar'] as const)('does not send target "%s" to the screen reader', (target) => {
    const bridge = fakeBridge();
    expect(deliverAnnouncement(bridge, announcement({ target }))).toBe(true);
    expect(bridge.renderHighlights).not.toHaveBeenCalled();
  });

  it('ignores empty text, with or without a bridge', () => {
    const bridge = fakeBridge();
    expect(deliverAnnouncement(bridge, announcement({ text: '' }))).toBe(true);
    expect(deliverAnnouncement(undefined, announcement({ text: '' }))).toBe(true);
    expect(bridge.renderHighlights).not.toHaveBeenCalled();
  });
});
