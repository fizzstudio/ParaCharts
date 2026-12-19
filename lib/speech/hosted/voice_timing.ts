// VOICE TIMING: measuring the downloaded voices' speed, kept in the code so
// it can be done again without temporary logging (Doug, 2026-12-06: not as
// commented-out logs). Off unless switched on with paraVoices.timing() in the
// browser console, which only development builds have (voices.ts).
//
// The worker reports each sentence's stage times with its result
// (SynthResult.timing, always: a few numbers); the provider adds what only it
// can see, and logs a line per sentence and the time to first audio while
// this is on.
//
// The formatting is pure, so it's unit-tested.

/** One sentence's stage times, measured in the worker */
export interface SynthTiming {
  /** Text to phonemes (G2P), including any dictionary loading it waited for */
  g2pMs: number;
  /** The model run */
  modelMs: number;
  /** Working out each word's place in the audio */
  wordsMs: number;
  /** Phonemes sent to the model */
  phonemes: number;
  /** Seconds of audio made */
  audioSec: number;
}

let isOn = false;

/** Whether timing is being logged */
export function isVoiceTimingOn(): boolean {
  return isOn;
}

/** Switch timing logs on or off */
export function setVoiceTiming(on: boolean): void {
  isOn = on;
}

const ms = (n: number) => `${Math.round(n)} ms`;

/**
 * A sentence's timing line. `roundTripMs` is from the provider's request to
 * the result; what the worker's stages don't account for is time the request
 * waited (behind another sentence's model run, which the worker can't see,
 * since it takes no messages while the model runs) plus messaging.
 */
export function sentenceTimingLine(index: number, count: number, chars: number,
  roundTripMs: number, t: SynthTiming): string {
  const work = t.g2pMs + t.modelMs + t.wordsMs;
  const perSecond = t.audioSec > 0 ? (t.modelMs / 1000 / t.audioSec).toFixed(3) : '-';
  return `[voice timing] sentence ${index + 1}/${count}: ${chars} chars, ${t.phonemes} phonemes, `
    + `${t.audioSec.toFixed(1)} s of audio; ready ${ms(roundTripMs)} after it was requested `
    + `(waited ${ms(Math.max(0, roundTripMs - work))}, G2P ${ms(t.g2pMs)}, model ${ms(t.modelMs)}, `
    + `word timing ${ms(t.wordsMs)}); model ${perSecond} s per second of audio`;
}

/**
 * The utterance's line, once its first audio is scheduled: when its first
 * sound is heard (after the silence kept before it)
 */
export function firstAudioLine(firstAudioMs: number, sentences: number, firstChars: number): string {
  return `[voice timing] first sound ${ms(firstAudioMs)} after speak() `
    + `(${sentences} sentence${sentences === 1 ? '' : 's'}, the first ${firstChars} chars)`;
}

/**
 * A piece's trim line, where a sentence was cut or a reading starts: the
 * silence measured at each end of its audio, and how much of it was trimmed
 * and played
 */
export function joinTimingLine(index: number, audioSec: number, silence: readonly [number, number],
  play: { start: number; duration: number }): string {
  const cut = audioSec - play.start - play.duration;
  return `[voice timing] piece ${index + 1} trim: silence ${ms(silence[0] * 1000)} at the start, `
    + `${ms(silence[1] * 1000)} at the end; `
    + `trimmed ${ms(play.start * 1000)} from the start, ${ms(cut * 1000)} from the end, `
    + `so ${ms(Math.max(0, silence[0] - play.start) * 1000)} and ${ms(Math.max(0, silence[1] - cut) * 1000)} of silence play`;
}
