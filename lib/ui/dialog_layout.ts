// The layout shared by ParaCharts' settings dialogs, so they look alike and
// the rules live in one place: left-aligned content with a little padding,
// full-width sliders with their label above, and a Reset to defaults button
// beside OK.

import { css } from 'lit';
import type { DialogButtonInfo } from './dialog';

/**
 * Styles for a component whose content sits in a `<fizz-dialog>`. fizz-dialog
 * centers its content in a flex column with 0.5rem of padding. Our elements
 * are that column's flex items, so they align and space themselves.
 */
export const dialogLayoutStyles = css`
  fizz-dialog > * {
    align-self: flex-start;
    /* 0.5rem on each side, on top of fizz-dialog's own padding */
    margin-inline: 0.5rem;
  }
  /* Full-width sliders: the control stretches across the dialog, and the
     slider inside fills it (fullWidth, in DIALOG_SLIDER_OPTIONS) */
  fizz-dialog > para-slider-setting-control {
    align-self: stretch;
  }
  /* CHART STYLE: the controls for the settings the chart style sets,
     highlighted while a dialog is opened from the Chart Style dialog. Keyed
     to their aria-description ("set by the chart style",
     ParaState.styleSetDescription()), which a setting control passes on to
     its focusable element and a hand-built group has itself, so what a
     screen reader is told and what's highlighted are one attribute. The
     Custom Palette dialog's colors that are hard to see are highlighted by it
     too. Nothing else in these dialogs' own shadow roots has one (the
     Keyboard Controls table's keys have, inside its own shadow root, which
     this doesn't reach). The Control Panel's selection highlight, the light
     theme color behind them, as for changed rows in Keyboard Controls. A
     box-shadow of the same color pads it outward: unlike padding, a shadow
     takes no room, so the dialog's layout doesn't move. */
  [aria-description] {
    --highlight-color: var(--theme-color-light);
    background: var(--highlight-color);
    box-shadow: 0 0 0 0.3rem var(--highlight-color);
    border-radius: 0.2em;
  }
`;

/** Slider options for these dialogs: label above, track the full width */
export const DIALOG_SLIDER_OPTIONS = { compact: true, fullWidth: true };

/**
 * A Reset button for the dialog's button row, placed before OK and styled
 * as an ordinary button. Its close hook resets and returns false, so the
 * dialog stays open. The dialog's buttons are outside the caller's styles,
 * so the label is capitalized here.
 */
export function resetButton(text: string, onReset: () => void): DialogButtonInfo {
  return {
    tag: 'reset',
    text: text.charAt(0).toUpperCase() + text.slice(1),
    secondary: true,
    closeHook: async () => {
      onReset();
      return false;
    },
  };
}
