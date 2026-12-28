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
 * Whether a pie's or donut's title goes in its center: only where there's a
 * hole for it, and not in tactile mode
 */
export function hasCenterTitle(
  { centerLabel, annularThickness }: { centerLabel: string; annularThickness: number }, isTactile: boolean,
): boolean {
  return centerLabel === 'title' && annularThickness < 1 && !isTactile;
}
