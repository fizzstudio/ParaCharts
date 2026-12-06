// SPEECH PROVIDER: tests for the Web Speech
// provider (against a stubbed speechSynthesis) and for Voicing, the ParaCharts
// adapter, driven by a mock provider. Nothing here depends on the voices or
// speech engine of the machine running the tests.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WebSpeechProvider, boundaryTokenLength } from '../../../lib/speech/web_speech_provider';
import type { SpeechVoice } from '../../../lib/speech/types';
import { Voicing, type WordHighlight } from '../../../lib/components/aria_live/voicing';
import { MockSpeechProvider } from './mock_speech_provider';

// "over time from 2005 to 2018." as Chrome on macOS reports it: the year
// range is one 12-character token
const RANGE_TEXT = 'over time from 2005 to 2018.';

describe('boundaryTokenLength', () => {
  it('trusts a token length (Chrome), including a merged range', () => {
    expect(boundaryTokenLength(RANGE_TEXT, 10, 4)).toBe(4);   // "from"
    expect(boundaryTokenLength(RANGE_TEXT, 15, 12)).toBe(12); // "2005 to 2018"
  });

  it('ignores a "characters left" length and uses the run of non-space characters', () => {
    expect(boundaryTokenLength(RANGE_TEXT, 10, RANGE_TEXT.length - 10)).toBe(4);
  });

  it('falls back to the run of non-space characters when charLength is 0 or missing', () => {
    expect(boundaryTokenLength(RANGE_TEXT, 15, 0)).toBe(4);
    expect(boundaryTokenLength(RANGE_TEXT, 15, undefined)).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// WebSpeechProvider against a stubbed window.speechSynthesis
// ---------------------------------------------------------------------------

class FakeUtterance {
  rate = 1; lang = ''; pitch = 1; volume = 1;
  voice: unknown = null;
  onboundary: ((e: unknown) => void) | null = null;
  onend: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  listeners: Record<string, (() => void)[]> = {};
  constructor(public text: string) {}
  addEventListener(type: string, listener: () => void) {
    (this.listeners[type] ??= []).push(listener);
  }
}

describe('WebSpeechProvider', () => {
  let synth: {
    speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>;
    pause: ReturnType<typeof vi.fn>; resume: ReturnType<typeof vi.fn>;
    getVoices: () => unknown[]; addEventListener: ReturnType<typeof vi.fn>;
    speaking: boolean; paused: boolean;
  };
  const provider = new WebSpeechProvider();

  beforeEach(() => {
    synth = {
      speak: vi.fn(), cancel: vi.fn(), pause: vi.fn(), resume: vi.fn(),
      getVoices: () => [{ name: 'Samantha', voiceURI: 'Samantha', lang: 'en-US', localService: true, default: true }],
      addEventListener: vi.fn(),
      speaking: false, paused: false,
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth });
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
  });

  const options = { voice: null, lang: 'en-US', rate: 1.5, pitch: 0.8, volume: 0.5 };

  it('builds the utterance from the options and speaks it', () => {
    const handle = provider.speak('Hello', options, {}) as unknown as FakeUtterance;
    expect(synth.speak).toHaveBeenCalledWith(handle);
    expect(handle.text).toBe('Hello');
    expect([handle.lang, handle.rate, handle.pitch, handle.volume]).toEqual(['en-US', 1.5, 0.8, 0.5]);
    expect(handle.voice).toBeNull();
  });

  it('assigns a Web Speech voice, but not a voice from another provider', () => {
    const native = synth.getVoices()[0] as SpeechVoice;
    const own = provider.speak('a', { ...options, voice: native }, {}) as unknown as FakeUtterance;
    expect(own.voice).toBe(native);
    const other: SpeechVoice = {
      voiceURI: 'fizz-speech:kitten/en-US/a', name: 'A', lang: 'en-US',
      localService: true, default: false, provider: 'kitten',
    };
    const foreign = provider.speak('a', { ...options, voice: other }, {}) as unknown as FakeUtterance;
    expect(foreign.voice).toBeNull();
  });

  it('maps boundary events to source ranges, with the token-length rules', () => {
    const onBoundary = vi.fn();
    const u = provider.speak(RANGE_TEXT, options, { onBoundary }) as unknown as FakeUtterance;
    u.onboundary!({ name: 'word', charIndex: 15, charLength: 12 });
    u.onboundary!({ name: 'word', charIndex: 10, charLength: 0 });
    u.onboundary!({ name: 'sentence', charIndex: 0, charLength: 28 });
    expect(onBoundary.mock.calls.map(c => c[0])).toEqual([
      { kind: 'word', start: 15, length: 12 },
      { kind: 'word', start: 10, length: 4 },
      { kind: 'sentence', start: 0, length: 4 },
    ]);
  });

  it('passes end and error through, and keeps the utterance until either (UTTERANCE GC FIX)', () => {
    const onEnd = vi.fn();
    const onError = vi.fn();
    const u = provider.speak('a', options, { onEnd, onError }) as unknown as FakeUtterance;
    expect(u.listeners.end).toHaveLength(1);
    expect(u.listeners.error).toHaveLength(1);
    u.onend!({});
    u.onerror!({ error: 'interrupted' });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith('interrupted');
  });

  it('delegates voices, voiceschanged, cancel, pause, resume and state', () => {
    expect(provider.voices().map(v => v.name)).toEqual(['Samantha']);
    const listener = () => {};
    provider.onVoicesChanged(listener);
    expect(synth.addEventListener).toHaveBeenCalledWith('voiceschanged', listener);
    provider.cancel();
    provider.pause();
    provider.resume();
    expect([synth.cancel, synth.pause, synth.resume].map(f => f.mock.calls.length)).toEqual([1, 1, 1]);
    synth.speaking = true;
    synth.paused = true;
    expect([provider.speaking, provider.paused]).toEqual([true, true]);
  });

  it('is unsupported, speaking nothing, without speechSynthesis', () => {
    delete (window as unknown as { speechSynthesis?: unknown }).speechSynthesis;
    expect(provider.isSupported).toBe(false);
    expect(provider.speak('a', options, {})).toBeNull();
    expect(provider.voices()).toEqual([]);
    expect([provider.speaking, provider.paused]).toEqual([false, false]);
  });
});

// ---------------------------------------------------------------------------
// Voicing (the ParaCharts adapter) on the mock provider
// ---------------------------------------------------------------------------

describe('Voicing on a mock provider', () => {
  let speech: MockSpeechProvider;
  let notices: [string, unknown][];
  let voicing: Voicing;

  // Two phrases. Phrase A ends after "2018. " (29 characters).
  const MSG = 'over time from 2005 to 2018. The 4 lines show similar trajectories.';
  const A = { phrasecode: 'A', start: 0, end: 29 };
  const B = { phrasecode: 'B', start: 29, end: MSG.length };

  beforeEach(() => {
    speech = new MockSpeechProvider();
    notices = [];
    const paraState = { postNotice: (key: string, value: unknown) => notices.push([key, value]) };
    voicing = new Voicing(paraState as never, speech);
  });

  it('speaks with the current settings', () => {
    voicing.lang = 'en-GB';
    voicing.rate = 1.25;
    void voicing.speak(MSG, [A, B] as never);
    expect(speech.last.text).toBe(MSG);
    expect(speech.last.options).toMatchObject({ lang: 'en-GB', rate: 1.25, pitch: 1, volume: 1 });
  });

  it('posts landmarkStart once per phrase and phrase-relative wordStart', () => {
    void voicing.speak(MSG, [A, B] as never);
    speech.boundary(0, 4);    // "over"
    speech.boundary(15, 12);  // "2005 to 2018", one token
    speech.boundary(29, 3);   // "The", phrase B
    speech.boundary(33, 1, 'sentence');
    expect(notices).toEqual([
      ['landmarkStart', A],
      ['wordStart', { phrasecode: 'A', offset: 0, length: 4 } satisfies WordHighlight],
      ['wordStart', { phrasecode: 'A', offset: 15, length: 12 }],
      ['landmarkStart', B],
      ['wordStart', { phrasecode: 'B', offset: 0, length: 3 }],
    ]);
    expect(voicing.highlightIndex).toBe(1);
  });

  it('caps a token at the end of its phrase', () => {
    void voicing.speak(MSG, [A, B] as never);
    speech.boundary(27, 10);
    expect(notices.at(-1)).toEqual(['wordStart', { phrasecode: 'A', offset: 27, length: 2 }]);
  });

  it('clears the phrase index for a boundary outside every phrase', () => {
    void voicing.speak(MSG, [A] as never);
    speech.boundary(0, 4);
    speech.boundary(40, 5);
    expect(voicing.highlightIndex).toBeNull();
    expect(notices.filter(([key]) => key === 'wordStart')).toHaveLength(1);
  });

  it('ends: posts wordEnd and landmarkEnd, resolves, and stops counting as speaking', async () => {
    const done = voicing.speak(MSG, [A, B] as never);
    expect(voicing.isSpeaking).toBe(true);
    speech.end();
    await done;
    expect(notices).toEqual([['wordEnd', null], ['landmarkEnd', null]]);
    expect(voicing.isSpeaking).toBe(false);
  });

  // STUCK SPEAKING FIX: stopped or replaced speech ends with an
  // 'interrupted' error, not end; it must still stop counting as speaking
  it('an interrupted utterance resolves and stops counting as speaking, without notices', async () => {
    const done = voicing.speak(MSG, [A, B] as never);
    speech.boundary(0, 4);
    voicing.shutUp();
    notices = [];
    speech.error('interrupted');
    await done;
    expect(voicing.isSpeaking).toBe(false);
    expect(notices).toEqual([]);
  });

  it('a replaced utterance\'s interrupted error doesn\'t end or clear the new one', async () => {
    const first = voicing.speak(MSG, [A, B] as never);
    const firstUtterance = speech.last;
    void voicing.speak(MSG, [A, B] as never);
    speech.boundary(0, 4);
    notices = [];
    speech.error('interrupted', firstUtterance);
    await first;
    expect(voicing.isSpeaking).toBe(true);
    expect(notices).toEqual([]);
    speech.end();
    expect(voicing.isSpeaking).toBe(false);
  });

  it('counts an utterance once if both error and end arrive', () => {
    void voicing.speak(MSG, [A, B] as never);
    const firstUtterance = speech.last;
    void voicing.speak(MSG, [A, B] as never);
    speech.error('interrupted', firstUtterance);
    speech.end(firstUtterance);
    expect(voicing.isSpeaking).toBe(true);
    speech.end();
    expect(voicing.isSpeaking).toBe(false);
  });

  it('shutUp cancels only while speaking, and clears the word mark', () => {
    voicing.shutUp();
    expect(speech.cancelCount).toBe(0);
    void voicing.speak(MSG, [A, B] as never);
    speech.boundary(0, 4);
    voicing.shutUp();
    expect(speech.cancelCount).toBe(1);
    expect(notices.at(-1)).toEqual(['wordEnd', null]);
    expect(voicing.highlightIndex).toBeNull();
  });

  // Records current behavior: a replaced utterance's handlers stay attached,
  // so its late end still posts notices
  it('cancel and replace: a replaced utterance\'s late end still posts its notices (unchanged behavior)', () => {
    void voicing.speak(MSG, [A, B] as never);
    const first = speech.last;
    void voicing.speak(MSG, [A, B] as never);
    expect(speech.cancelCount).toBe(1);
    notices = [];
    speech.end(first);
    expect(notices).toEqual([['wordEnd', null], ['landmarkEnd', null]]);
  });

  it('speakPhrase: phrase-relative words, wordEnd at the end, no landmark notices', () => {
    voicing.speakPhrase('2005 to 2018 rose', A as never);
    speech.boundary(0, 12);
    speech.boundary(13, 4);
    speech.boundary(0, 30, 'sentence');
    speech.end();
    expect(notices).toEqual([
      ['wordStart', { phrasecode: 'A', offset: 0, length: 12 }],
      ['wordStart', { phrasecode: 'A', offset: 13, length: 4 }],
      ['wordEnd', null],
    ]);
    expect(voicing.isSpeaking).toBe(false);
  });

  describe('preview', () => {
    it('calls onEnd once when it finishes, and posts no notices', () => {
      const onEnd = vi.fn();
      expect(voicing.preview('Hello', onEnd)).toBe(true);
      expect(voicing.isPreviewing).toBe(true);
      speech.end();
      speech.end();
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(voicing.isPreviewing).toBe(false);
      expect(notices).toEqual([]);
    });

    it('calls onEnd on an error', () => {
      const onEnd = vi.fn();
      voicing.preview('Hello', onEnd);
      speech.error('interrupted');
      expect(onEnd).toHaveBeenCalledTimes(1);
    });

    it('calls onEnd once when stopped, and cancels the speech', () => {
      const onEnd = vi.fn();
      voicing.preview('Hello', onEnd);
      voicing.stopPreview();
      speech.end();
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(speech.cancelCount).toBe(1);
    });

    it('calls onEnd once when other speech replaces it, ignoring its late end', () => {
      const onEnd = vi.fn();
      voicing.preview('Hello', onEnd);
      const previewUtterance = speech.last;
      void voicing.speak(MSG, [A, B] as never);
      expect(onEnd).toHaveBeenCalledTimes(1);
      speech.end(previewUtterance);
      expect(onEnd).toHaveBeenCalledTimes(1);
    });
  });

  it('pause, resume and isPaused delegate to the provider', () => {
    voicing.togglePaused();
    expect(speech.paused).toBe(true);
    expect(voicing.isPaused).toBe(true);
    voicing.togglePaused();
    expect(speech.paused).toBe(false);
  });

  it('speaks nothing, and resolves at once, when the provider is unsupported', async () => {
    speech.isSupported = false;
    await voicing.speak(MSG, [A, B] as never);
    expect(voicing.preview('Hello')).toBe(false);
    expect(speech.spoken).toEqual([]);
    expect(voicing.isSpeaking).toBe(false);
  });
});
