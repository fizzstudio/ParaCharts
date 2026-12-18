// VOICE TUNING: temporary settings for trying out how the downloaded voices
// join and hand over speech (Doug, 2026-12-18). Development builds only: the
// controls are in the Voice Options dialog under "Voice testing (dev)", and
// never shown to readers. Not config settings, so they're never in a
// manifest or saved preferences; they last until the page reloads. Once the
// best values are known, they become constants and this module goes.

import { JOIN_GAP } from './first_chunk';

/** The settings and their defaults */
export interface VoiceTuning {
  /**
   * Silence kept where a sentence was cut into pieces, in milliseconds
   * (first_chunk.ts, seamTrim()): about a word gap
   */
  joinGapMs: number;
  /**
   * New speech takes over at a word boundary: when speech is replaced (say,
   * arrowing to the next point), the old speech keeps playing until the new
   * is ready, then stops between two words, and the new starts there. It
   * never runs more than HANDOVER_CAP_MS past the replacement. Off: the old
   * speech stops at once, as screen readers do.
   */
  handover: boolean;
}

/** The longest old speech may keep playing once it's replaced, in milliseconds */
export const HANDOVER_CAP_MS = 500;

export const voiceTuning: VoiceTuning = {
  joinGapMs: JOIN_GAP * 1000,
  handover: false,
};
