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
  /* MINIMAL MODE: the controls for the settings Minimal mode sets, outlined
     while a dialog is opened from Minimal Options' summary (a setting
     control's highlighted attribute, from ParaState.highlightedSettings;
     hand-built groups take the class) */
  [highlighted],
  .highlighted {
    outline: 2px solid var(--fizz-theme-color, navy);
    outline-offset: 0.2rem;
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
