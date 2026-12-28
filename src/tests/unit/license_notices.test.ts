// LICENSE NOTICES in code adapted from other projects: marked @license, since
// the build removes other comments, and with their copyright and license text
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const NOTICES = {
  'lib/audio/AudioEngine.ts': 'julianna-langston',
  'lib/audio/OscillatorAudioEngine.ts': 'julianna-langston',
  'lib/audio/sonifier.ts': 'julianna-langston',
  'lib/components/aria_live/screenreaderbridge.ts': 'Sean Mealin',
};

describe('license notices', () => {
  it.each(Object.entries(NOTICES))('%s has one that the build keeps', (file, author) => {
    const notice = readFileSync(file, 'utf8').match(/\/\*! @license[^]*?\*\//)?.[0];
    expect(notice).toMatch(new RegExp(`Copyright \\(c\\) \\d{4} ${author}`));
    expect(notice).toContain('Permission is hereby granted, free of charge');
    expect(notice).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
  });
});
