// DOWNLOADED VOICES: runs Paradee v1.3 (text -> phonemes -> audio + per-word
// timing) in a Web Worker, so synthesis never blocks the page. The per-word
// timing keeps the caption highlight in step with the audio.
//
// onnxruntime-web isn't bundled or a ParaCharts runtime dependency. The page
// serves its files next to the models and tells us where
// (WorkerLoad.ortUrl), and the worker fetches them from there at load time,
// checks each against the tested version's hash, and runs only what matches
// (runtime_integrity.ts). So ParaCharts' package only grows by this worker,
// and pages that never offer downloaded voices load none of it.
//
// Built on Chickadee (https://github.com/sahilmahendrakar/chickadee,
// Apache-2.0, Copyright Sahil Mahendrakar): its G2P and word-timing modules
// are vendored, unchanged, in vendor/chickadee/ (see SOURCE.md there).

import { DURATIONS, withOutput, wordTimes, textWords, phonemeWords } from './vendor/chickadee/wordtimes.js';
import { ParadeeG2P } from './vendor/chickadee/paradee-g2p.js';
import { MisakiEnglish, englishFallback } from './vendor/chickadee/misaki-en.js';
import { SAMPLE_RATE } from './paradee_constants';
import { loadVerifiedRuntime } from './runtime_integrity';
import type { SynthTiming } from './voice_timing';
import { countingFetch, DOWNLOAD_BYTES, PROGRESS_INTERVAL_MS, type DownloadProgress } from './download_progress';

/** The G2P language: Chickadee's misaki English (us/gb), or Paradee's G2P */
export type G2PLang = 'en-us' | 'en-gb' | 'hi' | 'fr' | 'es';

export interface WorkerLoad {
  type: 'load'; id: number;
  /** Absolute URL of the folder holding Paradee's files (model, config, g2p/, misaki/) */
  modelsUrl: string;
  /** Absolute URL of the folder holding onnxruntime-web's dist files */
  ortUrl: string;
  /**
   * The site opted in to the voices on a plain-HTTP page: the runtime is
   * then checked with our own SHA-384, since the browser's isn't there
   * (runtime_integrity.ts)
   */
  allowInsecureHttp?: boolean;
}
/** voice: Paradee's voice index */
export interface WorkerSynth { type: 'synth'; id: number; text: string; voice: number; lang: G2PLang; speed: number }
export type WorkerRequest = WorkerLoad | WorkerSynth;

/** A word of the sentence: characters [from, to) of the text, seconds [start, end) of its audio */
export interface TimedWord { from: number; to: number; start: number; end: number }

export interface LoadResult { id: number; modelMs: number; g2pLoadMs: number }

/**
 * Sent during a load, before its LoadResult: the bytes arrived so far
 * (download_progress.ts). Not a reply: the load's call stays open.
 */
export interface LoadProgress extends DownloadProgress { id: number; progress: true }

export interface SynthResult {
  id: number;
  waveform: Float32Array;
  words: TimedWord[];
  /** True if the phonemes were cut to the model's limit */
  truncated: boolean;
  /** Stage times, for paraVoices.timing() (voice_timing.ts) */
  timing: SynthTiming;
}

/** Most phonemes one model run takes; longer sentences are cut */
const MAX_PHONEMES = 510;
/** Paradee's file within modelsUrl */
const MODEL_FILE = 'paradee_int8.onnx';

// The parts of onnxruntime-web this worker uses. Declared here instead of
// importing its types, so ParaCharts needs no dependency on it.
interface OrtTensor { data: unknown }
interface OrtSession {
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
}
interface Ort {
  env: { wasm: { wasmPaths?: string | { mjs?: string; wasm?: string }; wasmBinary?: ArrayBuffer; numThreads?: number } };
  Tensor: new (type: string, data: unknown, dims: number[]) => OrtTensor;
  InferenceSession: { create(model: Uint8Array, options?: object): Promise<OrtSession> };
}

// The fetch the data files are read with: during a load, one that counts
// the bytes for the progress bar (download_progress.ts); otherwise plain
const plainFetch: typeof fetch = (input, init) => fetch(input, init);
let loadFetch = plainFetch;

