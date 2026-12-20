// VOICE LOCATIONS: the site offers the downloaded voices with the public
// offerDownloadedVoices() (or a chart's attributes, or the chart API); the
// locations are not chart settings
import { describe, it, expect, afterEach } from 'vitest';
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
