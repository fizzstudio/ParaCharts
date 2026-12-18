// DOWNLOADED VOICES: Paradee v1.3's eight voices as a SpeechProvider
// (../types.ts), the interface ParaCharts' Web Speech provider implements.
// Synthesis runs in a worker (paradee_worker.ts); playback uses Web Audio.
//
// Timing is driven by the audio clock, not wall-clock timers: each word's
// boundary fires when AudioContext.currentTime reaches it. currentTime stops
// while the context is suspended, so pause and resume keep the highlight in
// step with the sound. A timer set from the audio clock wakes the tick
// alongside requestAnimationFrame, and `end` also comes from the last
// buffer's own 'ended' event, so boundaries and `end` still advance in
// background tabs, where requestAnimationFrame stops.
//
// Long text is split into sentences. Each is synthesized separately; the next
// one is synthesized while the current one plays. A long first sentence is
// split into shorter chunks, so speech starts sooner (first_chunk.ts).
//
// Cancellation follows the Web Speech spec: a cancelled utterance gets
// onError('interrupted') if it had started playing, onError('canceled') if not.

import type { SpeechProvider, SpeechVoice, SpeakOptions, SpeechHandlers, SpeechHandle } from '../types';
import type { WorkerRequest, SynthResult, TimedWord, G2PLang } from './paradee_worker';
import { SAMPLE_RATE } from './paradee_constants';
import { isVoiceTimingOn, sentenceTimingLine, firstAudioLine, joinTimingLine } from './voice_timing';
import { splitFirstSentence, seamTrim, silenceAtEnds, type Sentence } from './first_chunk';
import { voiceTuning, HANDOVER_CAP_MS } from './voice_tuning';
import { handoverStop, handoverCut } from './handover';
// Dates, ranges, units and minus signs rewritten for G2P, with a map back to
// the source text for word boundaries
import { normalizeForSpeech, type NormalizedText } from '../normalize';

// Allowed pitch ratios, about −6 to +6 semitones
const PITCH_MIN = 0.7;
const PITCH_MAX = 1.4;
// AUDIO CLOCK WATCHDOG: how long the audio clock may stand
// still after the first sentence is scheduled before the utterance fails
const CLOCK_STALL_MS = 2000;

interface ParadeeVoice { id: string; name: string; lang: string; g2p: G2PLang }

/** Paradee's voices, in the model's order: the index is the model's voice input */
const PARADEE_VOICES: readonly ParadeeVoice[] = [
  { id: 'af_heart', name: 'Heart', lang: 'en-US', g2p: 'en-us' },
  { id: 'bf_isabella', name: 'Isabella', lang: 'en-GB', g2p: 'en-gb' },
  { id: 'am_puck', name: 'Puck', lang: 'en-US', g2p: 'en-us' },
  { id: 'bm_fable', name: 'Fable', lang: 'en-GB', g2p: 'en-gb' },
  { id: 'hf_alpha', name: 'Alpha', lang: 'hi-IN', g2p: 'hi' },
  { id: 'hm_omega', name: 'Omega', lang: 'hi-IN', g2p: 'hi' },
  { id: 'ff_siwis', name: 'Siwis', lang: 'fr-FR', g2p: 'fr' },
  { id: 'em_alex', name: 'Alex', lang: 'es-ES', g2p: 'es' },
];

export const PARADEE_PROVIDER_ID = 'paradee';

/** A Paradee voice's voiceURI, e.g. 'fizz-speech:paradee/af_heart' */
export const paradeeVoiceURI = (id: string) => `fizz-speech:${PARADEE_PROVIDER_ID}/${id}`;

export interface ParadeeOptions {
  /** URL of the folder holding Paradee's files */
  modelsUrl: string;
  /** URL of the folder holding onnxruntime-web's dist files */
  ortUrl: string;
}

// Sentences (Sentence, from first_chunk.ts) are of the *normalized* text
// (offset into Utterance.normalized.spoken), so an abbreviation's period
// ("Feb. 1") can't split a date before it is recognized. The first may be
// split into chunks; the rest of this file treats each chunk as a sentence,
// except that the silence between two chunks of one sentence is trimmed.

