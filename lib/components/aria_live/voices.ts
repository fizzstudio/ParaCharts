// VOICE SELECTION: new file. System voice discovery, local-only resolution and
// per-language voice preferences for self-voicing. See
// _ignore/ai/prompts/tts.md and _ignore/ai/claude/voice-selection-report.md.

import { Logger, getLogger } from '@fizz/logger';
import { PreferenceManager } from '../../state/preference_manager';
// VOICE BLOCKLIST: declarative blocklist data; matching is in "Eligibility" below
import {
  VOICE_BLOCKLISTS, type VoiceBlocklistEntry, type VoicePlatform, type VoiceVendor
} from './voice_blocklist';
// SPEECH PROVIDER: voices are the generic SpeechVoice (SpeechSynthesisVoice's
// fields, so native voices qualify as they are), and the inventory reads them
// from a SpeechProvider.
import type { SpeechProvider, SpeechVoice } from '../../speech/types';
import { webSpeechProvider } from '../../speech/web_speech_provider';
// HOSTED VOICES: downloaded voices, when the page offers them and the user
// switches them on, replace the system voices here
import { hostedVoices } from '../../speech/hosted_voice';
import { setVoiceTiming } from '../../speech/hosted/voice_timing';

const log: Logger = getLogger('Voices');

// ---------------------------------------------------------------------------
// Inventory: one shared list for the page
// ---------------------------------------------------------------------------

type VoiceListener = (voices: readonly SpeechVoice[]) => void;

/**
 * The browser's voice list, shared by every chart on the page.
 *
 * getVoices() is often empty on first call (Chrome loads voices
 * asynchronously and fires 'voiceschanged' when ready; voices can also change
 * when the user installs one). Only one 'voiceschanged' listener is ever
 * registered, however many charts subscribe.
 *
 * VOICE BLOCKLIST: two inventories. `rawVoices` is everything the browser
 * reports (for diagnostics and quality assessment); `voices` is the eligible
 * inventory, with blocklisted voices removed, used for normal operation.
 * Exported (the class) so tests can create a fresh instance.
 */
export class VoiceInventory {
  // SPEECH PROVIDER: the provider whose voices this tracks (Web Speech by
  // default; voice policy and the blocklist are Web Speech-specific for now)
  constructor(protected _provider: SpeechProvider = webSpeechProvider) {}

  protected _rawVoices: readonly SpeechVoice[] = [];
  protected _voices: readonly SpeechVoice[] = [];
  protected _listeners = new Set<VoiceListener>();
  protected _isListening = false;

  /**
   * HOSTED VOICES: the provider whose voices are listed: the hosted one while
   * downloaded voices are on and loaded, else the constructor's (Web
   * Speech). Every function below works on whichever list this gives, so the
   * dialog, locales and resolution work the same for both.
   */
  get provider(): SpeechProvider {
    return hostedVoices.provider ?? this._provider;
  }

  get isSupported(): boolean {
    return this.provider.isSupported;
  }

  /**
   * VOICE BLOCKLIST: eligible voices (blocklisted ones removed), deduplicated
   * by voiceURI. May be empty while loading, or if every voice is blocked.
   */
  get voices(): readonly SpeechVoice[] {
    this._ensureListening();
    return this._voices;
  }

  /**
   * VOICE BLOCKLIST: every voice the browser reports, deduplicated by
   * voiceURI, including blocklisted ones. For diagnostics, and as the input to
   * the resolution functions, which apply eligibility themselves.
   */
  get rawVoices(): readonly SpeechVoice[] {
    this._ensureListening();
    return this._rawVoices;
  }

  /**
   * True once the browser has reported at least one voice. VOICE BLOCKLIST:
   * based on the raw inventory, so "every voice is blocked" isn't mistaken
   * for "still loading".
   */
  get isLoaded(): boolean {
    return this.rawVoices.length > 0;
  }

