import { Highlight } from '@fizz/chartsignal-internal';
import { Logger, getLogger } from '@fizz/logger';
import { ParaState } from '../../state';
// VOICE SELECTION
import { resolveVoice, voiceInventory, type VoiceResolution } from './voices';
// SPEECH PROVIDER: Voicing speaks through a SpeechProvider. It is the
// ParaCharts adapter: it turns the provider's generic boundary and end events
// into landmark and word notices.
import type { SpeechProvider, SpeechHandlers, SpeechHandle, SpeechBoundary } from '../../speech/types';
import { webSpeechProvider } from '../../speech/web_speech_provider';
// HOSTED VOICES: downloaded voices, when offered and switched on
import { hostedVoices } from '../../speech/hosted_voice';
import { voiceTuning } from '../../speech/hosted/voice_tuning';

// WORD HIGHLIGHT: payload of the 'wordStart' notice. `offset` is relative to
// the phrase's own text (not the whole message), so it can be applied inside
// the matching caption span regardless of any text between spans.
export interface WordHighlight {
  phrasecode: string;
  offset: number;
  length: number;
}

export class Voicing {
  // LANGUAGE OPTIONS: an explicitly set speech language; otherwise speech
  // follows the description language (ParaState.languages.speechLocale)
  protected _lang: string | null = null;
  protected _rate: number = 1.0;
  protected _volume: number = 1.0;
  protected _pitch: number = 1.0;
  // SPEECH PROVIDER: identifies the latest utterance (compared by identity)
  protected _utterance: SpeechHandle | null = null;
  protected _highlightIndex: number | null = null;
  protected _speakingCount = 0;
  // VOICE SELECTION (preview start/stop): called once when the current preview
  // ends for any reason (finished, stopped, or replaced by other speech)
  protected _onPreviewEnd: (() => void) | null = null;
  private log: Logger = getLogger("Voicing");
  // HOSTED VOICES: the provider the latest utterance went to. With
  // downloaded voices on, that may not be _speech, so stop, pause and resume
  // go to this one (null: nothing spoken yet, so _speech).
  protected _active: SpeechProvider | null = null;

  // SPEECH PROVIDER: the provider is a parameter so tests can pass a mock;
  // ParaCharts always uses the default, page-wide Web Speech provider
  constructor(protected _paraState: ParaState,
    protected _speech: SpeechProvider = webSpeechProvider) {
    if (!this._speech.isSupported) {
      this.log.warn('Speech Synthesis unsupported');
    }
    // VOICE SELECTION: start voice discovery now, so the (often asynchronous)
    // voice list is likely ready by the first utterance
    // (reading .voices registers the single page-wide listener; see voices.ts)
    void voiceInventory.voices;
  }

  get highlightIndex(): number | null {
    return this._highlightIndex;
  }

  get isSpeaking(): boolean {
    return this._speakingCount > 0;
  }

