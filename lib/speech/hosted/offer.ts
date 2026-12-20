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
  /**
   * Offer the voices on a plain-HTTP page too (see INSECURE HTTP below).
   * Default false: on such a page they aren't offered.
   */
  allowInsecureHttp?: boolean;
}

/** No adjustments: every voice follows the user's pitch and rate as is */
const DEFAULT_TUNING: Record<string, VoiceTuning> = {};

/**
 * The URLs currently offered, if any. Module-level, like hostedVoices: one
 * offer serves the whole page, whichever chart made it.
 */
let offered: { modelsUrl: string; runtimeUrl: string; allowInsecureHttp: boolean } | null = null;

/** Whether this page is secure (HTTPS, or localhost); taken as secure where unknown */
const isSecurePage = () => globalThis.isSecureContext !== false;

// INSECURE HTTP: the voice runtime is checked before it runs, and on a page
// that isn't secure the browser's cryptography for that isn't there. So on
// a plain-HTTP page the voices aren't offered at all (readers never see an
// option that can't work), and the site's developer is told why. Some school
// and company intranets are still on HTTP, so a site can opt in
// (allowInsecureHttp): the voices are then offered, and the runtime is still
// checked, with our own SHA-384 (runtime_integrity.ts, sha384.ts). The check
// is never skipped. What HTTP itself leaves open (others on the network can
// read or change what the page loads) is the site's accepted choice, and the
// console says the voices are running that way.

/** Offer downloadable, on-device neural voices (Paradee v1.3) to every chart on the page. */
export function offerDownloadedVoices(options: DownloadedVoicesOptions): void {
  const { modelsUrl, runtimeUrl } = options;
  const allowInsecureHttp = !!options.allowInsecureHttp;
  if (!isSecurePage()) {
    if (!allowInsecureHttp) {
      console.warn('ParaCharts: the downloaded voices weren\'t offered, because this page isn\'t served over HTTPS. '
        + 'They need HTTPS so the voice runtime can be checked before it runs. A site that must stay on HTTP '
        + 'can opt in with allowInsecureHttp (see the Downloaded Voices guide).');
      return;
    }
  }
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
  if (offered && offered.modelsUrl === modelsUrl && offered.runtimeUrl === runtimeUrl
      && offered.allowInsecureHttp === allowInsecureHttp) {
    if (options.tuning) hostedVoices.retune(tuningOf(options.tuning));
    return;
  }
  offered = { modelsUrl, runtimeUrl, allowInsecureHttp };
  if (!isSecurePage()) {
    console.info('ParaCharts: the downloaded voices are offered over insecure HTTP, as this page allows '
      + '(allowInsecureHttp). The voice runtime is still checked before it runs.');
  }
  hostedVoices.offer({
    tuning: tuningOf(options.tuning ?? DEFAULT_TUNING),
    // Runs only when the user switches the voices on. The dynamic import
    // keeps the provider, the normalizer and the worker out of the main
    // bundle.
    async load(onProgress) {
      const { ParadeeProvider } = await import('./paradee_provider');
      // The provider and worker still call it ortUrl internally
      const provider = new ParadeeProvider({ modelsUrl, ortUrl: runtimeUrl, allowInsecureHttp });
      if (!provider.isSupported) throw new Error('this browser lacks Worker, WebAssembly or AudioContext');
      await provider.load(onProgress);
      return provider;
    },
  });
}
