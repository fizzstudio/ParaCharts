// A SMALL, FIXED PART OF JSONPATH, to select places in a manifest: the parts
// of the data that a statement of provenance is about (provenance.ts), as in
// JIM's own `bindings`. For example:
//
//   $.jim.datasets[0].series[*].records[?(@.x=='2027')].y
//
// It reads:
// - $                       the whole document
// - .name and ['name']      a property
// - .* and [*]              every property or item
// - [2] and [-1]            an item, counted from the start or the end
// - [0:5], [2:], and [:-1]  a range of items, without its end
// - [?(@.x=='2027')]        the items with this value; [?@.x=="2027"] is the
//                           same, and the value can also be a number, true,
//                           false, or null
//
// Nothing else, on purpose. A path is data, from whoever wrote the manifest, so
// it's only ever compared with, and never run as code, as some JSONPath
// libraries do with filters. A path with anything else in it can't be read, which
// isn't the same as one that selects nothing: see placesAt().
//
// Values in a manifest's records are strings, so compare them with strings.
//
// Quoted text and numbers are as in RFC 9535: `'\u0041'` is 'A', and `01` isn't
// a number. One that's written wrong makes the path one that can't be read, and
// isn't guessed at: a guess could select the wrong record, with no warning.

type Literal = string | number | boolean | null;

type Step =
  | { kind: 'name'; name: string }
  | { kind: 'all' }
  | { kind: 'index'; index: number }
  | { kind: 'range'; from?: number; to?: number }
  | { kind: 'equals'; names: string[]; value: Literal };

/** Where something is in a document: the property names and positions that lead to it */
export type Place = readonly (string | number)[];

const NAME = String.raw`[\p{L}_][\p{L}\p{N}_-]*`;
const ESCAPE = String.raw`\\(?:[bfnrt/\\]|u[\da-fA-F]{4})`;
const QUOTED = String.raw`'(?:[^'\\]|\\'|${ESCAPE})*'|"(?:[^"\\]|\\"|${ESCAPE})*"`;
const INTEGER = String.raw`0|-?[1-9]\d*`;
const MEMBER = String.raw`\.${NAME}|\[(?:${QUOTED})\]`;
const LITERAL = String.raw`${QUOTED}|-?(?:0|[1-9]\d*)(?:\.\d+)?|true|false|null`;
const TEST = String.raw`@((?:${MEMBER})+)\s*==\s*(${LITERAL})`;

// Each is tried at the start of what's left of the path
const at = (pattern: string) => new RegExp(`^(?:${pattern})`, 'u');
const ALL = at(String.raw`\.\*|\[\*\]`);
const ONE_MEMBER = at(MEMBER);
const INDEX = at(String.raw`\[(${INTEGER})\]`);
const SLICE = at(String.raw`\[(${INTEGER})?:(${INTEGER})?\]`);
const FILTER = at(String.raw`\[\?\s*(?:\(\s*${TEST}\s*\)|${TEST})\s*\]`);

const CONTROLS: Record<string, string> = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
const unquoted = (text: string) => text.slice(1, -1).replace(/\\(?:u([\da-fA-F]{4})|(.))/gu,
  (_, code: string | undefined, character: string) => code ? String.fromCharCode(parseInt(code, 16)) : CONTROLS[character] ?? character);
const nameIn = (member: string) => member.startsWith('.') ? member.slice(1) : unquoted(member.slice(1, -1));

function literal(text: string): Literal {
  return /^['"]/.test(text) ? unquoted(text) : JSON.parse(text) as Literal;
}

/** The path's steps, or undefined if it isn't one that this reads */
function stepsOf(path: string): Step[] | undefined {
  let rest = path.trim();
  if (!rest.startsWith('$')) return undefined;
  rest = rest.slice(1);
  const steps: Step[] = [];
  while (rest) {
    let match: RegExpExecArray | null;
    if ((match = ALL.exec(rest))) {
      steps.push({ kind: 'all' });
    } else if ((match = ONE_MEMBER.exec(rest))) {
      steps.push({ kind: 'name', name: nameIn(match[0]) });
    } else if ((match = INDEX.exec(rest))) {
      steps.push({ kind: 'index', index: Number(match[1]) });
    } else if ((match = SLICE.exec(rest))) {
      const [from, to] = [match[1], match[2]].map(end => end === undefined ? undefined : Number(end));
      steps.push({ kind: 'range', from, to });
    } else if ((match = FILTER.exec(rest))) {
      // With parentheses, or without
      const members = match[1] ?? match[3];
      const names = [...members.matchAll(new RegExp(MEMBER, 'gu'))].map(([member]) => nameIn(member));
      steps.push({ kind: 'equals', names, value: literal(match[2] ?? match[4]) });
    } else {
      return undefined;
    }
    rest = rest.slice(match[0].length);
  }
  return steps;
}

// Only what's in the document itself, not what every object inherits
const child = (value: unknown, key: string | number): unknown =>
  typeof value === 'object' && value !== null && Object.hasOwn(value, key)
    ? (value as Record<string | number, unknown>)[key] : undefined;

function keysFor(step: Step, value: unknown): (string | number)[] {
  if (typeof value !== 'object' || value === null) return [];
  const items = Array.isArray(value) ? value : undefined;
  const all: (string | number)[] = items ? items.map((_, i) => i) : Object.keys(value);
  switch (step.kind) {
    case 'all': return all;
    case 'name': return !items && Object.hasOwn(value, step.name) ? [step.name] : [];
    case 'index': return items ? all.slice(step.index, step.index + 1 || undefined) : [];
    case 'range': return items ? all.slice(step.from, step.to) : [];
    case 'equals': return all.filter(key => step.names.reduce(child, child(value, key)) === step.value);
  }
}

/** Every place in the document that the path selects, or undefined if it isn't a path that this reads */
export function placesAt(document: unknown, path: string): Place[] | undefined {
  const steps = stepsOf(path);
  if (!steps) return undefined;
  let found: { place: Place; value: unknown }[] = [{ place: [], value: document }];
  for (const step of steps) {
    found = found.flatMap(({ place, value }) =>
      keysFor(step, value).map(key => ({ place: [...place, key], value: child(value, key) })));
  }
  return found.map(({ place }) => place);
}
