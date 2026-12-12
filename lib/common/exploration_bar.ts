// EXPLORATION BAR POSITION: where the exploration bar sits around the
// caption (controlPanel.caption.explorationBarPosition, chosen in Caption
// Options): left, bottom, right, or top. It replaces the
// isExplorationBarBeside checkbox (beside means right; not beside, bottom),
// which is kept, deprecated, so pages that set it keep their layout: it's
// read only while the position is at its default. Kept apart from the
// caption box (lib/control_panel/caption.ts) so it can be tested.

/** controlPanel.caption.explorationBarPosition */
export type ExplorationBarPosition = 'left' | 'bottom' | 'right' | 'top';

/** The position's default, which defers to the deprecated setting */
export const DEFAULT_EXPLORATION_BAR_POSITION: ExplorationBarPosition = 'right';

/**
 * Where the exploration bar goes: the position setting, unless it's at its
 * default and the deprecated isExplorationBarBeside is off, which means
 * below the caption.
 */
export function explorationBarPosition(
  position: ExplorationBarPosition, isBeside: boolean,
): ExplorationBarPosition {
  if (position === DEFAULT_EXPLORATION_BAR_POSITION && !isBeside) return 'bottom';
  return position;
}
