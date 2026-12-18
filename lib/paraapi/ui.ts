// The `ui` namespace of ParaAPI (chart.api.ui), starting with `voices`.
// Offering downloaded voices sets the same settings the page's `config` would
// (ui.voicing.downloadedModelsUrl and downloadedRuntimeUrl), so there's one
// path for offering voices. Only the page can set them (state/page_only.ts).

import { type ParaChart } from '../parachart/parachart';
import { hostedVoices, type HostedVoiceStatus } from '../speech/hosted_voice';
import { offerDownloadedVoices } from '../speech/hosted/offer';
import { voiceInventory } from '../components/aria_live/voices';

/**
 * Where a page serves the downloaded voices' files, and optional per-voice
 * adjustments. See the Downloaded Voices guide.
 * @public
 */
export interface ParaAPIDownloadedVoicesOptions {
  /** URL of the folder serving Paradee v1.3's model and pronunciation data */
  modelsUrl: string;
  /** URL of the folder serving onnxruntime-web 1.31.1's files */
  runtimeUrl: string;
  /**
   * Pitch and rate multipliers by Paradee voice id (e.g. 'af_heart'), applied
   * on top of the user's pitch and Speech rate. Default: none. Applies to
   * the whole page.
   */
  tuning?: Record<string, { pitch?: number; rate?: number }>;
}

/**
 * A voice users can choose now.
 * @public
 */
export interface ParaAPIVoiceInfo {
  /** Stable identifier, as saved in the user's preferences */
  voiceURI: string;
  name: string;
  /** BCP 47 language tag */
  lang: string;
  /** True for a downloaded voice, false for a system (Web Speech) voice */
  isDownloaded: boolean;
}

/**
 * Voices: which voices are available, and offering downloaded ones.
 * Reached as `chart.api.ui.voices`. Experimental.
 * @public
 */
export class ParaAPIVoices {
  constructor(protected _paraChart: ParaChart) {}

  /**
   * Offer downloadable, on-device neural voices (Paradee v1.3) to every chart
   * on the page. Users switch them on with "Use downloaded voices" in the
   * Voice Settings dialog; nothing downloads until they do.
   *
   * Sets this chart's ui.voicing.downloadedModelsUrl and downloadedRuntimeUrl
   * settings, as the page's `config` can. Only the page can offer the voices:
   * a manifest, CSS, or saved preferences can't set these settings, and the
   * offer isn't saved in the chart's manifest.
   */
  offerDownloaded(options: ParaAPIDownloadedVoicesOptions) {
    // Directly first, so `tuning` (which has no setting) applies; the setting
    // change below then offers the same URLs again, which changes nothing
    offerDownloadedVoices(options);
    this._paraChart.paraState.updateConfig(draft => {
      draft.ui.voicing.downloadedModelsUrl = options.modelsUrl;
      draft.ui.voicing.downloadedRuntimeUrl = options.runtimeUrl;
    });
  }

  /**
   * The downloaded voices' state for the page: 'off' (not offered, or not
   * switched on by the user), 'loading', 'ready' or 'failed'.
   */
  get downloadedStatus(): HostedVoiceStatus {
    return hostedVoices.status;
  }

  /**
   * The voices users can choose now: the downloaded ones while they're on and
   * loaded, otherwise the system voices (minus blocklisted ones).
   */
  list(): ParaAPIVoiceInfo[] {
    return voiceInventory.voices.map(v => ({
      voiceURI: v.voiceURI, name: v.name, lang: v.lang,
      isDownloaded: !!v.provider,
    }));
  }
}

/**
 * User-interface features of a chart. Reached as `chart.api.ui`.
 * @public
 */
export class ParaAPIUI {
  /** Voices for self-voicing */
  readonly voices: ParaAPIVoices;

  constructor(paraChart: ParaChart) {
    this.voices = new ParaAPIVoices(paraChart);
  }
}