const json = (url: string) => loadFetch(url).then(r => {
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
});
const bytesOf = (url: string) => loadFetch(url).then(r => {
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.arrayBuffer();
});

// The worker's state, set by the 'load' request. One worker serves one
// provider, so it's module-level.
let ort: Ort;
let session: OrtSession | null = null;
/** Phoneme character -> the model's token id (from config.json) */
let vocab: Record<string, number> = {};
/** modelsUrl: the folder holding every data file */
let dataUrl = '';
// The G2P front ends load on first use and are then shared, so concurrent
// callers wait for the same load
let g2p: Promise<ParadeeG2P> | null = null;
const english: Record<string, Promise<MisakiEnglish>> = {};

/** Paradee's own G2P model: Hindi, French and Spanish, and English words misaki doesn't know */
function loadG2P() {
  return g2p ??= (async () => {
    const [model, data] = await Promise.all([bytesOf(dataUrl + 'g2p/g2p.onnx'), json(dataUrl + 'g2p/g2p.json')]);
    return ParadeeG2P.create(ort, new Uint8Array(model), data);
  })();
}

/**
 * Misaki's English G2P for American or British English: its gold and silver
 * pronunciation dictionaries, with Paradee's G2P as the fallback for words
 * not in them.
 */
function loadEnglish(lang: 'en-us' | 'en-gb') {
  return english[lang] ??= (async () => {
    const key = lang === 'en-gb' ? 'gb' : 'us';
    const british = key === 'gb';
    const [gold, silver, tags, own] = await Promise.all([
      json(`${dataUrl}misaki/${key}_gold.json`), json(`${dataUrl}misaki/${key}_silver.json`),
      json(dataUrl + 'g2p/en-tags.json'), loadG2P()]);
    const data = { gold, silver };
    // Reads digits inside words misaki doesn't know (as in Chickadee)
    const plain = new MisakiEnglish(british, data, tags);
    return new MisakiEnglish(british, data, tags, englishFallback(own, british, plain));
  })();
}

async function phonemize(text: string, lang: G2PLang): Promise<string> {
  if (lang === 'en-us' || lang === 'en-gb') return (await loadEnglish(lang)).phonemize(text);
  return (await loadG2P()).phonemize(text, lang);
}

/** Phonemes the model can read: characters outside its vocabulary dropped */
const keep = (ps: string) => [...ps].filter(c => c in vocab).join('');

/**
 * One sentence: text -> phonemes -> token ids -> the model, which returns
 * the audio and each phoneme's duration. The durations give each word's
 * start and end time in the audio.
 */
async function synth(req: WorkerSynth): Promise<SynthResult> {
  const t0 = performance.now();
  const full = keep(await phonemize(req.text, req.lang));
  // Spread, not split(''): a phoneme can be outside the BMP
  const chars = [...full].slice(0, MAX_PHONEMES);
  const phonemes = chars.join('');
  // Token 0, which no phoneme uses, pads both ends: the model's start and
  // end marker
  const ids = BigInt64Array.from([0, ...chars.map(c => vocab[c]), 0].map(BigInt));
  const t1 = performance.now();
  const out = await session!.run({
    input_ids: new ort.Tensor('int64', ids, [1, ids.length]),
    speed: new ort.Tensor('float32', new Float32Array([req.speed]), [1]),
    voice: new ort.Tensor('int64', BigInt64Array.from([BigInt(req.voice)]), [1]),
  });
  const waveform = out.waveform.data as Float32Array;
  const durations = Array.from(out[DURATIONS].data as ArrayLike<number>, Number);
  const t2 = performance.now();
  // Chickadee's timeWords(): if the sentence's phoneme words don't line up one
  // to one with its text words (numbers, "U.S.A.", merged words), phonemize
  // each word alone to see how much of the sentence it takes
  const words = textWords(req.text);
  let timed: TimedWord[] = [];
  if (words.length && phonemes) {
    let counts = words.map(() => 1);
    let lens = counts;
    if (phonemeWords(phonemes).length !== words.length) {
      counts = [];
      lens = [];
      for (const w of words) {
        const own = phonemeWords(keep(await phonemize(req.text.slice(w.from, w.to), req.lang)));
        counts.push(own.length);
        lens.push(own.reduce((a, p) => a + p.len, 0));
      }
    }
    const times = wordTimes(phonemes, durations, counts, lens);
    // Clamped to the audio's length, so no boundary is due after it ends
    const playedSec = waveform.length / SAMPLE_RATE;
    timed = words.map((w, k) => ({
      from: w.from, to: w.to,
      start: Math.min(playedSec, times[k][0]), end: Math.min(playedSec, times[k][1]),
    }));
  }
  return {
    id: req.id, waveform, words: timed, truncated: full.length > chars.length,
    timing: {
      g2pMs: t1 - t0, modelMs: t2 - t1, wordsMs: performance.now() - t2,
      phonemes: chars.length, audioSec: waveform.length / SAMPLE_RATE,
    },
  };
}

