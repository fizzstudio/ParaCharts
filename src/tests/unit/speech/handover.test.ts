// HANDOVER (handover.ts): when new speech replaces old, the old stops between
// two words: as soon as the new is ready, and never more than a cap past the
// replacement
import { describe, it, expect } from 'vitest';
import { handoverStop, handoverCut } from '../../../../lib/speech/hosted/handover';

// Word boundaries of the old speech, on the audio clock
const boundaries = [10.1, 10.3, 10.45, 10.7, 11.2];

describe('handing over to new speech', () => {
  it('plans to stop the old speech at the last boundary within the cap', () => {
    expect(handoverStop(10, boundaries, 0.5)).toBe(10.45);
  });

  it('stops at once if no boundary comes within the cap, rather than mid-word', () => {
    expect(handoverStop(10.8, boundaries, 0.3)).toBe(10.8);
    expect(handoverStop(10, [], 0.5)).toBe(10);
  });

  it('starts the new speech at the first boundary once it is ready', () => {
    expect(handoverCut(10.2, boundaries, 10.45)).toBe(10.3);
  });

  it('starts at the planned stop if no boundary comes before it', () => {
    expect(handoverCut(10.31, [10.3, 10.45], 10.45)).toBe(10.45);
    expect(handoverCut(10.31, [10.3], 10.4)).toBe(10.4);
  });

  it('starts as soon as it is ready if the old speech has already stopped', () => {
    expect(handoverCut(10.6, boundaries, 10.45)).toBe(10.6);
  });
});
