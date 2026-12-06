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

export interface SpeakOptions {
  /** null leaves the choice to the engine */
  voice: SpeechVoice | null;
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

export interface SpeechProvider {
  readonly id: string;
  readonly isSupported: boolean;
  /** Every voice the provider reports. Eligibility filtering is voices.ts' job. */
  voices(): readonly SpeechVoice[];
  /** Called when the voice list changes. */
  onVoicesChanged(listener: () => void): void;
  /** Speak `text`. Returns null if nothing was spoken (unsupported). */
  speak(text: string, options: SpeakOptions, handlers: SpeechHandlers): SpeechHandle | null;
  cancel(): void;
  pause(): void;
  resume(): void;
  readonly speaking: boolean;
  readonly paused: boolean;
}
