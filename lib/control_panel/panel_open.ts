// CONTROL PANEL STARTS OPEN: whether the panel is open, following
// controlPanel.isControlPanelDefaultOpen. The setting can arrive after the
// chart connects (the page's config property, a manifest's settings, CSS
// read late), so ParaChart asks this each time the config may have changed,
// not only once. The panel follows a new default only if the reader hasn't
// moved it away from the last one: once they open or close it themselves,
// it stays as they left it. Pure, so it's unit-tested.

/** The panel's state as followDefaultOpen() sees it */
export interface PanelOpenState {
  /** Whether the panel is open now */
  open: boolean;
  /** The default last followed; undefined before the first */
  applied: boolean | undefined;
}

/**
 * The panel's state once `defaultOpen` (the setting's current value) is
 * taken into account: the first time, it opens or closes to match; after,
 * a changed default is followed while the panel is still where the last
 * default put it.
 */
export function followDefaultOpen(state: PanelOpenState, defaultOpen: boolean): PanelOpenState {
  if (state.applied === undefined) return { open: defaultOpen, applied: defaultOpen };
  if (defaultOpen === state.applied) return state;
  return { open: state.open === state.applied ? defaultOpen : state.open, applied: defaultOpen };
}
