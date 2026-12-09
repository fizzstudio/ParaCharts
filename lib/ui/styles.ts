// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Shared theme tokens for the components in lib/ui.
// Changes from upstream:
// - Theme color fallbacks match the chart defaults in parachart.ts instead of purple.
// - Unused `.sr-only` class and `--control-panel-icon-color` and
//   `--contents-overflow` tokens removed.

import { css } from 'lit';

export const styles = css`
  /* Each --theme-* token reads the matching --fizz-theme-* property, which
     the chart sets on its host, so the components inherit the chart's
     theme. */
  :host {
    /* Fallbacks match the chart defaults set in parachart.ts. */
    --theme-color: var(--fizz-theme-color, navy);
    --theme-contrast-color: var(--fizz-theme-contrast-color, ghostwhite);
    --theme-extra-color: var(--fizz-theme-extra-color, ghostwhite);
    --theme-color-light: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
    --theme-text-color: var(--fizz-theme-text-color, var(--theme-color, black));
    --theme-unselected-text-color: var(--fizz-theme-unselected-text-color, var(--theme-contrast-color, black));
    --theme-selected-text-decoration: var(--fizz-theme-selected-text-decoration, none);
  }

  /* Hides unselected tab panels (tabs.ts). !important so a panel's own
     display rule can't show it. */
  .hidden {
    display: none !important;
  }
`;