// One speak() call: its text, its progress through synthesis and playback,
// and the events still to fire. It is also the SpeechHandle speak() returns.
interface Utterance {
  handlers: SpeechHandlers;
  options: SpeakOptions;
  /** Index into PARADEE_VOICES, which is also the model's voice input */
  voice: number;
  sentences: Sentence[];
  /** The whole text normalized; its map gives source offsets */
  normalized: NormalizedText;
  /**
   * Synthesis requests by sentence index. A sentence's request starts while
   * the one before it plays, and _play() awaits it here.
   */
  results: Map<number, Promise<SynthResult>>;
  /** Every buffer scheduled so far, in order, so cancel() can stop them */
  sources: AudioBufferSourceNode[];
  /** Boundaries not yet fired: absolute AudioContext times */
  pending: { at: number; start: number; length: number }[];
  /** AudioContext times the first sentence starts and the scheduled audio ends */
  firstAt: number;
  endAt: number;
  /** onStart has fired */
  started: boolean;
  /** onEnd or onError has fired; nothing else may fire after it */
  finished: boolean;
  /** Every sentence is scheduled, so reaching endAt means the end */
  scheduledAll: boolean;
  /** The pending wake-up, if any */
  wake: { raf: number; timer: ReturnType<typeof setTimeout> } | null;
  /**
   * Playback rate = pitch ratio. The model has no pitch input, so it
   * synthesizes at speed rate / ratio and the audio plays `ratio` times
   * faster: the pace ends up at `rate`, the pitch moves by `ratio`. Formants
   * move with it, so large ratios sound unnatural.
   */
  pitchRatio: number;
  /** When speak() was called, and when each sentence was requested (performance.now()), for timing */
  t0: number;
  requested: Map<number, number>;
  /** Speech this utterance takes over from (handOver()), if any */
  outgoing: Outgoing | null;
}

// HANDOVER (handover.ts): a replaced utterance's audio, still playing until
// the next utterance takes over at a word boundary, or until `stopAt`
interface Outgoing {
  sources: AudioBufferSourceNode[];
  /** Its word boundaries still to come, and the end of its audio (audio clock) */
  boundaries: number[];
  stopAt: number;
}

/**
 * Paradee's voices as a SpeechProvider. Created and loaded by the source that
 * offer.ts gives HostedVoices, once per offer; load() must finish before
 * speak() does anything.
 *
 * One utterance at a time: speak() cancels the current one (Web Speech
 * queues instead, but Voicing always stops speech before starting more, so
 * the difference never shows).
 */
export class ParadeeProvider implements SpeechProvider {
  readonly id = PARADEE_PROVIDER_ID;
  readonly voiceList: readonly SpeechVoice[] = PARADEE_VOICES.map((v, i) => ({
    voiceURI: paradeeVoiceURI(v.id),
    name: v.name,
    lang: v.lang,
    localService: true,
    // Heart: the default for American English
    default: i === 0,
    provider: PARADEE_PROVIDER_ID,
  }));
  protected _worker: Worker | null = null;
  // Worker requests waiting for a reply, by request id; the worker echoes
  // the id in its reply (see _call())
  protected _nextId = 1;
  protected _calls = new Map<number, (data: any) => void>();
  // Created on the first speak(), so it starts during a user gesture
  // (browsers' autoplay policy); kept for later utterances
  protected _ctx: AudioContext | null = null;
  // The utterance playing or being synthesized. Async steps compare against
  // it to learn they've been cancelled or replaced.
  protected _current: Utterance | null = null;
  protected _loaded: Promise<void> | null = null;
  // LOADED BEFORE SPEAKING: true once load() has finished. (_loaded is set
  // as soon as loading starts, so speak() can't rely on it.)
  protected _ready = false;
  protected _paused = false;
  // HANDOVER: replaced audio waiting for the next speak() to take over
  protected _outgoing: Outgoing | null = null;

  constructor(protected _options: ParadeeOptions) {}

  get isSupported(): boolean {
    return typeof Worker !== 'undefined' && typeof WebAssembly === 'object'
      && typeof AudioContext !== 'undefined';
  }

  voices(): readonly SpeechVoice[] {
    return this.voiceList;
  }

