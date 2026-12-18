// HANDOVER: when new speech replaces old (say, arrowing to the next point),
// the old can keep playing until the new is ready, then stop between two
// words, with the new starting there, instead of a silent gap while the new
// is made (about 0.35 to 0.5 s). Being tried out (voice_tuning.ts, off by
// default): screen readers silence speech at once on a key press, and fast
// arrowing could play scraps of out-of-date readings, so the old speech is
// never kept more than a short cap, and an explicit stop is still immediate.
//
// Times are on the audio clock (AudioContext.currentTime), in seconds.
// `boundaries` are the old speech's word boundaries still to come (the
// moments between two words, as the provider fires them) and the end of its
// audio.

/**
 * When the old speech stops if the new isn't ready sooner: at the last
 * boundary within `capSec` of `now`, or at once if there's none (rather than
 * mid-word).
 */
export function handoverStop(now: number, boundaries: readonly number[], capSec: number): number {
  const within = boundaries.filter(b => b > now && b <= now + capSec);
  return within.length ? Math.max(...within) : now;
}

/**
 * Where the new speech starts, once it's ready at `readyAt`: the first
 * boundary from then until the old speech's planned stop (`stopAt`), or the
 * stop itself; or `readyAt` if the old speech has already stopped. The old
 * speech is stopped there too.
 */
export function handoverCut(readyAt: number, boundaries: readonly number[], stopAt: number): number {
  if (readyAt >= stopAt) return readyAt;
  const next = boundaries.filter(b => b >= readyAt && b <= stopAt);
  return next.length ? Math.min(...next) : stopAt;
}
