// SPEECH PROVIDER: the browser's Web Speech API as a SpeechProvider, and the
// default provider. It delegates almost directly to window.speechSynthesis,
// and owns utterance construction, the UTTERANCE GC FIX, and the token-length
// rules for boundary events.

import type {
  SpeechProvider, SpeechVoice, SpeakOptions, SpeechHandlers, SpeechHandle, SpeechBoundary,
} from './types';

// UTTERANCE GC FIX: strong references to
// every utterance from speak() until it ends. Chrome can garbage-collect a
// SpeechSynthesisUtterance that nothing references while it is still
// speaking; its event handlers then stop firing (no more 'boundary', so
// phrase and word highlights freeze) although the audio continues. Suspected
// cause of the intermittent "word highlight stops midway" problem; see
// _ignore/ai/claude/word-highlight-stops-midway-report.md.
// Module-level, so it outlives any Voicing instance (a Voicing is replaced if
// the aria-live region reconnects; see AriaLive.connectedCallback).
const liveUtterances = new Set<SpeechSynthesisUtterance>();
// Safety cap in case an engine never fires 'end'/'error' for some utterance
const MAX_LIVE_UTTERANCES = 50;

function retainUtterance(utterance: SpeechSynthesisUtterance) {
  liveUtterances.add(utterance);
  // addEventListener, not onend/onerror, which carry the caller's handlers
  const release = () => liveUtterances.delete(utterance);
  utterance.addEventListener('end', release);
  utterance.addEventListener('error', release);
  if (liveUtterances.size > MAX_LIVE_UTTERANCES) {
    // Sets iterate in insertion order, so this drops the oldest
    liveUtterances.delete(liveUtterances.values().next().value!);
  }
}

/**
 * WORD HIGHLIGHT: length, in characters of `text`, of the token a boundary
 * event refers to. (Voicing caps it at the end of the current phrase.)
 *
 * A "token" is not always one word. Speech engines normalize text before
 * speaking it, and can treat several words as one unit. Example, observed in
 * Chrome on macOS for "over time from 2005 to 2018.":
 *
 *   word 10 4  "from"
 *   word 15 12 "2005 to 2018"   <- one event for the whole year range
 *   word 27 1  "."
 *
 * There is no event for "to" or "2018", so the range must be highlighted as
 * a single unit while it is spoken (which matches what the listener hears).
 *
 * So `charLength` is trusted as the token length when it is plausible:
 * - Engines that report the real token length (Chrome, per the log above):
 *   use it.
 * - MDN describes charLength as the characters *left to be spoken*, and some
 *   engines may report it that way. That value equals the rest of the
 *   utterance (`text.length - charIndex`), so when charLength reaches the end
 *   of `text`, it is ignored. (For the last word of an utterance both readings
 *   give the same answer, so nothing is lost.)
 * - Engines that omit charLength or report 0 (Safari and Firefox are
 *   unreliable): fall back to the run of non-space characters at charIndex.
 *   A merged token like the range above can't be detected this way; only its
 *   first word is marked.
 */
export function boundaryTokenLength(text: string, charIndex: number, charLength: number | undefined): number {
  const runLength = text.slice(charIndex).match(/^\S+/)?.[0].length ?? 0;
  const remaining = text.length - charIndex;
  const isTokenLength = !!charLength && charLength < remaining;
  return isTokenLength ? charLength! : runLength;
}

/**
 * Web Speech as a SpeechProvider. Each speak() builds one
 * SpeechSynthesisUtterance and returns it as the handle. Utterances queue,
 * as speechSynthesis does.
 */
export class WebSpeechProvider implements SpeechProvider {
  readonly id = 'webspeech';

  // Read window.speechSynthesis on every use rather than caching it, so
  // tests can install and remove a stub
  protected get _synth(): SpeechSynthesis | undefined {
    return typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  }

  get isSupported(): boolean {
    return !!this._synth;
  }

  /** Native voices: SpeechSynthesisVoice already has SpeechVoice's fields. */
  voices(): readonly SpeechVoice[] {
    return this._synth?.getVoices() ?? [];
  }

  onVoicesChanged(listener: () => void) {
    this._synth?.addEventListener('voiceschanged', listener);
  }

  speak(text: string, options: SpeakOptions, handlers: SpeechHandlers): SpeechHandle | null {
    const synth = this._synth;
    if (!synth) return null;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = options.rate;
    utterance.lang = options.lang;
    utterance.pitch = options.pitch;
    utterance.volume = options.volume;
    // Only a native voice can be assigned; a voice from another provider is
    // ignored (the engine then chooses)
    if (options.voice && (options.voice.provider ?? this.id) === this.id) {
      utterance.voice = options.voice as SpeechSynthesisVoice;
    }
    const { onStart, onBoundary, onEnd, onError } = handlers;
    if (onStart) utterance.onstart = () => onStart();
    if (onBoundary) {
      utterance.onboundary = (event: SpeechSynthesisEvent) => {
        onBoundary({
          kind: event.name === 'sentence' ? 'sentence' : 'word',
          start: event.charIndex,
          length: boundaryTokenLength(text, event.charIndex, event.charLength),
        } satisfies SpeechBoundary);
      };
    }
    if (onEnd) utterance.onend = () => onEnd();
    if (onError) utterance.onerror = (event: SpeechSynthesisErrorEvent) => onError(event.error);
    // UTTERANCE GC FIX: keep it alive until it ends
    retainUtterance(utterance);
    synth.speak(utterance);
    return utterance;
  }

  cancel() {
    this._synth?.cancel();
    // UTTERANCE GC FIX: cancel() drops every queued and speaking utterance,
    // and engines don't reliably fire 'end' for them, so release them all
    liveUtterances.clear();
  }

  pause() {
    this._synth?.pause();
  }

  resume() {
    this._synth?.resume();
  }

  get speaking(): boolean {
    return !!this._synth?.speaking;
  }

  get paused(): boolean {
    return !!this._synth?.paused;
  }
}

/** The page-wide Web Speech provider; speechSynthesis is page-wide too. */
export const webSpeechProvider = new WebSpeechProvider();