  onVoicesChanged() {}

  /** Load the model and the English G2P. Must finish before speak(). A failed load can be retried. */
  load(): Promise<void> {
    // The promise is shared, so calls made during a load wait for the same
    // one. A failure clears it and ends the worker, so a retry starts fresh.
    return this._loaded ??= (async () => {
      // Absolute URLs: the worker may not share the page's base URL
      const abs = (url: string) => new URL(url.endsWith('/') ? url : url + '/', location.href).href;
      try {
        await this._call({ type: 'load', id: 0, modelsUrl: abs(this._options.modelsUrl), ortUrl: abs(this._options.ortUrl) });
        this._ready = true;
      } catch (e) {
        this._ready = false;
        this._loaded = null;
        this._worker?.terminate();
        this._worker = null;
        throw e;
      }
    })();
  }

  speak(text: string, options: SpeakOptions, handlers: SpeechHandlers): SpeechHandle | null {
    if (!this.isSupported || !this._ready) return null;
    // HANDOVER: taken before cancel(), which would stop it
    const outgoing = this._outgoing;
    this._outgoing = null;
    this.cancel();
    const ctx = this._ctx ??= new AudioContext({ sampleRate: SAMPLE_RATE });
    // STALE PAUSE FIX: a new utterance ends any earlier pause and restarts
    // the audio clock if it isn't running. Otherwise a pause left over from
    // an earlier utterance (paused, then switched to an OS voice) would keep
    // every later utterance on a stopped clock: no sound, no start or word
    // events, and no error.
    // Created and resumed during the key press or click that called speak()
    this._paused = false;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // The voice decides the language for normalizing, sentence splitting and
    // G2P; options.lang is ignored
    const voice = this._voiceIndex(options.voice);
    const lang = PARADEE_VOICES[voice].lang;
    const normalized = normalizeForSpeech(text, lang);
    const u: Utterance = {
      handlers, options, voice, normalized, sentences: splitFirstSentence(splitSentences(normalized.spoken, lang), lang),
      results: new Map(), sources: [], pending: [], firstAt: Infinity, endAt: 0,
      started: false, finished: false, scheduledAll: false, wake: null,
      pitchRatio: Math.min(PITCH_MAX, Math.max(PITCH_MIN, options.pitch || 1)),
      t0: performance.now(), requested: new Map(), outgoing,
    };
    this._current = u;
    // Nothing to say (empty or only whitespace): start and end at once, as
    // _play() would schedule nothing and no event would ever fire. After
    // this call returns, as for real speech, so the caller has the handle.
    if (!u.sentences.length) {
      setTimeout(() => {
        if (this._current !== u || u.finished) return;
        u.started = true;
        u.handlers.onStart?.();
        this._finish(u);
      }, 0);
      return u;
    }
    void this._play(u);
    return u;
  }

  cancel() {
    // An explicit stop is immediate, including speech being handed over
    this._stopOutgoing();
    const u = this._current;
    if (!u) return;
    for (const s of u.outgoing?.sources ?? []) {
      try { s.stop(); } catch {}
    }
    u.outgoing = null;
    this._current = null;
    this._clearWake(u);
    for (const s of u.sources) {
      try { s.stop(); } catch {}
    }
    if (!u.finished) {
      u.finished = true;
      u.handlers.onError?.(u.started ? 'interrupted' : 'canceled');
    }
  }

  // HANDOVER (handover.ts): end the utterance as cancel() does, but leave
  // its audio playing: until the next speak() takes over at a word
  // boundary, or at most HANDOVER_CAP_MS, ending at a boundary
  handOver() {
    const u = this._current;
    const ctx = this._ctx;
    if (!u || !ctx || this._paused) {
      this.cancel();
      return;
    }
    // Replaced before it was heard: what it was taking over from is still
    // playing, so the next one takes over from that instead (fast arrowing)
    if (!u.started) {
      const outgoing = u.outgoing;
      u.outgoing = null;
      this.cancel();
      this._outgoing = outgoing;
      return;
    }
    const now = ctx.currentTime;
    const boundaries = [...u.pending.map(b => b.at), ...(u.scheduledAll ? [u.endAt] : [])];
    const stopAt = handoverStop(now, boundaries, HANDOVER_CAP_MS / 1000);
    for (const s of u.sources) {
      try { s.stop(stopAt); } catch {}
    }
    const sources = u.sources;
    u.sources = [];
    this.cancel();
    this._outgoing = { sources, boundaries, stopAt };
  }

