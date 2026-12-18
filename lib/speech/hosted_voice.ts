// HOSTED VOICES: a page can *offer* hosted voices (neural voices downloaded
// from the page's server and run in the browser); the user switches them on
// with the "Use downloaded voices" checkbox in the Voice Settings dialog.
// While they're on, they replace the system voices in the voice list (see
// VoiceInventory in voices.ts), and Voicing speaks a hosted voice through the
// hosted provider.
//
// A page offers Paradee's voices through the ui.voicing.downloadedModelsUrl
// and downloadedRuntimeUrl settings (page-only: state/page_only.ts), or
// chart.api.ui.voices.offerDownloaded();
// both reach hosted/offer.ts. The engine lives in hosted/. With nothing
// offered there's no checkbox, and none of the engine code or files are
// loaded.
//
// One source serves every chart on the page: the model loads once, and
// switching between charts reuses it.

import type { SpeechProvider, SpeechVoice } from './types';

/** Per-voice adjustments, multiplied by Voicing's own pitch and rate (1 = unchanged) */
export interface VoiceTuning {
  pitch?: number;
  rate?: number;
}

export interface HostedVoiceSource {
  /** Load the provider; resolves once it can speak. Called at most once at a time. */
  load(): Promise<SpeechProvider>;
  /** Adjustments by voiceURI */
  tuning?: Record<string, VoiceTuning>;
}

/**
 * - `off`: not switched on (or nothing offered)
 * - `loading`: switched on, still downloading or starting
 * - `ready`: switched on and speaking with hosted voices
 * - `failed`: switched on, but loading failed; system voices are used
 * @public
 */
export type HostedVoiceStatus = 'off' | 'loading' | 'ready' | 'failed';

/**
 * The page-wide hosted voice state. Two independent inputs decide it: what
 * the page offers (offer()) and whether the user wants the voices
 * (setEnabled()). The provider loads only once both are true, and `status`
 * is derived from the fields below rather than stored.
 */
class HostedVoices {
  /** What the page offers; null if nothing */
  protected _source: HostedVoiceSource | null = null;
  /** The user's "Use downloaded voices" choice */
  protected _wanted = false;
  /** The loaded provider, once ready */
  protected _provider: SpeechProvider | null = null;
  /** The load in progress; also tells a finished load whether it's still current */
  protected _loading: Promise<void> | null = null;
  protected _failed = false;
  protected _listeners = new Set<() => void>();

  /** True if the page offers hosted voices (shows the checkbox) */
  get isOffered(): boolean {
    return !!this._source;
  }

  get status(): HostedVoiceStatus {
    if (!this._source || !this._wanted) return 'off';
    if (this._provider) return 'ready';
    return this._failed ? 'failed' : 'loading';
  }

  /** The provider to speak with, if hosted voices are on and loaded */
  get provider(): SpeechProvider | null {
    return this.status === 'ready' ? this._provider : null;
  }

  tuning(voice: SpeechVoice): VoiceTuning {
    return this._source?.tuning?.[voice.voiceURI] ?? {};
  }

  /** Offer a source (or withdraw it with null). Loads at once if already switched on. */
  offer(source: HostedVoiceSource | null) {
    this._source = source;
    // The old provider is shut down (its worker and AudioContext), not just
    // dropped. Happens only when a page offers different URLs (offer.ts
    // ignores the same ones). A load still in progress is disposed when it
    // finishes, in _load().
    this._provider?.dispose?.();
    this._provider = null;
    this._loading = null;
    this._failed = false;
    if (this._wanted) this._load();
    this._notify();
  }

  /**
   * Replace the offered source's tuning, keeping its provider (no reload).
   * Applies from the next utterance.
   */
  retune(tuning: Record<string, VoiceTuning>) {
    if (this._source) this._source = { ...this._source, tuning };
  }

  /** Switch hosted voices on or off. The first switch-on starts the download. */
  setEnabled(on: boolean) {
    if (on === this._wanted) return;
    this._wanted = on;
    if (on) this._load();
    this._notify();
  }

  get isEnabled(): boolean {
    return this._wanted;
  }

  /** Called on every status change */
  subscribe(listener: () => void): () => void {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  // Start loading the offered source, unless it's loaded or loading. A
  // failed load can be retried by switching off and on again.
  protected _load() {
    const source = this._source;
    if (!source || this._provider || this._loading) return;
    this._failed = false;
    // Each callback first checks that this load is still the current one;
    // offer() replaces or clears _loading
    const loading = this._loading = source.load().then(provider => {
      // Withdrawn or replaced meanwhile: nobody will use this provider, so
      // release it
      if (this._loading !== loading) {
        provider.dispose?.();
        return;
      }
      this._provider = provider;
    }, e => {
      if (this._loading !== loading) return;
      this._failed = true;
      console.warn('Downloaded voices failed to load; using system voices.', e);
    }).finally(() => {
      if (this._loading !== loading) return;
      this._loading = null;
      this._notify();
    });
  }

  protected _notify() {
    this._listeners.forEach(listener => listener());
  }
}

export const hostedVoices = new HostedVoices();
