// VOICE LOCATIONS: the site offers the downloaded voices with the public
// offerDownloadedVoices() (or a chart's attributes, or the chart API); the
// locations are not chart settings
import { describe, it, expect, afterEach, vi } from 'vitest';
import { offerDownloadedVoices } from '../../../../lib/paraapi/ui';
import { hostedVoices } from '../../../../lib/speech/hosted_voice';
import { defaultConfig } from '../../../../lib/config/config_defaults';

describe('offering the downloaded voices', () => {
  afterEach(() => hostedVoices.offer(null));

  it('offers them to the page, with no chart needed', () => {
    expect(hostedVoices.isOffered).toBe(false);
    offerDownloadedVoices({ modelsUrl: '/voices/paradee-v1.3/', runtimeUrl: '/voices/ort/' });
    expect(hostedVoices.isOffered).toBe(true);
    // Nothing downloads until a reader switches them on
    expect(hostedVoices.status).toBe('off');
  });

  it('has no chart settings for where they come from', () => {
    expect(Object.keys(defaultConfig.ui.voicing)).not.toContain('downloadedModelsUrl');
    expect(Object.keys(defaultConfig.ui.voicing)).not.toContain('downloadedRuntimeUrl');
  });
});

// INSECURE HTTP: on a page that isn't secure, the voices aren't offered
// (readers never see an option that can't work) unless the site opts in
describe('offering the downloaded voices on a plain-HTTP page', () => {
  afterEach(() => {
    hostedVoices.offer(null);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('doesn\'t offer them, and tells the developer why', () => {
    vi.stubGlobal('isSecureContext', false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    offerDownloadedVoices({ modelsUrl: '/http-voices/', runtimeUrl: '/http-ort/' });
    expect(hostedVoices.isOffered).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/isn't served over HTTPS.*allowInsecureHttp/));
  });

  it('offers them with the site\'s opt-in, and says so', () => {
    vi.stubGlobal('isSecureContext', false);
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    offerDownloadedVoices({ modelsUrl: '/http-voices-2/', runtimeUrl: '/http-ort-2/', allowInsecureHttp: true });
    expect(hostedVoices.isOffered).toBe(true);
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/insecure HTTP.*still checked/));
  });
});