  protected _stopOutgoing(at?: number) {
    const o = this._outgoing;
    this._outgoing = null;
    for (const s of o?.sources ?? []) {
      try { s.stop(at); } catch {}
    }
  }

  pause() {
    this._paused = true;
    void this._ctx?.suspend();
  }

  resume() {
    this._paused = false;
    void this._ctx?.resume();
  }

  // Stop speaking, end the worker (failing any calls still waiting on it,
  // so a load in progress rejects) and close the audio context. A later
  // load() would start over, but HostedVoices drops a disposed provider.
  dispose() {
    this.cancel();
    this._worker?.terminate();
    this._worker = null;
    const pending = [...this._calls.values()];
    this._calls.clear();
    for (const settle of pending) settle({ error: 'Paradee provider disposed' });
    this._loaded = null;
    this._ready = false;
    void this._ctx?.close().catch(() => {});
    this._ctx = null;
  }

  get speaking(): boolean {
    return !!this._current && !this._current.finished;
  }

  get paused(): boolean {
    return this._paused;
  }

  // -------------------------------------------------------------------------

  /** The voice's index in PARADEE_VOICES; Heart (0) for null or a voice not ours */
  protected _voiceIndex(voice: SpeechVoice | null): number {
    const i = voice ? this.voiceList.findIndex(v => v.voiceURI === voice.voiceURI) : -1;
    return Math.max(0, i);
  }

  /** Sentence i's synthesis, requested from the worker once and then reused */
  protected _synth(u: Utterance, i: number): Promise<SynthResult> {
    let p = u.results.get(i);
    if (!p) {
      p = this._call({
        type: 'synth', id: 0, text: u.sentences[i].text, voice: u.voice, lang: PARADEE_VOICES[u.voice].g2p,
        // Slower or faster synthesis, undone by the playback rate (pitch)
        speed: Math.min(2, Math.max(0.5, u.options.rate / u.pitchRatio)),
      });
      u.results.set(i, p);
      u.requested.set(i, performance.now());
      // LOADED BEFORE SPEAKING: a prefetched sentence that fails
      // and is never awaited (the utterance was cancelled) mustn't surface as
      // an unhandled rejection; _play() still sees the error when it awaits
      p.catch(() => {});
    }
    return p;
  }

