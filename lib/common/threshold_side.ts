import type { ThresholdAnnotation } from '@fizz/chartsignal-internal';

/**
 * The side of a threshold that matters, which descriptions and announcements
 * name, and its Morse code plays on: the one its author says is better
 * (`polarity`), or above it if they don't say. For a vertical one, above is to
 * its right, and below to its left.
 */
export function betterSide(polarity: ThresholdAnnotation['polarity']): 'above' | 'below' {
  return polarity === 'below-is-better' ? 'below' : 'above';
}
