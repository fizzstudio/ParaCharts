// VOICE TIMING (voice_timing.ts): the switch, and the lines it logs
import { describe, it, expect, afterEach } from 'vitest';
import {
  isVoiceTimingOn, setVoiceTiming, sentenceTimingLine, firstAudioLine, joinTimingLine,
} from '../../../../lib/speech/hosted/voice_timing';

describe('voice timing', () => {
  afterEach(() => setVoiceTiming(false));

  it('is off until switched on', () => {
    expect(isVoiceTimingOn()).toBe(false);
    setVoiceTiming(true);
    expect(isVoiceTimingOn()).toBe(true);
  });

  it('gives a sentence its stages, what it waited, and the model speed', () => {
    const line = sentenceTimingLine(0, 3, 120, 1500.4,
      { g2pMs: 20, modelMs: 1300, wordsMs: 5, phonemes: 110, audioSec: 10 });
    expect(line).toBe('[voice timing] sentence 1/3: 120 chars, 110 phonemes, 10.0 s of audio; '
      + 'ready 1500 ms after it was requested (waited 175 ms, G2P 20 ms, model 1300 ms, '
      + 'word timing 5 ms); model 0.130 s per second of audio');
  });

  it('never reports a negative wait', () => {
    expect(sentenceTimingLine(1, 2, 10, 50, { g2pMs: 30, modelMs: 30, wordsMs: 1, phonemes: 8, audioSec: 0 }))
      .toContain('waited 0 ms');
  });

  it('gives the time to first audio', () => {
    expect(firstAudioLine(412.6, 1, 40))
      .toBe('[voice timing] first sound 413 ms after speak() (1 sentence, the first 40 chars)');
    expect(firstAudioLine(1300, 4, 120)).toContain('(4 sentences, the first 120 chars)');
  });

  it('formats the trim line', () => {
    expect(joinTimingLine(0, 4, [0.1, 0.4], { start: 0, duration: 3.7 }))
      .toBe('[voice timing] piece 1 trim: silence 100 ms at the start, 400 ms at the end; '
        + 'trimmed 0 ms from the start, 300 ms from the end, so 100 ms and 100 ms of silence play');
  });
});