  /**
   * Synthesize and schedule each sentence in turn. Each buffer starts when
   * the previous one ends, so playback is seamless while synthesis keeps up;
   * if it falls behind, there's a pause until the next sentence is ready.
   * Each sentence's word boundaries are queued at their audio times, for
   * _tick() to fire.
   */
  protected async _play(u: Utterance) {
    const ctx = this._ctx!;
    try {
      for (let i = 0; i < u.sentences.length; i++) {
        const r = await this._synth(u, i);
        if (isVoiceTimingOn()) {
          console.info(sentenceTimingLine(i, u.sentences.length, u.sentences[i].text.length,
            performance.now() - (u.requested.get(i) ?? u.t0), r.timing));
        }
        // Check for cancellation before asking for the next sentence, so a
        // stopped utterance doesn't keep the worker busy (SYNTH AFTER CANCEL FIX)
        if (this._current !== u) return;
        // Synthesize the next sentence while this one plays
        if (i + 1 < u.sentences.length) void this._synth(u, i + 1);
        const buffer = ctx.createBuffer(1, r.waveform.length, SAMPLE_RATE);
        buffer.copyToChannel(r.waveform as Float32Array<ArrayBuffer>, 0);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        // The last buffer's 'ended' finishes the utterance, even in a
        // background tab (stop() on cancel also fires it, but cancel has
        // already cleared _current)
        source.onended = () => {
          if (this._current !== u || u.finished || !u.scheduledAll || source !== u.sources.at(-1)) return;
          this._fireDue(u, Infinity);
          this._finish(u);
        };
        // Right after the previous sentence, or (if synthesis fell behind)
        // just after now; never in the past
        let at = Math.max(ctx.currentTime + 0.01, u.endAt);
        // HANDOVER: start where the speech being replaced stops, at its next
        // word boundary (or as soon as it has stopped)
        if (i === 0 && u.outgoing) {
          at = handoverCut(at, u.outgoing.boundaries, u.outgoing.stopAt);
          for (const s of u.outgoing.sources) {
            try { s.stop(at); } catch {}
          }
          u.outgoing = null;
        }
        // Where a sentence was cut into pieces, the silence the model put
        // between them is trimmed, so they join without a pause (first_chunk.ts)
        const joinsPrev = !!u.sentences[i - 1]?.joinsNext;
        const joinsNext = !!u.sentences[i].joinsNext;
        const silence = joinsPrev || joinsNext ? silenceAtEnds(r.waveform, SAMPLE_RATE) : [0, 0] as [number, number];
        const play = seamTrim(buffer.duration, silence, joinsPrev, joinsNext, voiceTuning.joinGapMs / 1000);
        if ((joinsPrev || joinsNext) && isVoiceTimingOn()) {
          console.info(joinTimingLine(i, buffer.duration, silence, play));
        }
        source.playbackRate.value = u.pitchRatio;
        source.start(at, play.start, play.duration);
        u.sources.push(source);
        if (i === 0) u.firstAt = at;
        // When it will be heard: now, plus how far ahead on the audio clock
        if (i === 0 && isVoiceTimingOn()) {
          console.info(firstAudioLine(performance.now() - u.t0 + (at - ctx.currentTime) * 1000,
            u.sentences.length, u.sentences[0].text.length));
        }
        // Durations and word times scale by 1 / ratio
        u.endAt = at + play.duration / u.pitchRatio;
        const offset = u.sentences[i].offset;
        for (const w of r.words) {
          // Word offsets are in the spoken (normalized) text; map them back
          const src = u.normalized.toSource(offset + w.from, offset + w.to);
          // Word times are into the whole buffer; playing starts play.start in
          u.pending.push({
            at: at + Math.max(0, w.start - play.start) / u.pitchRatio,
            start: src.start, length: src.end - src.start,
          });
        }
        // The first sentence starts the event loop and the watchdog; later
        // sentences only add to u.pending, which the loop already watches
        if (i === 0) {
          this._tick(u);
          this._watchClock(u, ctx.currentTime);
        }
      }
      u.scheduledAll = true;
    } catch (e) {
      if (this._current !== u) return;
      for (const s of u.outgoing?.sources ?? []) {
        try { s.stop(); } catch {}
      }
      u.outgoing = null;
      // A later sentence can fail after earlier ones are scheduled. Stop
      // them, as _watchClock() does: once this utterance is no longer
      // _current, nothing else could.
      for (const s of u.sources) {
        try { s.stop(); } catch {}
      }
      u.finished = true;
      this._current = null;
      this._clearWake(u);
      console.warn('Downloaded voice synthesis failed', e);
      u.handlers.onError?.('synthesis-failed');
    }
  }

  // AUDIO CLOCK WATCHDOG: if the audio clock hasn't moved
  // CLOCK_STALL_MS after the first sentence was scheduled (and the user
  // hasn't paused), the browser isn't playing this context: say after sleep,
  // an output device change, or a resume the autoplay policy refused. The
  // utterance then fails with an error instead of waiting silently forever,
  // so callers (Tour Guide, voicing) can move on.
  protected _watchClock(u: Utterance, scheduledAt: number) {
    setTimeout(() => {
      if (this._current !== u || u.finished || this._paused) return;
      if (this._ctx!.currentTime > scheduledAt) return;
      for (const s of u.sources) {
        try { s.stop(); } catch {}
      }
      u.finished = true;
      this._current = null;
      this._clearWake(u);
      console.warn(`Downloaded voice: the audio clock didn't start (AudioContext ${this._ctx!.state})`);
      u.handlers.onError?.('audio-stalled');
    }, CLOCK_STALL_MS);
  }

