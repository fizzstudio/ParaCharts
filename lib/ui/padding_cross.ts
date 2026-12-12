// PADDING CROSS: four padding fields laid out around a box standing for
// what they pad (top above, left and right beside, bottom below), shared by
// Popup Options (the popup's padding, popup.ts) and Spacing Options (the
// chart's, spacing_dialog.ts), so the two look alike and the rules live in
// one place. A component adds paddingCrossStyles to its static styles (each
// dialog's shadow DOM needs its own copy of the rules; a page stylesheet
// can't reach in), then draws:
//
//   <div class="pad-cross">
//     <div class="pad-top">…</div>
//     <div class="pad-left">…</div>
//     <div class="pad-box" aria-hidden="true">popup</div>
//     <div class="pad-right">…</div>
//     <div class="pad-bottom">…</div>
//   </div>

import { css } from 'lit';

/** Styles for the padding cross; add to the component's static styles */
export const paddingCrossStyles = css`
  .pad-cross {
    display: grid;
    grid-template-areas:
      ".    top    ."
      "left box    right"
      ".    bottom .";
    align-items: center;
    justify-items: center;
    gap: 0.5rem;
  }
  .pad-top { grid-area: top; }
  .pad-left { grid-area: left; }
  .pad-right { grid-area: right; }
  .pad-bottom { grid-area: bottom; }
  /* The box standing for what's padded, faint and dashed: a picture, not
     a control (aria-hidden) */
  .pad-box {
    grid-area: box;
    padding: 0.75rem 1rem;
    border: 1px dashed color-mix(in srgb, currentColor 40%, transparent);
    border-radius: 0.25rem;
    font-size: 0.85em;
    opacity: 0.7;
  }
`;
