// The `ui` namespace of ParaAPI (chart.api.ui), starting with `voices`.
// Offering downloaded voices here is the same as the page-level
// offerDownloadedVoices(): the voices' locations are the site's, not a chart
// setting.

import { type ParaChart } from '../parachart/parachart';
import { hostedVoices, type HostedVoiceStatus } from '../speech/hosted_voice';
import { offerDownloadedVoices as offer } from '../speech/hosted/offer';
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
  /**
   * Offer the voices on a page served over plain HTTP too. Default false:
   * the voices need HTTPS, so the voice runtime can be checked with the
   * browser's own cryptography before it runs, and on an HTTP page they
   * aren't offered. With this, they're offered there, and the runtime is
   * still checked, with ParaCharts' own code. What HTTP itself leaves open
   * (others on the network can read or change what the page loads) is the
   * site's to accept. See the Downloaded Voices guide.
   */
  allowInsecureHttp?: boolean;
}

/**
 * Offer downloadable, on-device neural voices (Paradee v1.3) to every chart
 * on the page, from where the page serves their files. Readers switch them
 * on with "Use downloaded voices" in the Voice Options dialog; nothing
 * downloads until they do. Call it once, from the page's own script; no
 * chart is needed. The same locations again change nothing; different ones
 * replace the offer.
 *
 * The locations are the site's, not a chart setting, so no manifest, style,
 * CSS, or reader's preference can set them. Pages without script can use the
 * chart's `voices-models-url` and `voices-runtime-url` attributes instead.
 * See the Downloaded Voices guide.
 * @public
 */
export function offerDownloadedVoices(options: ParaAPIDownloadedVoicesOptions): void {
  offer(options);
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
   * The same as the page-level offerDownloadedVoices(). The locations aren't
   * a chart setting, so nothing a manifest, style, CSS, or a reader's
   * preferences hold can set or change them.
   */
  offerDownloaded(options: ParaAPIDownloadedVoicesOptions) {
    offer(options);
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
