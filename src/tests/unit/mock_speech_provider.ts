// SPEECH PROVIDER: a deterministic speech
// provider for unit tests. It speaks nothing; the test drives each
// utterance's boundary, end and error events itself, so ParaCharts'
// synchronization logic can be tested without any real speech engine.

import type {
  SpeechProvider, SpeechVoice, SpeakOptions, SpeechHandlers, SpeechHandle, SpeechBoundary,
} from '../../../lib/speech/types';

export interface MockUtterance {
  text: string;
  options: SpeakOptions;
  handlers: SpeechHandlers;
  handle: SpeechHandle;
}

export class MockSpeechProvider implements SpeechProvider {
  readonly id = 'mock';
  isSupported = true;
  speaking = false;
  paused = false;
  voiceList: SpeechVoice[] = [];
  /** Every speak() call, in order */
  spoken: MockUtterance[] = [];
  cancelCount = 0;
  /** How many times dispose() was called (for downloaded-voice offers) */
  disposeCount = 0;

  dispose() {
    this.disposeCount++;
  }

  voices(): readonly SpeechVoice[] {
    return this.voiceList;
  }

  onVoicesChanged() {}

  speak(text: string, options: SpeakOptions, handlers: SpeechHandlers): SpeechHandle | null {
    if (!this.isSupported) return null;
    const handle = {};
    this.spoken.push({ text, options, handlers, handle });
    this.speaking = true;
    return handle;
  }

  cancel() {
    this.cancelCount++;
    this.speaking = false;
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
  }

  /** The latest utterance */
  get last(): MockUtterance {
    return this.spoken.at(-1)!;
  }

  // Test drivers: fire an utterance's events (the latest by default)

  boundary(start: number, length: number, kind: SpeechBoundary['kind'] = 'word', utterance = this.last) {
    utterance.handlers.onBoundary?.({ kind, start, length });
  }

  end(utterance = this.last) {
    if (utterance === this.last) this.speaking = false;
    utterance.handlers.onEnd?.();
  }

  error(code: string, utterance = this.last) {
    if (utterance === this.last) this.speaking = false;
    utterance.handlers.onError?.(code);
  }
}
