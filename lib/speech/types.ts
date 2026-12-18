// SPEECH PROVIDER: the generic speech contract shared by every speech
// provider. Application-agnostic: nothing here knows about charts, captions,
// phrasecodes or ParaAPI actions; ParaCharts' adapter is Voicing
// (lib/components/aria_live/voicing.ts).

/**
 * A voice from any provider.
 *
 * The field names follow SpeechSynthesisVoice, so a native Web Speech voice
 * already is a SpeechVoice and the voice policy code (voices.ts) works on
 * either. Other providers create their own objects with the same fields.
 */
export interface SpeechVoice {
  /**
   * Stable identifier, saved as the user's preference. Web Speech: the
   * native voiceURI, unchanged, so existing saved preferences stay valid.
   * Other providers: 'fizz-speech:<provider>/<voice>', which no native
   * voiceURI uses.
   */
  readonly voiceURI: string;
  readonly name: string;
  /** BCP 47 language tag */
  readonly lang: string;
  /** True if synthesis happens on this device */
  readonly localService: boolean;
  /** True if this is the provider's default voice */
  readonly default: boolean;
  /** Provider id. Absent means Web Speech, so native voices need no wrapper. */
  readonly provider?: string;
}

/**
 * Settings for one utterance, with Web Speech's meanings: rate and pitch are
 * multipliers (1 is normal), volume runs from 0 to 1. A provider may clamp
 * them to what it supports.
 */
export interface SpeakOptions {
  /** null leaves the choice to the engine */
  voice: SpeechVoice | null;
  /** BCP 47 language tag of the text */
  lang: string;
  rate: number;
  pitch: number;
  volume: number;
}

/**
 * A range of the utterance text that playback has reached. Offsets are
 * UTF-16 code units into the text passed to speak(), as JavaScript strings
 * and DOM ranges use. A range can span several written words: macOS speaks
 * "2005 to 2018" as one 12-character token.
 */
export interface SpeechBoundary {
  kind: 'word' | 'sentence';
  start: number;
  /** Length of the spoken token, already corrected for engine quirks */
  length: number;
}

/**
 * Callbacks for one utterance. They describe audible playback (as Web Speech
 * events do), not synthesis.
 */
export interface SpeechHandlers {
  /** Audible playback began */
  onStart?(): void;
  onBoundary?(boundary: SpeechBoundary): void;
  onEnd?(): void;
  /** `error` is the engine's error code, e.g. 'interrupted' */
  onError?(error: string): void;
}

/** Identifies one utterance; compare by identity. */
export type SpeechHandle = object;

/**
 * A speech engine. Voicing uses one at a time, and stops any speech before
 * starting more, so a provider may either queue utterances (Web Speech does)
 * or replace the current one (Paradee does).
 *
 * Each utterance ends with exactly one of onEnd or onError, as in Web Speech:
 * a cancelled one gets onError('interrupted') or onError('canceled'), though
 * not every Web Speech engine reports it (Voicing allows for that).
 */
export interface SpeechProvider {
  /** Short, unique id, e.g. 'webspeech'; matches SpeechVoice.provider */
  readonly id: string;
  /** False if the browser lacks what the provider needs */
  readonly isSupported: boolean;
  /** Every voice the provider reports. Eligibility filtering is voices.ts' job. */
  voices(): readonly SpeechVoice[];
  /** Called when the voice list changes. */
  onVoicesChanged(listener: () => void): void;
  /** Speak `text`. Returns null if nothing was spoken (unsupported). */
  speak(text: string, options: SpeakOptions, handlers: SpeechHandlers): SpeechHandle | null;
  /** Stop the current utterance and drop any queued ones */
  cancel(): void;
  /**
   * Like cancel(), but the audio may keep playing briefly, for the next
   * speak() to take over from at a word boundary (hosted/handover.ts). The
   * utterance ends ('interrupted' or 'canceled') at once, as with cancel().
   * Optional, and being tried out: where it's missing, callers cancel().
   */
  handOver?(): void;
  pause(): void;
  resume(): void;
  /** True from speak() until the utterance ends, including while paused */
  readonly speaking: boolean;
  readonly paused: boolean;
  /**
   * Release what the provider holds (workers, audio contexts) once it's no
   * longer used, e.g. when another downloaded-voice offer replaces it. It
   * isn't used afterward. Optional: Web Speech has nothing to release.
   */
  dispose?(): void;
}
