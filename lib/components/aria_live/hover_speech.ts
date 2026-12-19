// HOVER SPEECH (interim): with self-voicing on and Speak on hover
// (ui.voicing.isHoverSpoken) on, what a hover popup shows is spoken, shortly
// after it appears. Doug, 2026-12-19: "anything that would create a popup",
// read "just after the popup launches".
//
// INTERIM: this watches the popups ParaView draws (the popup store's 'hover'
// group), so it speaks only while popups are shown on hover, and reads the
// popup's own text. The planned version (_ignore/ai/claude/
// message-router-plan.md) composes each message once and sends it to the
// popup and to speech separately, so speech works with popups off and has
// its own wording. Watching from outside leaves the popup code (Sam's) as
// it is. The settings stay; this module goes when the router comes.

/** How long a hover popup must stay up before it's spoken, in ms */
export const HOVER_REST_MS = 300;

/** What HoverSpeech needs of a popup */
export interface ShownPopup { readonly id: string; readonly text: string }

/** Timers, a parameter so tests can drive them */
export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const realTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * A popup's text as it should be spoken: a datapoint's position "3/12: "
 * as "3 of 12: " (at the start, or after the series name on a chart with
 * more than one series: "Toyota 3/12: "), and its lines (a chord popup
 * has one per series; an annotation's note is on its own line) as
 * sentences.
 */
export function spokenText(text: string): string {
  return text.split('\n')
    .map(line => line.trim().replace(/(^|\s)(\d+)\/(\d+):/, '$1$2 of $3:'))
    .filter(line => line)
    .map((line, i, lines) => i < lines.length - 1 && !/[.!?:;]$/.test(line) ? `${line}.` : line)
    .join(' ');
}

/**
 * Speaks the newest hover popup once it has stayed up HOVER_REST_MS. A
 * popup that goes before then isn't spoken; one that's still the same (the
 * same id and text, as when it follows the pointer) isn't spoken again.
 */
export class HoverSpeech {
  protected _pending: { key: string; handle: unknown } | null = null;
  protected _spoken: string | null = null;

  constructor(protected _speak: (text: string) => void,
    protected _restMs = HOVER_REST_MS, protected _timers: Timers = realTimers) {}

  /**
   * After each redraw: the hover popups now shown, in the order they were
   * added, and whether hover speech is on (self-voicing and Speak on hover)
   */
  update(popups: readonly ShownPopup[], isOn: boolean): void {
    const latest = isOn ? popups.at(-1) : undefined;
    const key = latest ? `${latest.id}\n${latest.text}` : null;
    if (key === null) {
      this._cancel();
      this._spoken = null;
      return;
    }
    if (key === this._spoken || key === this._pending?.key) return;
    this._cancel();
    const text = spokenText(latest!.text);
    this._pending = {
      key,
      handle: this._timers.set(() => {
        this._pending = null;
        this._spoken = key;
        if (text) this._speak(text);
      }, this._restMs),
    };
  }

  /** Stop waiting to speak (the chart is going away) */
  dispose(): void {
    this._cancel();
  }

  protected _cancel(): void {
    if (this._pending) this._timers.clear(this._pending.handle);
    this._pending = null;
  }
}
