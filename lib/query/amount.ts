// A VALUE WITH ITS UNIT AND MULTIPLIER, in words: "$224.8 million", or, where
// there's less room, "$224.8M".
//
// ChartSignal's massNoun() isn't used for these, since it rounds, and chooses
// its own scale ("2.5 trillion" for a chart in billions). An answer is about
// one or two values, so it has them as the chart does.

import Decimal from 'decimal.js';
import type { Datapoint, Facet } from '@fizz/chartsignal-internal';
import type { Localization } from '../l10n/l10n';

/** How a facet's values are written */
export interface Measure {
  /** What to multiply each value by, to show it: a share of 0.45 is "45%" */
  scale: number;
  /** What the values shown are in: 1,000,000 for millions; 1 if they're as they are */
  magnitude: number;
  isPercent?: boolean;
  /** Its code: "USD" */
  currency?: string;
  /** Whether the author didn't say whose dollars they are, so a translation shouldn't say either ("US$") */
  isAnyDollar?: boolean;
  /** The author's word for the unit, in singular form: "meter" */
  unit?: string;
  /** The form of that word for a count: "meters" */
  inflect?: (unit: string, count: number) => string;
}

const MAGNITUDES: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const NOT_UNITS = ['', 'unit', 'units', 'number'];

/** How to write a facet's values, from its units and multiplier. Units can have a multiplier in them: "million dollars". */
export function measureOf(facet: Pick<Facet, 'units' | 'multiplier'> | null | undefined, inflect?: Measure['inflect']): Measure {
  const units = facet?.units?.trim() ?? '';
  const multiplier = facet?.multiplier ?? 1;
  // A multiplier of 0.01 with no unit is how most manifests give percentages.
  // With a unit, ChartSignal takes values as fractions, once multiplied.
  if (/^(percent|%)$/i.test(units) || (NOT_UNITS.includes(units) && multiplier === 0.01)) {
    return { isPercent: true, scale: new Decimal(multiplier).times(100).toNumber(), magnitude: 1 };
  }
  const [, word, unit] = /^(?:(thousand|million|billion|trillion)s?(?:\s+(?:of\s+)?|$))?(.*)$/i.exec(units)!;
  const product = multiplier * (word ? MAGNITUDES[word.toLowerCase()] : 1);
  const measure: Measure = Object.values(MAGNITUDES).includes(product)
    ? { scale: 1, magnitude: product } : { scale: product, magnitude: 1 };
  const [dollars, whose] = /^(u\.?s\.? )?dollars?$/i.exec(unit) ?? [];
  if (dollars) return { ...measure, currency: 'USD', isAnyDollar: !whose };
  if (/^[A-Z]{3}$/.test(unit) && Intl.supportedValuesOf('currency').includes(unit)) return { ...measure, currency: unit };
  return NOT_UNITS.includes(unit) ? measure : { ...measure, unit, inflect };
}

/** The unit's name, if JavaScript can write it in any language ("minute"); there are about 45 */
const knownUnit = (unit = ''): string | undefined => {
  const singular = unit.toLowerCase().replace(/s$/, '');
  return Intl.supportedValuesOf('unit').includes(singular) ? singular : undefined;
};

/** "224.8 million", in a language that has a word for a million; undefined if it hasn't, as Japanese hasn't */
function withMagnitude(number: string, value: number, magnitude: number, language: string, isShort: boolean): string | undefined {
  const format = new Intl.NumberFormat(language, { notation: 'compact', compactDisplay: isShort ? 'short' : 'long' });
  if (format.formatToParts(magnitude).find(({ type }) => type === 'integer')?.value !== '1') return undefined;
  // Its word can be different for one: "1 millón", "2 millones"
  const count = new Intl.PluralRules(language).select(value) === 'one' ? 1 : 2;
  return format.formatToParts(count * magnitude).map(({ type, value: part }) => type === 'integer' ? number : part).join('');
}

/**
 * A value in a measure, with as many decimals as it has, or as `decimals`
 * asks for, since "45.0" is how the author wrote it
 */
export function amountText(value: number, measure: Measure, words: Localization, isShort = false, decimals?: number): string {
  const { scale, magnitude, currency, isPercent, isAnyDollar, unit, inflect } = measure;
  const { language } = words;
  const shown = new Decimal(value).times(scale);
  let places = Math.min(scale === 1 || isPercent ? Math.max(decimals ?? 0, shown.decimalPlaces()) : shown.decimalPlaces(), 20);
  // "$4.50", not "$4.5"
  if (currency && magnitude === 1 && places === 1) places = 2;
  const digits = { minimumFractionDigits: places, maximumFractionDigits: places };
  const known = knownUnit(unit);
  const style: Intl.NumberFormatOptions = currency
    ? { style: 'currency', currency, currencyDisplay: isAnyDollar ? 'narrowSymbol' : 'symbol' }
    : known ? { style: 'unit', unit: known, unitDisplay: 'long' } : {};
  const write = (): string => {
    if (isPercent) return new Intl.NumberFormat(language, { style: 'percent', ...digits }).format(shown.dividedBy(100).toNumber());
    if (magnitude === 1) return new Intl.NumberFormat(language, { ...style, ...digits }).format(shown.toNumber());
    const size = shown.abs().toNumber();
    const number = withMagnitude(new Intl.NumberFormat(language, digits).format(size), size, magnitude, language, isShort);
    if (number === undefined) {
      return new Intl.NumberFormat(language, { ...style, notation: 'compact', compactDisplay: isShort ? 'short' : 'long', maximumSignificantDigits: 12 })
        .format(shown.times(magnitude).toNumber());
    }
    // The currency or unit, and any minus sign, go where the language has them
    return new Intl.NumberFormat(language, { ...style, minimumFractionDigits: 0, maximumFractionDigits: 0 })
      .formatToParts(shown.isNegative() ? -2 : 2).map(({ type, value: part }) => type === 'integer' ? number : part).join('');
  };
  if (!unit || known) return write();
  return words.message('messages.explore.amount', {
    number: write(), unit: inflect?.(unit, magnitude === 1 ? shown.toNumber() : 2) ?? unit,
  });
}

/** A datapoint's value for a facet, with its unit; as it's written, if it isn't a number */
export function facetText(point: Datapoint, key: string, measure: Measure, words: Localization, isShort = false): string {
  const box = point.facetBox(key);
  const value = box ? point.facetValueNumericized(key) : null;
  if (!box || !box.isNumber() || value === null || !Number.isFinite(value)) return box?.raw ?? '';
  return amountText(value, measure, words, isShort, /^-?[\d,]*\.(\d+)$/.exec(box.raw.trim())?.[1].length);
}

/** How far apart two values are. For percentages, that isn't a percentage: 5% is 2 percentage points more than 3%. */
export function differenceText(difference: number, measure: Measure, words: Localization, isShort = false): string {
  if (!measure.isPercent) return amountText(difference, measure, words, isShort);
  const points = new Decimal(difference).times(measure.scale);
  return words.countMessage('messages.compare.percentage_points', points.toNumber(), {
    count: amountText(points.toNumber(), { scale: 1, magnitude: 1 }, words),
  });
}

/** Whether a facet's name has its unit already: "Eruption duration time in minutes" */
export const isUnitInName = (name: string, { unit }: Measure): boolean =>
  !!unit && name.toLowerCase().includes(unit.toLowerCase().replace(/s$/, ''));
