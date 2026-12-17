// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Shared theme tokens for the components in lib/ui.
// Changes from upstream:
// - 2026-12-17: --theme-color, --theme-color-light, and --theme-contrast-color
//   are no longer set here from --fizz-theme-* (with fallbacks): ParaChart
//   sets them itself, on its figure, where the page can't reach them, and the
//   components inherit them. The other --theme-* tokens keep defaults here,
//   without --fizz-theme-* overrides. (No more --fizz-* properties anywhere.)
// - Theme color fallbacks match the chart defaults in parachart.ts instead of purple.
// - Unused `.sr-only` class and `--control-panel-icon-color` and
//   `--contents-overflow` tokens removed.

import { css } from 'lit';

export const styles = css`
  /* --theme-color, --theme-color-light, and --theme-contrast-color are
     inherited from the chart (ParaChart sets them on its figure). The other
     theme tokens follow from them. */
  :host {
    --theme-extra-color: ghostwhite;
    --theme-text-color: var(--theme-color, black);
    --theme-unselected-text-color: var(--theme-contrast-color, black);
    --theme-selected-text-decoration: none;
  }

  /* Hides unselected tab panels (tabs.ts). !important so a panel's own
     display rule can't show it. */
  .hidden {
    display: none !important;
  }
`;
