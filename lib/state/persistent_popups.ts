// PERSISTENT POPUPS: popups that stay up until they're removed, whatever the
// pointer, the keyboard, or the selection does, and that show only while
// their conditions hold.
//
// Why: every other popup belongs to an input (hover, focus, selection) or to
// an annotation, and goes when that input moves on. A persistent popup is
// for keeping one up on purpose: pinning a datapoint's value while you look
// elsewhere, say. When and how users or authors make them (an API call, a
// key, a ParaAction) isn't decided yet; this is the capability those will
// use. ParaState holds them (addPersistentPopup(), persist(), and so on);
// PopupLayer draws them.
//
// What's kept is a *description* of each popup (what it's on, and its text
// if it isn't the usual one), not a Popup object. A Popup's position is
// fixed when it's made, and the datapoint views it points to are replaced
// whenever the chart is laid out again (resizing, some setting changes). So
// PopupLayer builds the Popups from these descriptions, and builds them
// again only when the layout or the descriptions change, not on every
// render.
//
// This module is plain TypeScript, with no views, so its rules can be
// unit-tested on small objects (src/tests/unit/state/persistent_popups.test.ts).
//
// Design: _ignore/ai/claude/popup-fixes-plan.md (persistent popups).

import type { PopupConfig } from '../config/config_types';

// `type` makes these unions: a target is either the first shape or the
// second, and `kind` says which. Code that checks `target.kind` can then
// use that shape's fields; the compiler knows which ones exist.
/** What a persistent popup is on. */
export type PopupTarget =
  /** One datapoint, by its datapoint id (`makeDatapointId()`: `series@index`) */
  | { readonly kind: 'datapoint'; readonly datapointId: string }
  /**
   * A sequence: datapoints `start` up to, not including, `end`, in one
   * series (the same numbers as `makeSequenceId()`)
   */
  | { readonly kind: 'sequence'; readonly seriesKey: string; readonly start: number; readonly end: number };

/**
 * What a popup shows, enough to build it again: its target, and its text
 * when that isn't the target's usual text (a datapoint's value summary, or
 * a sequence's trend). Popups that can be made persistent carry one of
 * these (`Popup.source`), which is how `persist()` knows what to keep.
 */
export interface PopupSource {
  readonly target: PopupTarget;
  // `?` makes it optional: left out, the popup shows its target's usual
  // text, worked out again each time it's built, so it stays current
  readonly text?: string;
  /**
   * A line added after the text: an annotation's text, for an annotation
   * popup, which shows the point's value and then the annotation. Kept
   * apart from `text` so the value part is still worked out afresh.
   */
  readonly note?: string;
}

/**
 * When a persistent popup shows. Each condition left out always holds, so
 * `{}` (or no conditions at all) means "always". All the conditions given
 * must hold. (Whether popups are on, chart.isShowPopups, isn't one of them:
 * a persistent popup was kept up on purpose, so it shows either way, as
 * annotation popups do.)
 *
 * In the triggers' vocabulary on purpose, so a condition reads like the
 * setting it depends on. More can be added (the last input, once the 'all'
 * setting brings it; a mode); each needs a field here, a field in
 * PopupContext, and a line in conditionsHold().
 */
export interface PopupConditions {
  /**
   * Shows only while "When popup appears" (popup.activation) is one of
   * these. `readonly` arrays can't be changed in place, so a set of
   * conditions given to ParaState can't be changed behind its back.
   */
  readonly activation?: readonly PopupConfig['activation'][];
  /** true: only while the Tour Guide is on; false: only while it's off */
  readonly tourGuide?: boolean;
}

/** A persistent popup: its id, what it shows, and when. */
export interface PersistentPopup extends PopupSource {
  /** Its own id, for removing it. Unique among persistent popups. */
  readonly id: string;
  readonly when?: PopupConditions;
}

/** The facts conditions are checked against: one per kind of condition. */
export interface PopupContext {
  readonly activation: PopupConfig['activation'];
  readonly tourGuide: boolean;
}

/**
 * The context, from the settings. `config` only needs the two settings
 * read, so a test can pass a small object.
 */
export function popupContext(config: {
  readonly popup: Pick<PopupConfig, 'activation'>;
  readonly ui: { readonly isTourGuideEnabled: boolean };
}): PopupContext {
  return {
    activation: config.popup.activation,
    tourGuide: config.ui.isTourGuideEnabled,
  };
}

/** Whether every condition in `when` holds in `context`. */
export function conditionsHold(when: PopupConditions | undefined, context: PopupContext): boolean {
  // `!when`: no conditions at all, so nothing can fail
  if (!when) {
    return true;
  }
  // Each line: the condition is left out, or it matches
  if (when.activation && !when.activation.includes(context.activation)) {
    return false;
  }
  if (when.tourGuide !== undefined && when.tourGuide !== context.tourGuide) {
    return false;
  }
  return true;
}

/** Whether two targets are the same datapoint or the same sequence. */
export function sameTarget(a: PopupTarget, b: PopupTarget): boolean {
  if (a.kind === 'datapoint' && b.kind === 'datapoint') {
    return a.datapointId === b.datapointId;
  }
  if (a.kind === 'sequence' && b.kind === 'sequence') {
    return a.seriesKey === b.seriesKey && a.start === b.start && a.end === b.end;
  }
  return false;
}

/**
 * Whether two popups show the same thing: the same target, the same text
 * (both the usual text, or the same custom text), and the same note.
 *
 * This, not "on the same point", is what counts as a duplicate. A point can
 * have several popups with different content (a value and an annotation,
 * say); only a second copy of the *same* content is left out.
 */
export function sameContent(a: PopupSource, b: PopupSource): boolean {
  return sameTarget(a.target, b.target) && a.text === b.text && a.note === b.note;
}

/** Whether two sets of conditions are the same (no conditions = `{}`). */
export function sameConditions(a: PopupConditions | undefined, b: PopupConditions | undefined): boolean {
  // A left-out activation list (any value) isn't the same as an empty one
  // (no value at all), so `!!` (is it there?) is compared first
  const aActivation = a?.activation;
  const bActivation = b?.activation;
  if (!!aActivation !== !!bActivation) {
    return false;
  }
  if (aActivation && bActivation
    && (aActivation.length !== bActivation.length
      || aActivation.some((value, i) => value !== bActivation[i]))) {
    return false;
  }
  return a?.tourGuide === b?.tourGuide;
}

/** Whether two persistent popups are the same in every way: id, content, and conditions. */
export function samePersistentPopup(a: PersistentPopup, b: PersistentPopup): boolean {
  return a.id === b.id && sameContent(a, b) && sameConditions(a.when, b.when);
}

/**
 * The popup id for an annotation: its persistent popup's while it's
 * selected, its annotation popup's otherwise. One function, so the code
 * that makes these popups (PopupLayer) and the code that removes them
 * (ParaState, when an annotation goes) can't disagree.
 */
export function annotationPopupId(annotationId: string): string {
  return `annotation:${annotationId}`;
}
