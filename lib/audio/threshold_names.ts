// THRESHOLDS THAT PLAY THEIR NAMES: a threshold whose line is in Morse code
// (marker.linePattern) also plays it. When is a setting (marker.playName):
//
// - crossing: the reader moves to a point on its other side.
// - better, the default: at each point on the side its author says is better
//   (betterSide()), as the announcements do. It's one of the next two.
// - above, or below: the reader moves to any point on that side, so that
//   silence means the other one. A vertical threshold's are its right and left.
//
// What it plays:
//
// - The first time, its whole name, once any speech is over.
// - After that, only its first letter. It's short, so it plays right after the
//   point's note, without waiting for speech.
// - While the chart plays through its points, only the first letter too, and
//   only on the way in to a side, since the points can be too close together.
//
// The next key press or move stops it. Only our own speech can be waited for:
// a page can't tell when a screen reader is speaking.

import { morseInitial, morseLengths } from '../common/morse';

/** A dot's length, in seconds: 20 words a minute, a common speed */
const DOT = 0.06;
/** A name that takes longer than this many dots, 6 seconds, is only its first letter */
const LONGEST = 100;
const WORD_GAP = 7;
/** How often to check whether speech is over, in milliseconds */
const SPEECH_CHECK = 100;

/** When a threshold plays its name, with the better side worked out (Threshold.playWhen) */
export type PlayWhen = 'crossing' | 'above' | 'below';

export interface NamedThreshold {
  annotID: string;
  name: string;
}

/**
 * Whether going from one value to another reaches a threshold or passes it.
 * Leaving one that the first value is exactly on doesn't count, since
 * reaching it did.
 */
export function isCrossed(threshold: number, from: number, to: number): boolean {
  return from !== threshold && Math.sign(from - threshold) !== Math.sign(to - threshold);
}

/**
 * Whether a threshold plays its name when the reader moves to a value.
 * @param from - The value before it in the same series, if there was one
 * @param isEntering - Only on the way in to a side, not at each value there
 */
export function isPlayed(when: PlayWhen, threshold: number, from: number | undefined, to: number, isEntering = false): boolean {
  if (when === 'crossing') return from !== undefined && isCrossed(threshold, from, to);
  const isOnSide = (value: number) => when === 'above' ? value > threshold : value < threshold;
  return isOnSide(to) && !(isEntering && from !== undefined && isOnSide(from));
}

/** The beeps that spell a threshold's name, in dots; only its first letter if that's asked for, or it's too long */
function beepsOf(name: string, isInitial: boolean): number[] {
  const whole = isInitial ? [] : morseLengths(name);
  const isTooLong = whole.reduce((total, each) => total + each, 0) > LONGEST;
  return whole.length && !isTooLong ? whole : morseLengths(morseInitial(name));
}

export class ThresholdNames {
  protected _heard = new Set<string>();
  /** Goes up whenever what's playing, or waiting to, is stopped */
  protected _run = 0;
  protected _stopBeeps?: () => void;

  /**
   * @param _play - Plays beeps and silences of these lengths, in seconds, and returns a function that stops them
   * @param _isSpeaking - Whether the chart is speaking
   */
  constructor(protected _play: (lengths: number[]) => () => void, protected _isSpeaking: () => boolean) {}

  stop() {
    this._run++;
    this._stopBeeps?.();
    this._stopBeeps = undefined;
  }

  /** The reader has moved to a point where these thresholds play. `note` is over when the point's note is. */
  async reached(thresholds: readonly NamedThreshold[], note: Promise<void>): Promise<void> {
    this.stop();
    if (!thresholds.length) return;
    const run = this._run;
    await note;
    if (thresholds.some(({ annotID }) => !this._heard.has(annotID))) {
      while (run === this._run && this._isSpeaking()) {
        await new Promise(resolve => setTimeout(resolve, SPEECH_CHECK));
      }
    }
    if (run !== this._run) return;
    this._playNames(thresholds.map(({ annotID, name }) => beepsOf(name, this._heard.has(annotID))));
    thresholds.forEach(({ annotID }) => this._heard.add(annotID));
  }

  /** The chart has come to a point where these thresholds play, while playing through its points */
  passed(thresholds: readonly NamedThreshold[]) {
    if (!thresholds.length) return;
    this.stop();
    this._playNames(thresholds.map(({ name }) => beepsOf(name, true)));
  }

  protected _playNames(names: number[][]) {
    const beeps = names.filter(name => name.length).flatMap((name, i) => i ? [WORD_GAP, ...name] : name);
    if (beeps.length) this._stopBeeps = this._play(beeps.map(length => length * DOT));
  }
}
