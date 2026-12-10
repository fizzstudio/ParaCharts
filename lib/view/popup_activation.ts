// POPUP ACTIVATION: whether popups appear on a given kind of input (hover,
// focus or selection), from the popup.activation setting.
//
// Why a helper for a one-line comparison: the setting was compared to a
// single value in 13 places across the chart (hover in each chart type,
// tick labels, the Control Panel toggle, the popup layer). A new value,
// such as 'all' for hover, focus and selection together, would mean finding
// and changing every one of them, and a missed one would quietly ignore the
// new value. With every check going through popupsOn(), a new value is
// handled here, once, and its unit test shows it's handled for every input.
//
// It's in a module of its own, with no imports from the views, so it can be
// unit-tested on a plain object (src/tests/unit/view/popup_activation.test.ts).

import type { PopupConfig } from '../config/config_types';

/** A kind of input that can show popups: one value of popup.activation */
export type PopupTrigger = PopupConfig['activation'];

/**
 * Whether popups appear on `trigger`: today, when popup.activation is that
 * trigger. Doesn't check chart.isShowPopups (popups on at all); the callers
 * check that themselves, as they did before.
 *
 * `config` only needs `popup.activation`, so a test can pass
 * `{ popup: { activation: 'onHover' } }` instead of a whole config.
 */
export function popupsOn(
  config: { readonly popup: Pick<PopupConfig, 'activation'> },
  trigger: PopupTrigger,
): boolean {
  return config.popup.activation === trigger;
}

/**
 * Whether the pointer gets a crosshair of its own when the crosshair is on.
 *
 * Not when popups are on and follow the keyboard (popup.activation is
 * 'onFocus'): the keyboard's crosshair is the one that counts, and a second
 * one following the mouse would leave two on the chart. Until the popup
 * owners came in, the focus step erased every crosshair on each redraw, the
 * mouse's included, so the mouse's never stayed; this keeps that result on
 * purpose instead of by accident.
 *
 * With popups off, the crosshair is a tool of its own, not part of the
 * keyboard's popups, so the mouse gets one whatever popup.activation says.
 *
 * `config` only needs these three settings, so a test can pass a small
 * object instead of a whole config.
 */
export function pointerCrosshairOn(
  config: {
    readonly popup: Pick<PopupConfig, 'activation'>;
    readonly chart: { readonly isShowPopups: boolean };
    readonly crosshair: { readonly isShown: boolean };
  },
): boolean {
  return config.crosshair.isShown
    && !(config.chart.isShowPopups && popupsOn(config, 'onFocus'));
}
