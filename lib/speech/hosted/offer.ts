// DOWNLOADED VOICES: offers Paradee's voices to every chart on the page.
//
// Internal. Pages offer the voices with the public offerDownloadedVoices()
// (paraapi/ui.ts), chart.api.ui.voices.offerDownloaded(), or a chart's
// voices-models-url and voices-runtime-url attributes; all three call this.
// The locations are the site's deployment, not chart settings, so no
// manifest, style, CSS, or reader's preference can carry them: data must
// never choose code, or the servers readers' browsers contact. (They were
// settings once, blocked one carrier at a time, and one was missed.)
//
// After an offer, the Voice Settings dialog shows a "Use downloaded voices"
// checkbox. Nothing downloads until a user ticks it (or has ticked it before
// on this device; the choice is saved). Then the voice list shows Paradee's
// eight voices instead of the system ones, with Heart as the American English
// default.
//
// The page serves the files itself:
// - modelsUrl: Paradee v1.3 (paradee_int8.onnx, config.json) and its G2P data
//   (g2p/, misaki/), as scripts/fetch-models.sh downloads them into
//   voices/paradee-v1.3/ (about 24 MB);
// - runtimeUrl: onnxruntime-web's dist files (ort.wasm.min.mjs,
//   ort-wasm-simd-threaded.mjs and ort-wasm-simd-threaded.wasm; about 15 MB).
//
// The provider and its worker are loaded only when the voices are switched
// on, so a page that offers them but whose users never tick the box loads
// none of it.

import { hostedVoices, type VoiceTuning } from '../hosted_voice';

/** Where a page serves the downloaded voices' files, and optional per-voice adjustments */
export interface DownloadedVoicesOptions {
  /** URL of the folder holding Paradee v1.3's model and G2P data */
  modelsUrl: string;
  /** URL of the folder holding onnxruntime-web's dist files */
  runtimeUrl: string;
  /**
   * Pitch and rate multipliers by Paradee voice id (e.g. 'af_heart'), applied
   * on top of the Speech rate setting. Default: none; every voice speaks at
   * its own pitch and the user's rate.
   */
  tuning?: Record<string, VoiceTuning>;
}

/** No adjustments: every voice follows the user's pitch and rate as is */
const DEFAULT_TUNING: Record<string, VoiceTuning> = {};

/**
 * The URLs currently offered, if any. Module-level, like hostedVoices: one
 * offer serves the whole page, whichever chart made it.
 */
let offered: { modelsUrl: string; runtimeUrl: string } | null = null;

/** Offer downloadable, on-device neural voices (Paradee v1.3) to every chart on the page. */
export function offerDownloadedVoices(options: DownloadedVoicesOptions): void {
  const { modelsUrl, runtimeUrl } = options;
  // Same as paradeeVoiceURI() in paradee_provider.ts, which isn't imported
  // here so the provider stays out of the main bundle
  const uri = (id: string) => `fizz-speech:paradee/${id}`;
  // Pages name voices by Paradee id; HostedVoices looks tuning up by voiceURI
  const tuningOf = (t: Record<string, VoiceTuning>) =>
    Object.fromEntries(Object.entries(t).map(([id, v]) => [uri(id), v]));
  // The voices are page-wide, but every chart whose settings name them
  // offers them again.
  // The same URLs again keep the source (and the loaded model); only a new
  // `tuning`, if given, is applied. So a manifest (which has no tuning) never
  // undoes tuning set by an API call.
  if (offered && offered.modelsUrl === modelsUrl && offered.runtimeUrl === runtimeUrl) {
    if (options.tuning) hostedVoices.retune(tuningOf(options.tuning));
    return;
  }
  offered = { modelsUrl, runtimeUrl };
  hostedVoices.offer({
    tuning: tuningOf(options.tuning ?? DEFAULT_TUNING),
    // Runs only when the user switches the voices on. The dynamic import
    // keeps the provider, the normalizer and the worker out of the main
    // bundle.
    async load(onProgress) {
      const { ParadeeProvider } = await import('./paradee_provider');
      // The provider and worker still call it ortUrl internally
      const provider = new ParadeeProvider({ modelsUrl, ortUrl: runtimeUrl });
      if (!provider.isSupported) throw new Error('this browser lacks Worker, WebAssembly or AudioContext');
      await provider.load(onProgress);
      return provider;
    },
  });
}
