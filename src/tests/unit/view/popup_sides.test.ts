// POPUP SIDES: which side of its point each of several popups goes on
// (lib/view/popup_sides.ts).
import { describe, it, expect } from 'vitest';
import { assignSides, byPriority, type PopupSide } from '../../../../lib/view/popup_sides';

// A popup that fits on every side, or only on the sides given
const anywhere = () => true;
const only = (...sides: PopupSide[]) => (side: PopupSide) => sides.includes(side);

describe('assignSides', () => {
  it('leaves a lone popup where it was built', () => {
    expect(assignSides('above', [anywhere])).toEqual(['above']);
    expect(assignSides('below', [anywhere])).toEqual(['below']);
  });

  it('puts the others above, right, left, then below, around the first', () => {
    // The first is above, so the next free sides are right, left, below
    expect(assignSides('above', [anywhere, anywhere, anywhere, anywhere]))
      .toEqual(['above', 'right', 'left', 'below']);
  });

  it('takes the place above when the first was built below (no room above it)', () => {
    expect(assignSides('below', [anywhere, anywhere])).toEqual(['below', 'above']);
  });

  it('skips sides where a popup doesn\'t fit (near the plot\'s edges)', () => {
    // Near the right edge: the second can't go right, so it goes left
    expect(assignSides('above', [anywhere, only('left', 'below')]))
      .toEqual(['above', 'left']);
  });

  it('gives no side to a popup that fits nowhere free; it stays where it was built', () => {
    // A point in a corner: the second takes the only free side that fits,
    // the third has none left
    expect(assignSides('above', [anywhere, only('right'), only('right')]))
      .toEqual(['above', 'right', null]);
  });

  it('never gives two popups the same side', () => {
    const sides = assignSides('above', [anywhere, anywhere, anywhere, anywhere, anywhere]);
    const placed = sides.filter(side => side !== null);
    expect(new Set(placed).size).toBe(placed.length);
    // Four sides, so a fifth popup has none
    expect(sides[4]).toBeNull();
  });
});

describe('byPriority', () => {
  it('puts what the user is doing first: hover, keyboard, selection, then the rest', () => {
    const owners = ['persistent', 'annotation', 'select', 'focus', 'hover'] as const;
    expect(byPriority([...owners], owner => owner))
      .toEqual(['hover', 'focus', 'select', 'annotation', 'persistent']);
  });

  it('keeps popups of the same owner in their order', () => {
    const items = [{ owner: 'annotation', id: 'a1' }, { owner: 'hover', id: 'h' }, { owner: 'annotation', id: 'a2' }] as const;
    expect(byPriority([...items], item => item.owner).map(item => item.id))
      .toEqual(['h', 'a1', 'a2']);
  });
});
