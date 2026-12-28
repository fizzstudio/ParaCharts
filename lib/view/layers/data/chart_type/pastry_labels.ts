// PIE AND DONUT LABELS: what they say, from the insideLabels.contents and
// outsideLabels.contents settings: field names joined by colons, a field in
// parentheses being shown in them ("percentage:(value)" is "45% (12)"). Pure
// functions, so they can be tested without a chart.

/** What each field says, for one slice */
export interface SliceFields {
  series: string;
  category: string;
  percentage: string;
  value: string;
}

const fieldsOf = (contents: string) => contents.split(':').filter(field => field);
const nameOf = (field: string) => field.replace(/^\((.*)\)$/, '$1');

/** A label's text */
export function sliceLabelText(contents: string, fields: SliceFields): string {
  return fieldsOf(contents).map(field => {
    const name = nameOf(field);
    if (!Object.hasOwn(fields, name)) throw new Error(`invalid radial label content field '${name}'`);
    const text = fields[name as keyof SliceFields];
    return field === name ? text : `(${text})`;
  }).join(' ');
}

/**
 * What an inside label that doesn't fit adds to the outside label it moves
 * to: its fields that aren't there already ('' for none)
 */
export function movedContents(inside: string, outside: string): string {
  const already = fieldsOf(outside).map(nameOf);
  return fieldsOf(inside).filter(field => !already.includes(nameOf(field))).join(':');
}

/**
 * A share of the whole (0 to 1) as a percentage: a whole number, except that
 * one under 1% or over 99% isn't rounded to 0% or 100%. It's given to the
 * first digit that says how far from them it is ("0.4%", "99.6%", "0.03%").
 */
export function percentageText(share: number): string {
  const percent = share * 100;
  const rest = 100 - percent;
  // To one significant digit, and how many decimal places that takes
  const toOneDigit = (value: number): [number, number] => {
    const text = value.toExponential(0);
    return [Number(text), Math.min(Math.max(-Number(text.split('e')[1]), 0), 100)];
  };
  if (percent > 0 && percent < 1) {
    const [value, places] = toOneDigit(percent);
    return `${value.toFixed(places)}%`;
  }
  // (Any less is only adding up the shares, not a real difference)
  if (rest > 1e-9 && rest < 1) {
    const [value, places] = toOneDigit(rest);
    return `${(100 - value).toFixed(places)}%`;
  }
  return `${Math.round(percent)}%`;
}

/** Whether text this size, centered in a hole of this radius, is clear of the ring */
export function fitsInHole(width: number, height: number, holeRadius: number): boolean {
  return Math.hypot(width, height) / 2 <= holeRadius;
}

/**
 * Whether a pie's or donut's title is set to go in its center: only where there's a
 * hole for it, and not in tactile mode. (If it turns out not to fit, it goes
 * above the chart: PastryChartInfo.hasCenterTitle.)
 */
export function hasCenterTitle(
  { centerLabel, annularThickness }: { centerLabel: string; annularThickness: number }, isTactile: boolean,
): boolean {
  return centerLabel === 'title' && annularThickness < 1 && !isTactile;
}
