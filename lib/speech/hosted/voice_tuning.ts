// VOICE TUNING: temporary settings for trying out how the downloaded voices
// sound (Doug, 2026-12-18). Development builds only: the controls are in the
// Voice Options dialog under "Voice testing (dev)", and never shown to
// readers. Not config settings, so they're never in a manifest or saved
// preferences; they last until the page reloads. Once the best values are
// known, they become constants (as JOIN_GAP has).
//
// Tried and removed: new speech taking over from old at a word boundary,
// instead of the old stopping at once (no noticeable difference, Doug,
// 2026-12-18).

import { JOIN_GAP } from './first_chunk';

/** The settings and their defaults */
export interface VoiceTuning {
  /**
   * Silence kept where a sentence was cut into pieces, in milliseconds
   * (first_chunk.ts, seamTrim())
   */
  joinGapMs: number;
}

export const voiceTuning: VoiceTuning = {
  joinGapMs: JOIN_GAP * 1000,
};
