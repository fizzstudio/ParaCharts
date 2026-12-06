// Vendored from @fizz/ui-components 0.74.1 (fizzstudio/ui-components), 2026-12-05.
// Shared theme tokens for the components in lib/ui.

import { css } from 'lit';

export const styles = css`
  :host {
    --theme-color: var(--fizz-theme-color, purple);
    --theme-contrast-color: var(--fizz-theme-contrast-color, ghostwhite);
    --theme-extra-color: var(--fizz-theme-extra-color, ghostwhite);
    --theme-color-light: var(--fizz-theme-color-light, hsl(275.4, 100%, 88%));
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