// The worker's own postMessage (the DOM typings describe Window's)
const post = (message: unknown, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

// One request at a time: onnxruntime-web refuses a run while another is in
// flight on the same session
let queue: Promise<unknown> = Promise.resolve();

// WORKER SCOPE ONLY: the handler is installed only when this module runs as
// a worker. Loaded in a page (by a value import, as paradee_provider.ts once
// did), `self` is the window, and the handler would let any frame that can
// post to the page make it import a script from any URL (#1518, item 1).
// Values the page needs are in paradee_constants.ts; import only types from
// here.
const workerScope = (globalThis as { WorkerGlobalScope?: abstract new () => unknown }).WorkerGlobalScope;
if (workerScope && self instanceof workerScope) self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  // WORKER REQUEST GUARD: ignore anything that isn't one of our requests.
  // Other code can post messages here too (Storybook does), and treating
  // them as synth requests would fetch G2P files relative to the worker
  // script and fail.
  if (!data || typeof data !== 'object'
      || (data.type !== 'load' && data.type !== 'synth') || typeof data.id !== 'number') {
    return;
  }
  queue = queue.then(async () => {
    try {
      if (data.type === 'load') {
        const t0 = performance.now();
        // DOWNLOAD PROGRESS: every file the load fetches is counted as it
        // arrives, and reported at most every PROGRESS_INTERVAL_MS
        // (download_progress.ts). Files fetched later (another language's
        // data, on first use) aren't.
        let loaded = 0;
        let reported = 0;
        loadFetch = countingFetch(n => {
          loaded += n;
          const now = performance.now();
          if (now - reported < PROGRESS_INTERVAL_MS) return;
          reported = now;
          post({ id: data.id, progress: true, loaded, total: DOWNLOAD_BYTES } satisfies LoadProgress);
        });
        // From the page's server, not bundled (see the header), and run only
        // if each file is the tested version's: the checked scripts from blob
        // URLs, the checked .wasm handed over, so the runtime fetches nothing
        // itself (runtime_integrity.ts)
        const runtime = await loadVerifiedRuntime(data.ortUrl, loadFetch, !!data.allowInsecureHttp);
        ort = await import(/* @vite-ignore */ runtime.mainUrl) as Ort;
        ort.env.wasm.wasmPaths = { mjs: runtime.glueUrl };
        ort.env.wasm.wasmBinary = runtime.wasm;
        dataUrl = data.modelsUrl;
        vocab = (await json(dataUrl + 'config.json')).vocab;
        // Paradee's durations are inside the graph but not an output (see wordtimes.js)
        const bytes = withOutput(new Uint8Array(await bytesOf(dataUrl + MODEL_FILE)), DURATIONS);
        session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
        const t1 = performance.now();
        // Load the English G2P now too, so the first utterance doesn't pay for it
        await loadEnglish('en-us');
        loadFetch = plainFetch;
        post({ id: data.id, modelMs: t1 - t0, g2pLoadMs: performance.now() - t1 } satisfies LoadResult);
      } else {
        // WORKER REQUEST GUARD: synthesis needs a finished load
        // (the model session and the location of the files)
        if (!session || !dataUrl) throw new Error('Paradee is not loaded');
        const result = await synth(data);
        // Transfer the audio buffer instead of copying it
        post(result, [result.waveform.buffer]);
      }
    } catch (e) {
      // A failed load stops counting too
      loadFetch = plainFetch;
      // Every failure becomes an error reply, which the provider rejects
      post({ id: data.id, error: String((e as Error)?.message ?? e) });
    }
  });
};
