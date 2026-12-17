// A setting's on/off checkbox with a gear button beside it that opens the
// setting's options dialog. Used on the Control Panel tabs wherever a dialog
// has a natural on/off; dialogs without one keep ordinary buttons.
//
// Accessibility: the gear has an accessible name (aria-label, e.g. "Voice
// options"), the icon itself is hidden from assistive technology, the same
// name shows as a tooltip on hover and on keyboard focus (title alone
// wouldn't show on focus), and the gear comes right after its checkbox in tab
// order.

import { html, svg, css, type TemplateResult } from 'lit';

// The "Settings" icon from the Noun Project (icon 8511595), used under Fizz
// Studio's Noun Project Pro license, so no attribution is required. Filled
// with currentColor, so the button's color (see gearStyles) applies, and
// forced colors still override it.
export const gearIcon = svg`
  <svg viewBox="0 0 1200 1200" aria-hidden="true" focusable="false" fill="currentColor">
    <path d="m1166.1 495.14c-3.375-18.281-16.969-32.953-34.922-37.734l-148.45-39.188c-25.641-6.75-40.922-33.047-34.172-58.641 0.046875-0.09375 0.046875-0.23438 0.09375-0.32812l40.219-148.22c4.875-17.906-1.0781-37.078-15.234-49.125-53.25-45.938-114.75-81.422-181.22-104.48-17.531-6.2344-37.078-1.7812-50.156 11.438l-108.14 108.8c-19.031 18.281-49.078 18.281-68.109 0l-108.19-109.03c-13.125-13.125-32.672-17.531-50.156-11.25-66.469 23.109-128.02 58.547-181.31 104.53-14.109 12.047-19.969 31.172-15.141 49.078l40.312 148.18c6.9375 25.594-8.1562 51.938-33.75 58.875-0.09375 0.046875-0.23438 0.046875-0.32812 0.09375l-148.55 39.234c-17.953 4.7344-31.594 19.453-34.922 37.734-13.266 69.188-13.266 140.21 0 209.39 3.375 18.281 16.969 32.953 34.922 37.734l148.45 39.188c25.641 6.75 40.922 33.047 34.172 58.641-0.046875 0.09375-0.046875 0.23438-0.09375 0.32812l-40.219 148.22c-4.875 17.953 1.0312 37.125 15.234 49.172 53.25 45.984 114.75 81.422 181.22 104.44 17.531 6.2344 37.078 1.7812 50.156-11.438l108.14-108.56c19.031-18.281 49.078-18.281 68.109 0l108.19 108.94c13.078 13.219 32.625 17.672 50.156 11.438 66.516-23.109 128.06-58.641 181.31-104.67 14.203-12.094 20.109-31.312 15.141-49.312l-40.312-148.13c-6.9844-25.594 8.1094-51.938 33.703-58.922 0.14062-0.046875 0.28125-0.09375 0.375-0.09375l148.45-39.188c17.953-4.7344 31.594-19.453 34.922-37.734 13.266-69.188 13.266-140.21 0-209.39zm-566.06 272.68c-92.766 0-168-75.234-168-168 0-92.766 75.234-168 168-168s168 75.234 168 168c0 92.812-75.234 168-168 168z"/>
  </svg>
`;

/**
 * A row holding a setting's checkbox and a gear button that opens its
 * options. `label` names the options (e.g. "voice options"); it's
 * capitalized here, since generated content can't use ::first-letter.
 */
export function settingWithGear(
  checkbox: TemplateResult | TemplateResult[] | undefined,
  label: string,
  onOpen: () => void
): TemplateResult {
  const name = label.charAt(0).toUpperCase() + label.slice(1);
  return html`
    <div class="setting-row">
      ${checkbox}
      <button class="gear" aria-label=${name} @click=${onOpen}>
        ${gearIcon}
      </button>
    </div>
  `;
}

/** Styles for settingWithGear(); add to the component's static styles */
export const gearStyles = css`
  /* The gear sits right after the checkbox's label, with a small gap. The
     row never wraps, so its full width is the column's minimum, and the
     column makes room for label and gear together. */
  .setting-row {
    align-self: stretch;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: flex-start;
    gap: 0.3em;
  }
  button.gear {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.15em;
    line-height: 0;
    background: none;
    border: 1px solid transparent;
    border-radius: 0.25em;
    /* --para-gear-color is set on the chart (parachart.ts): the theme
       color. (Its dark-mode variant is disabled until the Control Panel has
       a dark mode; see parachart.ts.) The fallback is for a panel used
       outside a chart. */
    color: var(--para-gear-color, var(--fizz-theme-color, navy));
    cursor: pointer;
  }
  button.gear:hover,
  button.gear:focus-visible {
    border-color: currentColor;
  }
  button.gear svg {
    width: 1.25em;
    height: 1.25em;
  }
  /* Tooltip from the accessible name, on hover and keyboard focus: right
     beside the gear, vertically centered on it, extending to the right */
  button.gear::after {
    content: attr(aria-label);
    position: absolute;
    inset-block-start: 50%;
    inset-inline-start: calc(100% + 0.35em);
    translate: 0 -50%;
    padding: 0.15em 0.4em;
    white-space: nowrap;
    font-size: 0.8em;
    line-height: 1.3;
    background: Canvas;
    color: CanvasText;
    border: 1px solid currentColor;
    border-radius: 0.2em;
    opacity: 0;
    pointer-events: none;
    /* Above everything else in the panel */
    z-index: 2147483647;
  }
  button.gear:hover::after,
  button.gear:focus-visible::after {
    opacity: 1;
  }
`;
