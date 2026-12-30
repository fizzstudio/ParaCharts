// Selecting places in a manifest with the part of JSONPath that we read
import { describe, expect, it } from 'vitest';
import { placesAt } from '../../../../lib/common/json_path';

const records = [
  { x: '2025', y: '1', size: 3 }, { x: '2026', y: '2' }, { x: '2027', y: '3', 'odd key': "it's" },
];
const document = { jim: { datasets: [{ series: [{ key: 'A', records }, { key: 'B', records: records.slice(1) }] }] } };
const R = '$.jim.datasets[0].series[0].records';
/** The positions of the records of the first series that are selected */
const recordsAt = (step: string) => placesAt(document, `${R}${step}`)!.map(place => place[6]);

describe('placesAt', () => {
  it('selects the whole document, and what a property leads to', () => {
    expect(placesAt(document, '$')).toEqual([[]]);
    expect(placesAt(document, '$.jim.datasets')).toEqual([['jim', 'datasets']]);
    expect(placesAt(document, `$['jim']["datasets"][0]`)).toEqual([['jim', 'datasets', 0]]);
    expect(placesAt(document, '$.jim.nothing')).toEqual([]);
  });
  it('selects every item, at every level', () => {
    expect(placesAt(document, '$.jim.datasets[*].series[*].records[*]')).toHaveLength(5);
    expect(placesAt(document, `${R}[1].*`)).toEqual([[...['jim', 'datasets', 0, 'series', 0, 'records', 1], 'x'], ['jim', 'datasets', 0, 'series', 0, 'records', 1, 'y']]);
  });
  it('selects by position, from either end', () => {
    expect(recordsAt('[1]')).toEqual([1]);
    expect(recordsAt('[-1]')).toEqual([2]);
    expect(recordsAt('[-2]')).toEqual([1]);
    expect(recordsAt('[9]')).toEqual([]);
  });
  it('selects a range, without its end', () => {
    expect(recordsAt('[0:2]')).toEqual([0, 1]);
    expect(recordsAt('[1:]')).toEqual([1, 2]);
    expect(recordsAt('[:-1]')).toEqual([0, 1]);
  });
  it('selects by value, with or without parentheses, in either quotes', () => {
    for (const filter of [`[?(@.x=='2026')]`, `[?@.x=="2026"]`, `[?( @['x'] == '2026' )]`]) expect(recordsAt(filter)).toEqual([1]);
    expect(recordsAt(`[?(@['odd key']=='it\\'s')]`)).toEqual([2]);
    expect(recordsAt('[?(@.size==3)]')).toEqual([0]);
  });
  it('compares strings with strings only', () => {
    expect(recordsAt('[?(@.x==2026)]')).toEqual([]);
  });
  it('reads escapes as JSON does, and numbers', () => {
    const values = ['A', 'u0041', "it's", 'back\\slash', 'say "hi"', 'tab\t', '😀', 0, 0.1, -1.5, 1];
    const selected = (literal: string) => placesAt(values.map(x => ({ x })), `$[?(@.x==${literal})]`)?.map(([i]) => values[i as number]);
    const R = String.raw;
    for (const [literal, value] of [[R`'\u0041'`, 'A'], ["'u0041'", 'u0041'], [R`'it\'s'`, "it's"], [`"it's"`, "it's"], [R`'back\\slash'`, 'back\\slash'],
      [R`"say \"hi\""`, 'say "hi"'], [R`'tab\t'`, 'tab\t'], [R`'\uD83D\uDE00'`, '😀'], ['0', 0], ['0.1', 0.1], ['-1.5', -1.5]] as const) {
      expect(selected(literal), literal).toEqual([value]);
    }
    expect(placesAt({ A: 1, u0041: 2 }, R`$['\u0041']`)).toEqual([['A']]);
    // Not as JSON writes them, so not guessed at
    for (const literal of ['01', '-01', '00', '1.', '.5', R`'\x41'`, R`'\A'`, R`'\u41'`, R`'\'`]) expect(selected(literal), literal).toBeUndefined();
    for (const path of ['$[01]', '$[-0]', '$[01:2]', R`$['\A']`]) expect(placesAt(values, path), path).toBeUndefined();
  });
  it('goes on after a filter', () => {
    expect(placesAt(document, `$.jim.datasets[0].series[?(@.key=='B')].records[?(@.x=='2027')].y`))
      .toEqual([['jim', 'datasets', 0, 'series', 1, 'records', 1, 'y']]);
  });
  it('says when it can\'t read a path, and runs none of it', () => {
    for (const path of ['', 'jim', '$..records', '$.jim[', '$.jim.datasets[?(@.length>0)]', '$.jim.datasets[(@.length-1)]',
      `$.jim.datasets[?(@.constructor.constructor('throw 1')())]`]) expect(placesAt(document, path), path).toBeUndefined();
  });
  it('doesn\'t find what every object inherits', () => {
    expect(placesAt(document, '$.constructor')).toEqual([]);
    expect(placesAt(document, '$.__proto__')).toEqual([]);
    expect(placesAt(document, '$.jim.datasets.length')).toEqual([]);
  });
});