  subscribe(listener: VoiceListener): () => void {
    this._ensureListening();
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  protected _ensureListening() {
    if (this._isListening || !this.isSupported) return;
    this._isListening = true;
    this._refresh();
    this._provider.onVoicesChanged(() => this._refresh());
    // HOSTED VOICES: switching downloaded voices on or off, or their
    // finishing loading, changes the list (and tells subscribers, so the
    // dialog shows the loading state too)
    hostedVoices.subscribe(() => this._refresh());
  }

  protected _refresh() {
    const seen = new Set<string>();
    this._rawVoices = this.provider.voices().filter(voice => {
      if (seen.has(voice.voiceURI)) return false;
      seen.add(voice.voiceURI);
      return true;
    });
    // VOICE BLOCKLIST: the eligible inventory, recomputed on every change
    this._voices = eligibleVoices(this._rawVoices);
    // VOICE DIAGNOSTICS: print the inventory table on demand with
    // paraVoices.table() in development builds
    this._listeners.forEach(listener => listener(this._voices));
  }
}

export const voiceInventory = new VoiceInventory();

/**
 * VOICE BLOCKLIST: one diagnostics row per voice, including excluded voices
 * and why they're excluded.
 */
export function voiceDiagnostics(voices: readonly SpeechVoice[] = voiceInventory.rawVoices,
  platform: VoicePlatform | 'unknown' = detectVoicePlatform()) {
  return voices.map(v => {
    const result = checkVoiceEligibility(v, platform);
    return {
      name: v.name,
      normalizedName: result.normalizedName,
      voiceURI: v.voiceURI,
      lang: v.lang,
      localService: v.localService,
      default: v.default,
      eligible: result.eligible,
      blocklistEntry: result.entry?.name ?? '',
      matchedBy: result.matchedBy ?? '',
      reason: result.entry?.reason ?? '',
    };
  });
}

/**
 * Print the voice inventory as a table. VOICE DIAGNOSTICS: on demand only,
 * through paraVoices.table() in development builds.
 * VOICE BLOCKLIST: shows the raw inventory, with eligibility, the matched
 * blocklist entry and the exclusion reason.
 */
export function logVoiceInventory(voices: readonly SpeechVoice[] = voiceInventory.rawVoices) {
  console.table(voiceDiagnostics(voices));
}

// ---------------------------------------------------------------------------
// VOICE BLOCKLIST: Eligibility (matching logic; the data is in voice_blocklist.ts)
// ---------------------------------------------------------------------------

/**
 * Case-insensitive, whitespace-tolerant form of a name: Unicode NFC,
 * lowercase, runs of whitespace collapsed to one space, trimmed.
 */
export function normalizeVoiceText(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

// ONE Intl.DisplayNames PER KIND, KEPT. Making one is slow (it loads the
// locale's data), and this file used to make a new one on every call in
// three places: languageName(), standardLanguageNames(), and
// voiceDisplayName(), which normalizeVoiceName() calls for every voice the
// eligibility check sees. Together they were the biggest cost of a chart
// load in a CPU profile (languageName() explains). A formatter's answers
// never change, so each kind (display language and options) is made once,
// when first needed, and kept. The options are always 'language' names;
// `languageDisplay` and `style` are the only ones that vary.
const displayNamesByKind = new Map<string, Intl.DisplayNames>();

function languageDisplayNames(displayLocale: string,
  options: { languageDisplay?: 'dialect' | 'standard'; style?: 'long' | 'short' } = {}): Intl.DisplayNames {
  const key = `${displayLocale}|${options.languageDisplay ?? ''}|${options.style ?? ''}`;
  let displayNames = displayNamesByKind.get(key);
  if (!displayNames) {
    displayNames = new Intl.DisplayNames([displayLocale], { type: 'language', ...options });
    displayNamesByKind.set(key, displayNames);
  }
  return displayNames;
}

const languageNameCache = new Map<string, string[]>();

/**
 * Standard display names of a locale, long and short: for en-US,
 * "English (United States)" and "English (US)". Cached per locale.
 */
function standardLanguageNames(lang: string): string[] {
  let names = languageNameCache.get(lang);
  if (!names) {
    names = [];
    for (const style of ['long', 'short'] as const) {
      try {
        // The kept formatter (languageDisplayNames() explains), not a new one
        const name = languageDisplayNames('en', { languageDisplay: 'standard', style })
          .of(lang.replace('_', '-'));
        if (name && !names.includes(name)) names.push(name);
      } catch {}
    }
    languageNameCache.set(lang, names);
  }
  return names;
}

/**
 * A voice's name, normalized for blocklist matching.
 *
 * Reuses voiceDisplayName() to remove a redundant locale suffix ("Bad News
 * (English (United States))" → "Bad News"), then also removes the other
 * suffix forms seen in browsers: a short name ("Eddy (English (US))") and the
 * Windows style ("Microsoft David - English (United States)"). Only a suffix
 * naming the voice's own locale is removed. Quality designations such as
 * "(Enhanced)" and "(Premium)" are kept, so "Ava (Premium)" never matches
 * "Ava". Finally applies normalizeVoiceText().
 */
export function normalizeVoiceName(voice: SpeechVoice): string {
  let name = normalizeVoiceText(voiceDisplayName(voice));
  for (const langName of standardLanguageNames(voice.lang)) {
    const n = normalizeVoiceText(langName);
    for (const suffix of [` (${n})`, ` - ${n}`]) {
      if (name.endsWith(suffix)) {
        name = name.slice(0, -suffix.length).trim();
      }
    }
  }
  return name;
}

/**
 * The vendor a voice's own identifiers name, or 'unknown'. Restricted
 * patterns only, never free substrings:
 * - Apple: voiceURI is an Apple identifier ("com.apple.…", as in Safari), or
 *   ends in one after a URN prefix ("…:com.apple.…"; the Firefox form, which
 *   is unverified).
 * - Microsoft: the name or voiceURI starts with the word "Microsoft" (Chrome
 *   and Edge on Windows).
 * - Google: the name starts with the word "Google" (Chrome's online voices).
 * Chrome on macOS reports voiceURI as the bare name, so it's 'unknown' there.
 */
export function inferVoiceVendor(voice: SpeechVoice): VoiceVendor | 'unknown' {
  const uri = voice.voiceURI.trim().toLowerCase();
  const name = normalizeVoiceText(voice.name);
  if (/(^|:)com\.apple\./.test(uri)) return 'apple';
  if (/^microsoft\s/.test(name) || /^microsoft\s/.test(uri)) return 'microsoft';
  if (/^google\s/.test(name)) return 'google';
  return 'unknown';
}

/**
 * The current platform, used only as supporting evidence (see
 * checkVoiceEligibility). Prefers User-Agent Client Hints
 * (navigator.userAgentData.platform), then navigator.platform, then the
 * user-agent string. 'unknown' when it can't tell: name-only matches then need
 * vendor evidence from the voice itself.
 */
export function detectVoicePlatform(
  nav: Navigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): VoicePlatform | 'unknown' {
  if (!nav) return 'unknown';
  const hinted = ((nav as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? '');
  const platform = (hinted || nav.platform || '').toLowerCase();
  const ua = (nav.userAgent || '').toLowerCase();
  if (platform.includes('android') || ua.includes('android')) return 'android';
  if (platform.includes('chrome os') || platform.includes('cros') || /\bcros\b/.test(ua)) return 'chromeos';
  if (/iphone|ipod/.test(platform) || /iphone|ipod/.test(ua) || platform === 'ios') return 'ios';
  if (platform.includes('ipad') || ua.includes('ipad')) return 'ipados';
  if (platform.startsWith('mac')) {
    // iPadOS Safari reports a Mac platform, but has a touch screen
    return (nav.maxTouchPoints ?? 0) > 1 ? 'ipados' : 'macos';
  }
  if (platform.startsWith('win')) return 'windows';
  if (platform.includes('linux')) return 'linux';
  if (ua.includes('mac os x')) return 'macos';
  if (ua.includes('windows')) return 'windows';
  if (ua.includes('linux')) return 'linux';
  return 'unknown';
}

export interface VoiceEligibility {
  eligible: boolean;
  normalizedName: string;
  vendor: VoiceVendor | 'unknown';
  /** The blocklist entry that matched, if any. */
  entry?: VoiceBlocklistEntry;
  matchedBy?: 'identifier' | 'name' | 'alias';
}

interface BlocklistIndex {
  byIdentifier: Map<string, VoiceBlocklistEntry>;
  byName: Map<string, { entry: VoiceBlocklistEntry, matchedBy: 'name' | 'alias' }[]>;
}

let blocklistIndex: BlocklistIndex | undefined;

/** Lookup tables for every entry in every platform's blocklist, built once. */
function getBlocklistIndex(): BlocklistIndex {
  if (!blocklistIndex) {
    const index: BlocklistIndex = { byIdentifier: new Map(), byName: new Map() };
    const addName = (name: string, entry: VoiceBlocklistEntry, matchedBy: 'name' | 'alias') => {
      const key = normalizeVoiceText(name);
      index.byName.set(key, [...(index.byName.get(key) ?? []), { entry, matchedBy }]);
    };
    for (const entry of Object.values(VOICE_BLOCKLISTS).flat()) {
      entry.identifiers?.forEach(id => index.byIdentifier.set(id.trim().toLowerCase(), entry));
      addName(entry.name, entry, 'name');
      entry.aliases?.forEach(alias => addName(alias, entry, 'alias'));
    }
    blocklistIndex = index;
  }
  return blocklistIndex;
}

const eligibilityCache = new WeakMap<SpeechVoice,
  { platform: VoicePlatform | 'unknown', result: VoiceEligibility }>();

/**
 * Whether a voice may be offered and used. Matching order:
 *
 * 1. Vendor identifier: voiceURI exactly equals (ignoring case) a verified
 *    identifier in an entry. Blocked.
 * 2. Name or alias: the normalized name exactly equals an entry's normalized
 *    name or alias, and the vendor agrees:
 *    - the voice's own identifiers name a vendor (inferVoiceVendor): blocked
 *      only if it's the entry's vendor, so a similarly named voice from
 *      another vendor is kept;
 *    - they don't ('unknown'): blocked only if the current platform is one of
 *      the entry's platforms (supporting evidence) and the voice is local.
 * 3. Otherwise eligible. Ambiguity keeps the voice; unknown voices are kept.
 *
 * Results are cached per voice object and platform.
 */
export function checkVoiceEligibility(voice: SpeechVoice,
  platform: VoicePlatform | 'unknown' = detectVoicePlatform()): VoiceEligibility {
  const cached = eligibilityCache.get(voice);
  if (cached && cached.platform === platform) return cached.result;
  const index = getBlocklistIndex();
  const normalizedName = normalizeVoiceName(voice);
  const vendor = inferVoiceVendor(voice);
  let result: VoiceEligibility = { eligible: true, normalizedName, vendor };
  const byId = index.byIdentifier.get(voice.voiceURI.trim().toLowerCase());
  if (byId) {
    result = { eligible: false, normalizedName, vendor, entry: byId, matchedBy: 'identifier' };
  } else {
    for (const { entry, matchedBy } of index.byName.get(normalizedName) ?? []) {
      const vendorAgrees = vendor === 'unknown'
        ? platform !== 'unknown' && entry.platforms.includes(platform) && voice.localService
        : vendor === entry.vendor;
      if (vendorAgrees) {
        result = { eligible: false, normalizedName, vendor, entry, matchedBy };
        break;
      }
    }
  }
  eligibilityCache.set(voice, { platform, result });
  return result;
}

/** The eligible voices of a list, in their original order. */
export function eligibleVoices(voices: readonly SpeechVoice[],
  platform: VoicePlatform | 'unknown' = detectVoicePlatform()): SpeechVoice[] {
  return voices.filter(v => checkVoiceEligibility(v, platform).eligible);
}

// ---------------------------------------------------------------------------
// Preferences: one saved voice per speech language
// ---------------------------------------------------------------------------

const VOICE_PREFS_KEY = 'paracharts:voicePreferences:v1';

/**
 * Persisted to localStorage, never to the chart: a voice is a device-specific
 * user preference, not an authoring property. voiceURI is stored rather than
 * an index, since voice order and availability vary by browser and device.
 */
interface StoredVoicePrefs {
  /** Speech language (e.g. 'en-US') → voiceURI. Absent means the default voice. */
  voiceURIByLang?: Record<string, string>;
  /**
   * VOICE SELECTION (language dropdown): speech language → chosen voice locale
   * (e.g. 'en-GB'). Absent means the browser-preferred locale.
   */
  localeByLang?: Record<string, string>;
  /** HOSTED VOICES: the "Use downloaded voices" checkbox */
  useHostedVoices?: boolean;
  /**
   * HOSTED VOICES: voice and locale choices made while downloaded voices are
   * on, kept apart from the system ones, so switching back and forth doesn't
   * make either saved voice look "unavailable"
   */
  hostedVoiceURIByLang?: Record<string, string>;
  hostedLocaleByLang?: Record<string, string>;
}

class VoicePrefManager extends PreferenceManager<StoredVoicePrefs> {
  constructor() {
    super(VOICE_PREFS_KEY);
  }

  // HOSTED VOICES: get/set and getLocale/setLocale read and write the hosted
  // maps while downloaded voices are in use, else the system maps
  protected get _voiceKey() {
    return hostedVoices.provider ? 'hostedVoiceURIByLang' as const : 'voiceURIByLang' as const;
  }

  protected get _localeKey() {
    return hostedVoices.provider ? 'hostedLocaleByLang' as const : 'localeByLang' as const;
  }

  /** Saved voiceURI for a language, or '' for the default voice. */
  get(lang: string): string {
    return this.load()[this._voiceKey]?.[lang] ?? '';
  }

  /** Save a voiceURI for a language; '' clears it (default voice). */
  set(lang: string, voiceURI: string) {
    const key = this._voiceKey;
    this.save({ [key]: setOrDelete(this.load()[key], lang, voiceURI) });
  }

  /** Saved voice locale for a language, or '' for the browser-preferred one. */
  getLocale(lang: string): string {
    return this.load()[this._localeKey]?.[lang] ?? '';
  }

  /** Save a voice locale for a language; '' clears it. */
  setLocale(lang: string, locale: string) {
    const key = this._localeKey;
    this.save({ [key]: setOrDelete(this.load()[key], lang, locale) });
  }

  /** HOSTED VOICES: whether the user switched downloaded voices on */
  get useHostedVoices(): boolean {
    return !!this.load().useHostedVoices;
  }

  set useHostedVoices(on: boolean) {
    this.save({ useHostedVoices: on });
  }
}

function setOrDelete(map: Record<string, string> | undefined, key: string, value: string) {
  const copy = { ...map };
  if (value) {
    copy[key] = value;
  } else {
    delete copy[key];
  }
  return copy;
}

export const voicePrefs = new VoicePrefManager();

// HOSTED VOICES: restore the user's checkbox choice. Has an effect only once
// a page offers hosted voices (hostedVoices.offer); then they load at once,
// without opening the dialog.
hostedVoices.setEnabled(voicePrefs.useHostedVoices);

// ---------------------------------------------------------------------------
// Locales: the language dropdown
// ---------------------------------------------------------------------------

const primaryLang = (lang: string) => lang.toLowerCase().split(/[-_]/)[0];
const normLang = (lang: string) => lang.toLowerCase().replace('_', '-');
const sameLang = (a: string, b: string) => normLang(a) === normLang(b);

/**
 * VOICE SELECTION: every locale that has at least one voice (local or remote),
 * as reported by the voices (e.g. 'en-US', 'en-GB', 'fr-FR'). Locales in the
 * speech language come first, then the rest; alphabetical by display name
 * within each.
 *
 * VOICE BLOCKLIST: only eligible voices count, so a locale whose voices are
 * all blocklisted isn't listed. Like every resolution function below, it
 * accepts the raw or the eligible inventory and applies eligibility itself
 * (idempotent), so no path can skip the filter.
 */
export function voiceLocales(lang: string, voices: readonly SpeechVoice[] = voiceInventory.rawVoices): string[] {
  voices = eligibleVoices(voices);
  const primary = primaryLang(lang);
  const locales = [...new Set(voices.map(v => v.lang))];
  const rank = (locale: string) => primaryLang(locale) === primary ? 0 : 1;
  // Each locale's name worked out once, before sorting, not twice per
  // comparison (languageName() explains the cost)
  const names = new Map(locales.map(locale => [locale, languageName(locale)]));
  return locales.sort((a, b) => rank(a) - rank(b) || names.get(a)!.localeCompare(names.get(b)!));
}

/**
 * VOICE SELECTION: the locale to use when the user hasn't chosen one, taken
 * from the browser's language settings (navigator.languages, in order).
 *
 * The chart text is in `lang` (e.g. 'en-US'), so the browser preference is
 * used only within that language: a browser set to en-GB picks British
 * voices, but a browser set to fr-FR doesn't make an English chart speak with
 * a French voice. Falls back to the speech language's own locale, then any
 * locale of the same language, then the first locale with voices.
 */
// VOICE BLOCKLIST: default is now the raw inventory; voiceLocales() filters
export function defaultLocale(lang: string, voices: readonly SpeechVoice[] = voiceInventory.rawVoices): string {
  const locales = voiceLocales(lang, voices);
  const primary = primaryLang(lang);
  const browserLangs = typeof navigator !== 'undefined'
    ? (navigator.languages?.length ? navigator.languages : [navigator.language])
    : [];
  for (const browserLang of browserLangs) {
    if (primaryLang(browserLang) !== primary) continue;
    const exact = locales.find(l => sameLang(l, browserLang));
    if (exact) return exact;
  }
  return locales.find(l => sameLang(l, lang))
    ?? locales.find(l => primaryLang(l) === primary)
    ?? locales[0]
    ?? lang;
}

/**
 * VOICE SELECTION: the locale shown in the language dropdown: the saved one
 * (if it still has voices), else the saved voice's own locale, else the
 * browser-preferred default.
 */
export function selectedLocale(lang: string, voices: readonly SpeechVoice[] = voiceInventory.rawVoices): string {
  // VOICE BLOCKLIST: a blocklisted saved voice doesn't decide the locale
  voices = eligibleVoices(voices);
  const locales = voiceLocales(lang, voices);
  const saved = voicePrefs.getLocale(lang);
  if (saved && locales.some(l => sameLang(l, saved))) return saved;
  const savedVoice = voices.find(v => v.voiceURI === voicePrefs.get(lang));
  if (savedVoice) return savedVoice.lang;
  return defaultLocale(lang, voices);
}

// ---------------------------------------------------------------------------
// Resolution: which voice an utterance should use
// ---------------------------------------------------------------------------

/**
 * - `unknown`: no voices reported yet (still loading, or the browser never
 *   lists them); the utterance voice is left unset, as before this feature
 * - `selected`: the saved voice is available and used
 * - `default`: the default voice for the selected locale, a local voice
 * - `unavailable`: the saved voice isn't available; the default used instead
 * - `no-local`: no local voice exists, and nothing remote was chosen explicitly
 */
export type VoiceStatus = 'unknown' | 'selected' | 'default' | 'unavailable' | 'no-local';

export interface VoiceResolution {
  voice: SpeechVoice | null;
  status: VoiceStatus;
  /** False only when speaking would mean an implicit remote voice. */
  canSpeak: boolean;
}

let hasWarnedNoLocal = false;

/**
 * VOICE SELECTION: the default (local) voice for a locale: the locale's local
 * voice marked `default`, else its first local voice by name. Null if the
 * locale has no local voices.
 */
// VOICE BLOCKLIST: default is now the raw inventory; voicesForLocale() filters,
// so a blocklisted locale or system default is never chosen
export function defaultVoiceForLocale(locale: string,
  voices: readonly SpeechVoice[] = voiceInventory.rawVoices): SpeechVoice | null {
  const local = voicesForLocale(locale, voices).local;
  return local.find(v => v.default) ?? local[0] ?? null;
}

/**
 * Pick the voice for `lang`, honoring the saved preference.
 *
 * Local-only policy: the default voice never resolves to a remote voice. A
 * remote voice is used only when the user explicitly selected it. The browser's
 * own default (an utterance with no voice) may be remote (e.g. Chrome's online
 * voices), so the default is resolved to an explicit local voice instead: the
 * default voice of the selected locale (see selectedLocale), else a local
 * voice anywhere in the speech language, else any local default voice, else
 * any local voice.
 *
 * VOICE BLOCKLIST: only eligible voices are considered. A blocklisted voice is
 * never chosen automatically, even as the system or locale default. A saved
 * voice that is now blocklisted is treated like a missing one: status
 * 'unavailable' and a local fallback, never a remote one. The saved
 * preference isn't overwritten. If every local voice is blocklisted, the
 * status is 'no-local'.
 */
export function resolveVoice(lang: string, savedURI = voicePrefs.get(lang),
  voices: readonly SpeechVoice[] = voiceInventory.rawVoices): VoiceResolution {
  // VOICE BLOCKLIST: "no voices reported" is decided before filtering, so an
  // all-blocklisted inventory gives 'no-local', not 'unknown'
  if (!voices.length) {
    return { voice: null, status: 'unknown', canSpeak: true };
  }
  voices = eligibleVoices(voices);
  let isSavedMissing = false;
  if (savedURI) {
    const saved = voices.find(v => v.voiceURI === savedURI);
    if (saved) {
      return { voice: saved, status: 'selected', canSpeak: true };
    }
    isSavedMissing = true;
  }
  const local = voices.filter(v => v.localService);
  const primary = primaryLang(lang);
  const voice = defaultVoiceForLocale(selectedLocale(lang, voices), voices)
    ?? local.find(v => v.default && primaryLang(v.lang) === primary)
    ?? local.find(v => primaryLang(v.lang) === primary)
    ?? local.find(v => v.default)
    ?? local[0]
    ?? null;
  if (!voice) {
    // Resolution runs per utterance and per dialog render, so warn only once
    if (!hasWarnedNoLocal) {
      hasWarnedNoLocal = true;
      log.warn('No local speech synthesis voice is available; not using a remote voice implicitly.');
    }
    return { voice: null, status: 'no-local', canSpeak: false };
  }
  return { voice, status: isSavedMissing ? 'unavailable' : 'default', canSpeak: true };
}

// ---------------------------------------------------------------------------
// Presentation: the voice dropdown
// ---------------------------------------------------------------------------

/**
 * VOICE SELECTION (subdivision names): English names for the Unicode
 * subdivision codes (`-u-sd-…`) seen in voice locales. Intl has no subdivision
 * names, so this small table supplies them. macOS uses en-GB-u-sd-gbsct for
 * its Scottish voice (Fiona); Wales and England are included as likely
 * siblings. These are their names in the language files
 * (cpanel.tabs.audio.voices_dialog.places) as well as in English.
 */
const SUBDIVISION_NAMES: Record<string, string> = {
  gbsct: 'Scotland',
  gbwls: 'Wales',
  gbeng: 'England',
};

/**
 * Display name for a locale, as the browser names it in dialect form:
 * 'American English' for en-US, 'British English' for en-GB, falling back to
 * the code.
 *
 * VOICE SELECTION (subdivision names): Intl.DisplayNames throws on a tag with
 * Unicode extensions, so en-GB-u-sd-gbsct used to fall back to the raw code.
 * The language is now named from the base tag (en-GB), and a subdivision
 * (`sd`) is added in parentheses: 'British English (Scotland)'. An unknown
 * subdivision code is shown as itself: 'British English (sd-xxxx)'. Other
 * extensions are ignored.
 *
 * `placeName` gives a subdivision's name in another language, from its English.
 */
export function languageName(
  lang: string, displayLocale = 'en', placeName?: (english: string) => string,
): string {
  // Only the few tags with a subdivision need it. They aren't remembered,
  // since a translation can change.
  if (placeName && /[-_]sd[-_]/i.test(lang)) return nameLanguage(lang, displayLocale, placeName);
  // WORKED OUT ONCE: this was the biggest cost of a chart load in a CPU
  // profile (about 90 ms per load in headless Chromium, more than the rest
  // of ParaCharts' own code together). It made a new Intl.DisplayNames,
  // which is slow to make, on every call, and voiceLocales() called it twice
  // per comparison in its sort: 302 of them to sort 30 locales, again every
  // time voiceLocales() ran (defaultLocale(), selectedLocale(),
  // resolveVoice(), and Voice Options' render all call it). A name never
  // changes for a given tag and display language, so each is remembered,
  // and one Intl.DisplayNames per display language is kept.
  // (src/tests/unit/voices.test.ts, "languageName, worked out once")
  const key = `${displayLocale}\u0000${lang}`;
  const known = languageNames.get(key);
  if (known !== undefined) return known;
  const name = nameLanguage(lang, displayLocale);
  languageNames.set(key, name);
  return name;
}

// languageName()'s remembered names, by display language and tag
const languageNames = new Map<string, string>();

// languageName()'s work, for a name not yet remembered
function nameLanguage(
  lang: string, displayLocale: string, placeName = (english: string) => english,
): string {
  try {
    const locale = new Intl.Locale(lang.replace(/_/g, '-'));
    const name = languageDisplayNames(displayLocale).of(locale.baseName) ?? locale.baseName;
    const sd = locale.toString().match(/-u(?:-[a-z0-9]{3,8})*?-sd-([a-z0-9]{3,8})/i)?.[1]?.toLowerCase();
    if (!sd) return name;
    const place = SUBDIVISION_NAMES[sd];
    return `${name} (${place ? placeName(place) : `sd-${sd}`})`;
  } catch {
    return lang;
  }
}

/**
 * VOICE SELECTION: the voices of one locale, local and remote kept apart,
 * each sorted by name. VOICE BLOCKLIST: eligible voices only.
 */
export function voicesForLocale(locale: string, voices: readonly SpeechVoice[] = voiceInventory.rawVoices) {
  const inLocale = eligibleVoices(voices).filter(v => sameLang(v.lang, locale))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    local: inLocale.filter(v => v.localService),
    remote: inLocale.filter(v => !v.localService),
  };
}

/**
 * VOICE SELECTION: a voice's name without a redundant locale suffix. Some
 * browsers name voices like "Eddy (English (United States))"; once the
 * language dropdown has chosen the locale, the suffix only adds noise. Only a
 * suffix that exactly matches the locale's standard display name is removed,
 * so distinguishing suffixes like "(Enhanced)" are kept.
 */
export function voiceDisplayName(voice: SpeechVoice): string {
  let standardName = voice.lang;
  try {
    // The kept formatter (languageDisplayNames() explains), not a new one
    // for every voice: normalizeVoiceName() calls this for each voice the
    // eligibility check sees
    // ('long' is the default style; named, so this shares the formatter
    // standardLanguageNames() uses for its long names)
    standardName = languageDisplayNames('en', { languageDisplay: 'standard', style: 'long' })
      .of(voice.lang.replace('_', '-')) ?? voice.lang;
  } catch {}
  const suffix = ` (${standardName})`;
  return voice.name.endsWith(suffix) ? voice.name.slice(0, -suffix.length) : voice.name;
}

// ---------------------------------------------------------------------------
// VOICE BLOCKLIST: development-only diagnostics
// ---------------------------------------------------------------------------

/**
 * In development builds only, `window.paraVoices` in the browser console:
 * - `paraVoices.table()`: the raw inventory with eligibility (as logged on load)
 * - `paraVoices.excluded()`: the excluded voices only
 * - `paraVoices.preview('Bad News')`: speak a sample with any voice, including
 *   an excluded one, by voiceURI or name (case-insensitive, normalized), to
 *   evaluate blocklist decisions without editing code
 * - `paraVoices.stop()`: stop the preview
 * - `paraVoices.timing()`: log the downloaded voices' timing (each sentence's
 *   stages, and the time to first audio) to the console; `timing(false)`
 *   stops it (voice_timing.ts)
 * import.meta.env.DEV is false in production builds, so this block is removed
 * from them. The preview cancels any other speech on the page.
 */
if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { paraVoices: unknown }).paraVoices = {
    table: () => logVoiceInventory(),
    excluded: () => voiceDiagnostics().filter(row => !row.eligible),
    preview: (nameOrURI: string, text = 'The line chart shows revenue from 2005 to 2018, rising by 45 percent.') => {
      if (!voiceInventory.isSupported) return;
      const key = normalizeVoiceText(nameOrURI);
      const raw = voiceInventory.rawVoices;
      const voice = raw.find(v => v.voiceURI === nameOrURI)
        ?? raw.find(v => normalizeVoiceText(v.name) === key || normalizeVoiceName(v) === key);
      if (!voice) {
        console.warn(`paraVoices.preview: no voice named "${nameOrURI}"`);
        return;
      }
      // SPEECH PROVIDER: speaks through the Web Speech provider, which keeps
      // the utterance alive (UTTERANCE GC FIX)
      webSpeechProvider.cancel();
      webSpeechProvider.speak(text, { voice, lang: voice.lang, rate: 1, pitch: 1, volume: 1 }, {});
      return voiceDiagnostics([voice])[0];
    },
    stop: () => {
      webSpeechProvider.cancel();
    },
    timing: (on = true) => {
      setVoiceTiming(on);
      return `downloaded voice timing ${on ? 'on' : 'off'}`;
    },
  };
}
