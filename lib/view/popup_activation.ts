// POPUP ACTIVATION: whether popups appear on a given kind of input (hover,
// focus, or selection), from the popup.activation setting; and, for 'all',
// which input's popups show when the user switches between them.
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
 * Which input the user is using now: the pointer (it moved over the chart
 * since the last key press) or the keyboard (a key was pressed since, or
 * the pointer left the chart). ParaState keeps it (activeInput). Under
 * 'all', it decides whose popup shows, the pointer's or the keyboard's:
 * the last input wins, so there's one popup that follows the user, not
 * two.
 */
export type ActiveInput = 'pointer' | 'keyboard';

/**
 * Whether popups appear on `trigger`: when popup.activation is that trigger,
 * or 'all' (hover, focus, and selection together). Doesn't check
 * chart.isShowPopups (popups on at all); the callers check that themselves,
 * as they did before.
 *
 * `config` only needs `popup.activation`, so a test can pass
 * `{ popup: { activation: 'onHover' } }` instead of a whole config.
 */
export function popupsOn(
  config: { readonly popup: Pick<PopupConfig, 'activation'> },
  trigger: PopupTrigger,
): boolean {
  // 'all' turns on every trigger; that's the one line the 13 callers
  // would otherwise each have needed
  return config.popup.activation === trigger || config.popup.activation === 'all';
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
  // `=== 'onFocus'`, not popupsOn(): under 'all' the pointer does get its
  // crosshair, and the keyboard's goes while the pointer is in use
  // (focusPopupsShown())
  return config.crosshair.isShown
    && !(config.chart.isShowPopups && config.popup.activation === 'onFocus');
}

/**
 * Whether the keyboard's popups (and its crosshair) show: popups are on,
 * focus is one of their triggers, and, under 'all', the keyboard is the
 * input in use. So under 'all', moving the pointer over the chart hides
 * the keyboard's popup in favor of the pointer's, and a key press, or the
 * pointer leaving the chart, brings it back.
 */
export function focusPopupsShown(
  config: {
    readonly popup: Pick<PopupConfig, 'activation'>;
    readonly chart: { readonly isShowPopups: boolean };
  },
  activeInput: ActiveInput,
): boolean {
  return config.chart.isShowPopups && popupsOn(config, 'onFocus')
    && (config.popup.activation !== 'all' || activeInput === 'keyboard');
}

/**
 * Whether a datapoint's hover or keyboard popup is left out because the
 * point is selected and its selection popup shows: the same popup twice in
 * one place. Only possible under 'all', the one value with selection popups
 * and hover or focus popups at once. Other owners (annotation, persistent)
 * aren't left out: their popups aren't the selection popup's copies.
 */
export function coveredBySelection(
  config: {
    readonly popup: Pick<PopupConfig, 'activation'>;
    readonly chart: { readonly isShowPopups: boolean };
  },
  owner: string,
  isSelected: boolean,
): boolean {
  return (owner === 'hover' || owner === 'focus') && isSelected
    && config.chart.isShowPopups && popupsOn(config, 'onSelect');
}

/**
 * The kind of popup the keyboard's step shows: the navigation cursor's type,
 * or 'datapoint' (a popup for each visited point) when points other than the
 * cursor's have been visited. Moving the cursor visits its points, so the two
 * usually match; visiting points through the API, as a press on a SparkBraille
 * cell does, leaves the cursor where it is. A chord, sequence, or series popup
 * would then be about the cursor's points, not the ones just visited.
 *
 * With nothing visited, it's still the cursor's type, as it was before this
 * check: that means the visit was cleared, not that other points were visited.
 */
export function focusPopupType(
  cursorType: string,
  /** Datapoint ids */
  cursorIds: readonly string[],
  visitedIds: ReadonlySet<string>,
): string {
  const isCursorVisited = visitedIds.size === new Set(cursorIds).size
    && cursorIds.every(id => visitedIds.has(id));
  return visitedIds.size === 0 || isCursorVisited ? cursorType : 'datapoint';
}

/**
 * Whether the keyboard's popup for a visited datapoint is built, and so
 * carries the text of the point's unselected annotations after its value
 * (one popup, not one for the value and another for the annotation). It's
 * built (by the point, or by a crosshair locked to it) when the keyboard's
 * popups show, the cursor is on single points (not a chord, sequence, or
 * series, which have popups of their own), and it isn't left out for a
 * selection popup under 'all'. Where it isn't built, each annotation gets a
 * popup of its own, with the value too. PopupLayer asks this for both, so
 * an annotation's text is shown exactly once.
 */
export function focusPopupCarriesAnnotations(
  config: {
    readonly popup: Pick<PopupConfig, 'activation'>;
    readonly chart: { readonly isShowPopups: boolean };
  },
  activeInput: ActiveInput,
  point: {
    /**
     * The kind of popup shown (focusPopupType()): 'chord', 'sequence',
     * 'series', or another
     */
    readonly cursorType: string;
    readonly isSelected: boolean;
  },
): boolean {
  return focusPopupsShown(config, activeInput)
    && !['chord', 'sequence', 'series'].includes(point.cursorType)
    && !coveredBySelection(config, 'focus', point.isSelected);
}

/**
 * The line a navigation popup adds after the point's value: the text of
 * each of the point's annotations that isn't selected, one per line, or
 * undefined when there are none. A selected annotation's text is left out,
 * since its own popup already shows it beside the navigation popup.
 */
export function navigationPopupNote(
  annotations: readonly { readonly id: string; readonly text: string }[],
  selectedIds: readonly string[],
): string | undefined {
  const texts = annotations
    .filter(annot => !selectedIds.includes(annot.id))
    .map(annot => annot.text);
  return texts.length ? texts.join('\n') : undefined;
}
