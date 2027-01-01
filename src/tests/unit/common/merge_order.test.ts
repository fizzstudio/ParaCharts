// MERGING ORDERED LISTS: every distinct item, in the lists' own order
// (lib/common/merge_order.ts). Bar charts use it for the x values of series
// with missing values.
import { describe, it, expect } from 'vitest';
import { mergeInOrder } from '../../../../lib/common/merge_order';

const byName = (...lists: string[]) => mergeInOrder(lists.map(list => [...list]), item => item).join('');
const byNumber = (...lists: number[][]) => mergeInOrder(lists, String, item => item);

describe('mergeInOrder', () => {
  it('leaves one list, or several that match, as they are', () => {
    expect(byName('CAB')).toBe('CAB');
    expect(byName('CAB', 'CAB')).toBe('CAB');
    expect(byName()).toBe('');
  });

  it('fills in what the first list lacks, wherever it is', () => {
    expect(byName('BC', 'ABC')).toBe('ABC');
    expect(byName('AC', 'ABC')).toBe('ABC');
    expect(byName('AB', 'ABC')).toBe('ABC');
    expect(byName('', 'ABC')).toBe('ABC');
  });

  it('puts items with nothing after them in the order that they came', () => {
    expect(byName('AB', 'AC')).toBe('ABC');
  });

  it('goes by the scale when every list does, up or down', () => {
    expect(byNumber([1960, 1980], [1960, 1970])).toEqual([1960, 1970, 1980]);
    expect(byNumber([1980, 1960], [1970, 1960])).toEqual([1980, 1970, 1960]);
    expect(byNumber([1960, 1980], [1970])).toEqual([1960, 1970, 1980]);
  });

  it('keeps the order of the data when it is not in order', () => {
    expect(byNumber([3, 1, 2], [3, 5, 1, 2])).toEqual([3, 5, 1, 2]);
  });
});
