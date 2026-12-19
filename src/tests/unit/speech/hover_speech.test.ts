// HOVER SPEECH (interim): a hover popup is spoken once it has stayed up a
// moment, with self-voicing and Speak on hover on
import { describe, it, expect, beforeEach } from 'vitest';
import { HoverSpeech, spokenText, HOVER_REST_MS, type Timers } from '../../../../lib/components/aria_live/hover_speech';

/** Timers the test runs by hand */
class ManualTimers implements Timers {
  protected _next = 1;
  pending = new Map<number, () => void>();
  set(fn: () => void) { const id = this._next++; this.pending.set(id, fn); return id; }
  clear(handle: unknown) { this.pending.delete(handle as number); }
  /** The rest time passes */
  elapse() { const fns = [...this.pending.values()]; this.pending.clear(); fns.forEach(fn => fn()); }
}

const popup = (id: string, text: string) => ({ id, text });

describe('spokenText', () => {
  it('reads a datapoint\'s position as "3 of 12"', () => {
    expect(spokenText('3/12: 2005, 41,000')).toBe('3 of 12: 2005, 41,000');
    // After the series name, on a chart with more than one series
    expect(spokenText('Toyota 3/12: 2005, 41,000')).toBe('Toyota 3 of 12: 2005, 41,000');
    // Not a date or a fraction elsewhere in the text
    expect(spokenText('3/12: sales 1/2 of 2004')).toBe('3 of 12: sales 1/2 of 2004');
  });

  it('reads each line as a sentence', () => {
    expect(spokenText('Toyota: 2005, 41,000\nHonda: 2005, 38,000\n'))
      .toBe('Toyota: 2005, 41,000. Honda: 2005, 38,000');
    expect(spokenText('3/12: 2005, 41,000.\nRecord high')).toBe('3 of 12: 2005, 41,000. Record high');
  });
});

describe('HoverSpeech', () => {
  let timers: ManualTimers;
  let said: string[];
  let speech: HoverSpeech;

  beforeEach(() => {
    timers = new ManualTimers();
    said = [];
    speech = new HoverSpeech(text => said.push(text), HOVER_REST_MS, timers);
  });

  it('speaks a hover popup once it has stayed up', () => {
    speech.update([popup('dp-1', '3/12: 2005, 41,000')], true);
    expect(said).toEqual([]);
    timers.elapse();
    expect(said).toEqual(['3 of 12: 2005, 41,000']);
  });

  it('says nothing for a popup gone before the rest is up', () => {
    speech.update([popup('dp-1', 'a')], true);
    speech.update([], true);
    timers.elapse();
    expect(said).toEqual([]);
  });

  it('speaks only the newest, when the pointer moves on first', () => {
    speech.update([popup('dp-1', 'first')], true);
    speech.update([popup('dp-2', 'second')], true);
    timers.elapse();
    expect(said).toEqual(['second']);
  });

  it('doesn\'t repeat a popup redrawn as it follows the pointer', () => {
    speech.update([popup('dp-1', 'a')], true);
    speech.update([popup('dp-1', 'a')], true);
    timers.elapse();
    speech.update([popup('dp-1', 'a')], true);
    timers.elapse();
    expect(said).toEqual(['a']);
  });

  it('speaks a popup again after the pointer left it and came back', () => {
    speech.update([popup('dp-1', 'a')], true);
    timers.elapse();
    speech.update([], true);
    speech.update([popup('dp-1', 'a')], true);
    timers.elapse();
    expect(said).toEqual(['a', 'a']);
  });

  it('is silent while hover speech is off, and drops what it was waiting to say', () => {
    speech.update([popup('dp-1', 'a')], false);
    timers.elapse();
    speech.update([popup('dp-2', 'b')], true);
    speech.update([popup('dp-2', 'b')], false);
    timers.elapse();
    expect(said).toEqual([]);
  });

  it('dispose() stops waiting', () => {
    speech.update([popup('dp-1', 'a')], true);
    speech.dispose();
    timers.elapse();
    expect(said).toEqual([]);
  });
});
