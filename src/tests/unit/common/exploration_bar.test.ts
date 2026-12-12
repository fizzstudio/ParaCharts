// EXPLORATION BAR POSITION: the position setting, with the deprecated
// isExplorationBarBeside as a fallback (lib/common/exploration_bar.ts).
import { describe, it, expect } from 'vitest';
import { explorationBarPosition } from '../../../../lib/common/exploration_bar';

describe('explorationBarPosition', () => {
  it('is the position setting when the old checkbox is at its default', () => {
    for (const position of ['left', 'bottom', 'right', 'top'] as const) {
      expect(explorationBarPosition(position, true)).toBe(position);
    }
  });

  it('puts the bar below when a page turned the old checkbox off', () => {
    expect(explorationBarPosition('right', false)).toBe('bottom');
  });

  it('lets a chosen position win over the old checkbox', () => {
    expect(explorationBarPosition('left', false)).toBe('left');
    expect(explorationBarPosition('top', false)).toBe('top');
  });
});