  /**
   * Speak a whole message, stopping any speech first. `highlights` are the
   * message's phrases: as speech reaches each one, Voicing posts
   * landmarkStart for it, and wordStart for each word inside it. Resolves
   * when the speech ends or is interrupted, or at once if nothing was
   * spoken.
   */
  speak(msg: string, highlights: Highlight[]): Promise<void> {
    if (this._speech.isSupported) {
      this.shutUp(this._canHandOver());
      // WORD HIGHLIGHT: landmarkStart is now posted only when the phrase index
      // changes, so reset it; otherwise a new message starting on the same
      // index as the last one would never post its first landmarkStart
      this._highlightIndex = null;

      // Get the index of the highlight containing the word
      const getHighlightIndex = (wordIndex: number) =>
        highlights.findIndex(hl => wordIndex >= hl.start && wordIndex < hl.end);

      // SPEECH PROVIDER: the handlers are built before speaking and passed to
      // speakText(). They read the provider's generic boundary
      // (start/length/kind).
      let resolveEnd!: () => void;
      const prom = new Promise<void>(resolve => resolveEnd = resolve);
      // STUCK SPEAKING FIX: an utterance can finish with either onEnd or
      // onError, and must stop counting as speaking exactly once. Stopped or
      // replaced speech ends with an 'interrupted' error, not 'end' (Chrome's
      // voices, e.g. Samantha, do this). If only onEnd counted, isSpeaking
      // would stay true for the session (blocking Tour Guide caption hover,
      // caption.ts) and the returned promise would never resolve (blocking
      // self-voiced live updates, paraapi.ts).
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        this._speakingCount--;
        resolveEnd();
      };
      const handlers: SpeechHandlers = {
        onBoundary: (boundary: SpeechBoundary) => {
          const highlightIndex = getHighlightIndex(boundary.start);
          if (highlightIndex === -1) {
            this._highlightIndex = null;
            return;
          }
          const highlight = highlights[highlightIndex];
          // WORD HIGHLIGHT: boundaries now fire per word, so only post
          // landmarkStart when the phrase changes. Previously it was re-posted on
          // every boundary, re-running the phrase's ParaAPI action for each word.
          if (highlightIndex !== this._highlightIndex) {
            this._highlightIndex = highlightIndex;
            this._paraState.postNotice('landmarkStart', highlight);
          }
          // WORD HIGHLIGHT: post the word being spoken, relative to its phrase
          if (boundary.kind === 'word') {
            this._paraState.postNotice('wordStart', {
              phrasecode: highlight.phrasecode,
              offset: boundary.start - highlight.start,
              // Cap at the phrase end: msg holds the whole message, and a merged
              // token (e.g. "2005 to 2018") must not run into the next phrase
              length: this._capLength(boundary, highlight.end - boundary.start),
            } satisfies WordHighlight);
          }
        },
        onEnd: () => {
          // WORD HIGHLIGHT: clear the word mark when speech finishes
          this._paraState.postNotice('wordEnd', null);
          this._paraState.postNotice('landmarkEnd', null);
          settle();
        },
        // STUCK SPEAKING FIX: an error (usually 'interrupted', when shutUp()
        // or the next speak() cancels this utterance) also ends the speech.
        // Deliberately posts no wordEnd/landmarkEnd: the error can arrive
        // after the next message has started, and those notices would clear
        // the new phrase's highlight. shutUp() already posts wordEnd.
        onError: () => settle(),
      };

      // VOICE SELECTION: speakText() refuses to speak when only an implicit
      // remote voice is available; don't count it as speaking or wait on an
      // 'end' event that will never fire
      if (!this.speakText(msg, handlers)) {
        return Promise.resolve();
      }
      this._speakingCount++;
      return prom;
    }
    return Promise.resolve();
  }

  // VOICE SELECTION: now returns whether speech was started
  // SPEECH PROVIDER: takes the utterance's handlers (none by default)
  speakText(text: string, handlers: SpeechHandlers = {}): boolean {
    // VOICE SELECTION (preview start/stop): any new utterance replaces a
    // running preview, so report the preview as ended. Needed because engines
    // don't reliably fire 'end' or 'error' on a cancelled utterance.
    this._endPreview();
    // VOICE SELECTION: use the saved voice for this language, or a local
    // System default. Previously no voice was set, so the browser chose one,
    // possibly a remote (online) voice. Rate, pitch and volume are unchanged.
    const { voice, canSpeak } = this.voiceResolution;
    if (!canSpeak) {
      // No local voice and no explicit remote choice: don't fall back to a
      // remote voice silently (the Voice Settings dialog explains why)
      return false;
    }
    // HOSTED VOICES: while downloaded voices are on, the voice list holds
    // them (voices.ts), so the resolved voice is one of them: speak it
    // through their provider, with any tuning the page gave times our pitch
    // and rate. Otherwise speak through the default provider.
    const hosted = hostedVoices.provider;
    const speech = hosted && voice?.provider === hosted.id ? hosted : this._speech;
    const tuning = speech === hosted && voice ? hostedVoices.tuning(voice) : {};
    // Before speaking, so the other provider is already quiet
    this._switchTo(speech);
    // SPEECH PROVIDER: the provider builds the utterance, applies the voice
    // and settings, and keeps it alive until it ends (UTTERANCE GC FIX)
    // `this.lang`, the getter, not `_lang`: it follows the language settings
    const utterance = speech.speak(text, {
      voice, lang: this.lang, rate: this._rate * (tuning.rate ?? 1),
      pitch: this._pitch * (tuning.pitch ?? 1), volume: this._volume,
    }, handlers);
    if (!utterance) return false;
    this._utterance = utterance;
    return true;
  }

  /** VOICE SELECTION: the voice the next utterance will use, and why. */
  get voiceResolution(): VoiceResolution {
    // The same language speak() passes, so the voice shown is the one used
    return resolveVoice(this.lang);
  }

  /**
   * VOICE SELECTION: speak a voice preview with the current voice and speech
   * settings. Cancels anything already speaking (including a previous
   * preview) instead of queueing. Posts no notices, so it doesn't affect
   * highlights or navigation; the next normal utterance cancels it in turn.
   *
   * VOICE SELECTION (preview start/stop): `onEnd` is called exactly once when this preview ends,
   * whether it finishes, is stopped (stopPreview), or is replaced by any other
   * speech. Returns false (and doesn't call onEnd) if nothing was spoken.
   */
  preview(text: string, onEnd?: () => void): boolean {
    if (!this._speech.isSupported) return false;
    this.shutUp();
    // 'error' covers engines that report cancellation as an 'interrupted' error.
    // The identity check ignores late events from an utterance already replaced.
    let utterance: SpeechHandle | null = null;
    const ended = () => {
      if (this._utterance === utterance) this._endPreview();
    };
    if (!this.speakText(text, { onEnd: ended, onError: ended })) return false;
    utterance = this._utterance;
    this._onPreviewEnd = onEnd ?? null;
    return true;
  }

  /** VOICE SELECTION (preview start/stop): stop a running preview, if any. */
  stopPreview() {
    if (!this._onPreviewEnd) return;
    this.shutUp();
    this._endPreview();
  }

  /** VOICE SELECTION (preview start/stop): true while a preview is speaking. */
  get isPreviewing(): boolean {
    return !!this._onPreviewEnd;
  }

  // Clear the callback before calling it, so it runs at most once
  protected _endPreview() {
    const onEnd = this._onPreviewEnd;
    this._onPreviewEnd = null;
    onEnd?.();
  }

  /**
   * WORD HIGHLIGHT: speak a single phrase, posting 'wordStart' for each word.
   * Used by manual phrase navigation (ParaCaptionBox.highlightSpan). Unlike
   * speak(), this posts no landmark notices (the caller does that) and doesn't
   * change _speakingCount, matching the speakText() call it replaces.
   */
  speakPhrase(text: string, highlight: Highlight) {
    // VOICE SELECTION: speakText() may refuse (see there)
    this.speakText(text, {
      onBoundary: (boundary: SpeechBoundary) => {
        if (boundary.kind !== 'word') return;
        this._paraState.postNotice('wordStart', {
          phrasecode: highlight.phrasecode,
          // text is the phrase itself, so the offset is already phrase-relative
          offset: boundary.start,
          // text is a single phrase, so its end is the phrase end
          length: this._capLength(boundary, text.length - boundary.start),
        } satisfies WordHighlight);
      },
      onEnd: () => this._paraState.postNotice('wordEnd', null),
    });
  }

  /**
   * WORD HIGHLIGHT: the spoken token's length, capped at `maxLength` (the
   * characters left in the current phrase) so the mark never spills into the
   * next phrase.
   *
   * SPEECH PROVIDER: the engine-specific rules for the token length
   * (charLength plausibility, the "2005 to 2018" merged token, the fallback to
   * a run of non-space characters) belong to the provider; see
   * boundaryTokenLength() in lib/speech/web_speech_provider.ts. The cap is
   * ParaCharts-specific, so it lives here.
   */
  protected _capLength(boundary: SpeechBoundary, maxLength: number): number {
    return Math.max(0, Math.min(boundary.length, maxLength));
  }

  /**
   * HOSTED VOICES: make `provider` the active one. If the other provider is
   * still speaking (downloaded voices were switched on or off
   * mid-utterance), stop it, so two voices never talk at once. A provider
   * left behind doesn't stay paused either, or it would be silent when
   * switched back to.
   */
  protected _switchTo(provider: SpeechProvider) {
    const previous = this._active;
    if (previous && previous !== provider && previous.speaking) previous.cancel();
    if (previous && previous !== provider && previous.paused) previous.resume();
    this._active = provider;
  }

  /** HOSTED VOICES: the provider to stop, pause or resume */
  protected get _activeSpeech(): SpeechProvider {
    return this._active ?? this._speech;
  }

  // SPEECH PROVIDER: pause, resume, isPaused and shutUp delegate to the
  // active provider
  pause() {
    this._activeSpeech.pause();
  }

  resume() {
    this._activeSpeech.resume();
  }

  togglePaused() {
    if (this.isPaused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  get isPaused() {
    return this._activeSpeech.paused;
  }

  /**
   * HANDOVER (speech/hosted/handover.ts, being tried out): whether the next
   * message may take over from the current speech at a word boundary,
   * instead of stopping it at once. Only with the development-only switch
   * on, and only from a downloaded voice to the same provider, so two
   * providers never talk at once.
   */
  protected _canHandOver(): boolean {
    const hosted = hostedVoices.provider;
    return voiceTuning.handover && !!hosted?.handOver && this._activeSpeech === hosted
      && this.voiceResolution.voice?.provider === hosted.id;
  }

  /**
   * Stop speaking. `handOver`: the provider may let the audio run on
   * briefly, for the next speak() to take over at a word boundary
   * (_canHandOver()); the utterance still ends at once.
   */
  shutUp(handOver = false) {
    const speech = this._activeSpeech;
    if (speech.speaking) {
      // UTTERANCE GC FIX: the provider's cancel() also releases the retained
      // utterances
      if (handOver && speech.handOver) speech.handOver();
      else speech.cancel();
      this._highlightIndex = null;
      // WORD HIGHLIGHT: some engines don't fire 'end' on cancel(), so clear
      // the word mark explicitly
      this._paraState.postNotice('wordEnd', null);
    }
  }

  get lang(): string {
    // 'en-US' (the earlier fixed language) where there's no chart state with
    // languages, e.g. a test's stand-in ParaState
    return this._lang ?? this._paraState.languages?.speechLocale ?? 'en-US';
  }

  set lang(lang: string) {
    this._lang = lang;
  }

  get rate() {
    return this._rate;
  }

  set rate(rate: number) {
    this._rate = rate;
  }

  get volume() {
    return this._volume;
  }

  set volume(volume: number) {
    this._volume = volume;
  }

  get pitch() {
    return this._pitch;
  }

  set pitch(pitch: number) {
    this._pitch = pitch;
  }
}
