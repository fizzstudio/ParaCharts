// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Shared theme tokens for the components in lib/ui.
// Changes from upstream:
// - Theme color fallbacks match the chart defaults in parachart.ts instead of purple.

import { css } from 'lit';

export const styles = css`
  :host {
    /* Fallbacks match the chart defaults set in parachart.ts. */
    --theme-color: var(--fizz-theme-color, navy);
    --theme-contrast-color: var(--fizz-theme-contrast-color, ghostwhite);
    --theme-extra-color: var(--fizz-theme-extra-color, ghostwhite);
    --theme-color-light: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
    --theme-text-color: var(--fizz-theme-text-color, var(--theme-color, black));
    --theme-unselected-text-color: var(--fizz-theme-unselected-text-color, var(--theme-contrast-color, black));
    --theme-selected-text-decoration: var(--fizz-theme-selected-text-decoration, none);
    --control-panel-icon-color: var(--theme-unselected-text-color, ghostwhite);
    --contents-overflow: hidden;
  }

  .hidden {
    display: none !important;
  }

  .sr-only {
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
`;
