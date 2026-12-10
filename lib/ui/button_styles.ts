// The Control Panel's button style, shared by the tab panels (tab_panel.ts),
// the caption box (caption.ts), whose History button sits outside the tabs,
// and the dialogs' button rows (dialog.ts).

import { css } from 'lit';

export const panelButtonStyles = css`
  /* Every ordinary button (gear buttons have their own style, in
     lib/ui/gear.ts): a page-colored face with a faint edge and a soft
     shadow; on hover, the theme's light tint and theme-colored text; pressed
     on click; a visible focus ring. Sized to its text, with a minimum width
     so buttons look uniform (about "Source links" plus padding; em scales
     with the panel font). Longer labels grow past it. */
  button:not(.gear) {
    font: inherit;
    padding: 0.1em 0.5em;
    min-width: 6.5em;
    cursor: pointer;
    color: inherit;
    background: Canvas;
    border: 1px solid color-mix(in srgb, currentColor 12%, transparent);
    border-radius: 0.3em;
    box-shadow: 0 1px 3px color-mix(in srgb, currentColor 35%, transparent);
  }
  button:not(.gear):hover {
    background: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
    color: var(--fizz-theme-color, navy);
  }
  button:not(.gear):active {
    translate: 0 1px;
    box-shadow: 0 1px 1px color-mix(in srgb, currentColor 35%, transparent);
  }
  button:not(.gear):focus-visible {
    outline: 2px solid var(--fizz-theme-color, navy);
    outline-offset: 2px;
  }
`;