  // Fires start, boundaries and end from the audio clock. Runs until the
  // utterance finishes or is replaced, rescheduling itself each time.
  protected _tick(u: Utterance) {
    if (this._current !== u || u.finished) return;
    const t = this._ctx!.currentTime;
    this._fireDue(u, t);
    if (u.scheduledAll && !u.pending.length && t >= u.endAt) {
      this._finish(u);
      return;
    }
    this._scheduleWake(u);
  }

  /** Fire onStart and every boundary due by audio time `t` */
  protected _fireDue(u: Utterance, t: number) {
    if (!u.started && t >= u.firstAt) {
      u.started = true;
      u.handlers.onStart?.();
    }
    while (u.pending.length && u.pending[0].at <= t) {
      const b = u.pending.shift()!;
      u.handlers.onBoundary?.({ kind: 'word', start: b.start, length: b.length });
    }
  }

  protected _finish(u: Utterance) {
    u.finished = true;
    this._current = null;
    this._clearWake(u);
    u.handlers.onEnd?.();
  }

  // Wake on the next animation frame or at the next boundary's audio time,
  // whichever comes first. While paused the audio clock stands still, so
  // poll slowly until it moves again.
  protected _scheduleWake(u: Utterance) {
    if (u.wake) return;
    const ctx = this._ctx!;
    const next = u.pending[0]?.at ?? u.endAt;
    const delay = this._paused ? 250 : Math.max(10, (next - ctx.currentTime) * 1000);
    const wake = () => {
      this._clearWake(u);
      this._tick(u);
    };
    u.wake = { raf: requestAnimationFrame(wake), timer: setTimeout(wake, delay) };
  }

  protected _clearWake(u: Utterance) {
    if (!u.wake) return;
    cancelAnimationFrame(u.wake.raf);
    clearTimeout(u.wake.timer);
    u.wake = null;
  }

  /**
   * Send a request to the worker (starting it for a load) and resolve with
   * its reply, or reject if the reply carries an error. The worker handles
   * one request at a time, in order.
   */
  protected _call(request: WorkerRequest): Promise<any> {
    // LOADED BEFORE SPEAKING: only a load may start a worker. A synth
    // request with no worker (it was terminated after a failed load) fails
    // here, rather than starting a new, never-loaded worker.
    if (!this._worker && request.type !== 'load') {
      return Promise.reject(new Error('Paradee is not loaded'));
    }
    if (!this._worker) {
      // Vite recognizes this exact `new Worker(new URL(...))` form and builds
      // the worker as its own file (see vite.config.ts)
      this._worker = new Worker(new URL('./paradee_worker.ts', import.meta.url), { type: 'module' });
      this._worker.onmessage = ({ data }) => {
        const resolve = this._calls.get(data.id);
        this._calls.delete(data.id);
        resolve?.(data);
      };
      // If the worker script fails (a 404, a CSP worker-src refusal, a wrong
      // MIME type) or the worker throws, no reply will come. Fail every
      // pending call, so load() rejects (status 'failed', as the Downloaded
      // Voices guide says) and a waiting sentence reports synthesis-failed.
      this._worker.onerror = (e: ErrorEvent) => {
        // Handled here: don't also report it as an uncaught page error
        e.preventDefault();
        const pending = [...this._calls.values()];
        this._calls.clear();
        const error = `Paradee worker failed${e.message ? `: ${e.message}` : ''}`;
        for (const settle of pending) settle({ error });
      };
    }
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      this._calls.set(id, data => data.error ? reject(new Error(data.error)) : resolve(data));
      this._worker!.postMessage({ ...request, id });
    });
  }
}

/**
 * Sentences with their offsets in the text (UTF-16 code units). Whitespace
 * around each sentence is trimmed, and the offset moved past the leading
 * part, so word offsets from the worker still map back into the text.
 */
function splitSentences(text: string, lang: string): Sentence[] {
  const out: Sentence[] = [];
  const segmenter = new Intl.Segmenter(lang, { granularity: 'sentence' });
  for (const { segment, index } of segmenter.segment(text)) {
    const lead = segment.length - segment.trimStart().length;
    const body = segment.trim();
    if (body) out.push({ offset: index + lead, text: body });
  }
  return out;
}
