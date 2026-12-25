// POPUP ACTIVATION: popupsOn(), the one check of popup.activation;
// pointerCrosshairOn(); for 'all', focusPopupsShown() and
// coveredBySelection(); and which popup shows an annotation's text,
// focusPopupCarriesAnnotations() and navigationPopupNote()
// (lib/view/popup_activation.ts).
import { describe, it, expect } from 'vitest';
import {
  popupsOn, pointerCrosshairOn, focusPopupsShown, coveredBySelection,
  focusPopupCarriesAnnotations, focusPopupType, navigationPopupNote, type PopupTrigger,
} from '../../../../lib/view/popup_activation';

// The single triggers; 'all' is tested on its own
const TRIGGERS: PopupTrigger[] = ['onHover', 'onFocus', 'onSelect'];
// Only popup.activation is read, so a small object stands in for the config
const config = (activation: PopupTrigger) => ({ popup: { activation } });

describe('popupsOn', () => {
  it('is true only for the trigger that is set', () => {
    // Every pair of (setting, input asked about): 9 cases
    for (const set of TRIGGERS) {
      for (const asked of TRIGGERS) {
        expect(popupsOn(config(set), asked)).toBe(set === asked);
      }
    }
  });

  it('is true for every trigger under \'all\'', () => {
    for (const asked of TRIGGERS) {
      expect(popupsOn(config('all'), asked)).toBe(true);
    }
  });
});

describe('pointerCrosshairOn', () => {
  // The three settings it reads, as a small object
  const settings = (activation: PopupTrigger, isShowPopups: boolean, isShown: boolean) =>
    ({ popup: { activation }, chart: { isShowPopups }, crosshair: { isShown } });

  it('is false whenever the crosshair is off', () => {
    for (const activation of TRIGGERS) {
      expect(pointerCrosshairOn(settings(activation, true, false))).toBe(false);
      expect(pointerCrosshairOn(settings(activation, false, false))).toBe(false);
    }
  });

  it('is false in focus mode with popups on, so only the keyboard\'s crosshair shows', () => {
    expect(pointerCrosshairOn(settings('onFocus', true, true))).toBe(false);
  });

  it('is true in hover and selection modes', () => {
    expect(pointerCrosshairOn(settings('onHover', true, true))).toBe(true);
    expect(pointerCrosshairOn(settings('onSelect', true, true))).toBe(true);
  });

  it('is true under \'all\', where the pointer\'s crosshair replaces the keyboard\'s', () => {
    expect(pointerCrosshairOn(settings('all', true, true))).toBe(true);
  });

  it('is true with popups off, whatever the popup mode', () => {
    // The crosshair is then a tool of its own, not part of any popups
    for (const activation of TRIGGERS) {
      expect(pointerCrosshairOn(settings(activation, false, true))).toBe(true);
    }
  });
});

describe('focusPopupsShown', () => {
  const settings = (activation: PopupTrigger, isShowPopups = true) =>
    ({ popup: { activation }, chart: { isShowPopups } });

  it('is true under \'onFocus\' whichever input is in use', () => {
    expect(focusPopupsShown(settings('onFocus'), 'keyboard')).toBe(true);
    expect(focusPopupsShown(settings('onFocus'), 'pointer')).toBe(true);
  });

  it('under \'all\', is true only while the keyboard is in use: the last input wins', () => {
    expect(focusPopupsShown(settings('all'), 'keyboard')).toBe(true);
    expect(focusPopupsShown(settings('all'), 'pointer')).toBe(false);
  });

  it('is false when focus isn\'t a trigger, or popups are off', () => {
    expect(focusPopupsShown(settings('onHover'), 'keyboard')).toBe(false);
    expect(focusPopupsShown(settings('onSelect'), 'keyboard')).toBe(false);
    expect(focusPopupsShown(settings('all', false), 'keyboard')).toBe(false);
    expect(focusPopupsShown(settings('onFocus', false), 'keyboard')).toBe(false);
  });
});

describe('coveredBySelection', () => {
  const settings = (activation: PopupTrigger, isShowPopups = true) =>
    ({ popup: { activation }, chart: { isShowPopups } });

  it('leaves out hover and keyboard popups on a selected point under \'all\'', () => {
    expect(coveredBySelection(settings('all'), 'hover', true)).toBe(true);
    expect(coveredBySelection(settings('all'), 'focus', true)).toBe(true);
  });

  it('keeps them on a point that isn\'t selected', () => {
    expect(coveredBySelection(settings('all'), 'hover', false)).toBe(false);
    expect(coveredBySelection(settings('all'), 'focus', false)).toBe(false);
  });

  it('never leaves out selection, annotation, or persistent popups', () => {
    for (const owner of ['select', 'annotation', 'persistent']) {
      expect(coveredBySelection(settings('all'), owner, true)).toBe(false);
    }
  });

  it('leaves out nothing when there are no selection popups', () => {
    // Hover or focus alone: a selected point has no selection popup
    expect(coveredBySelection(settings('onHover'), 'hover', true)).toBe(false);
    expect(coveredBySelection(settings('onFocus'), 'focus', true)).toBe(false);
    // Popups off
    expect(coveredBySelection(settings('all', false), 'hover', true)).toBe(false);
  });
});

describe('focusPopupType', () => {
  it("is the cursor's while its own points are the visited ones", () => {
    expect(focusPopupType('chord', ['a@1', 'b@1'], new Set(['b@1', 'a@1']))).toBe('chord');
  });

  it("is the points' own when others are visited, even some of the cursor's", () => {
    expect(focusPopupType('series', ['a@0', 'a@1'], new Set(['b@1']))).toBe('datapoint');
    expect(focusPopupType('series', ['a@0', 'a@1'], new Set(['a@1']))).toBe('datapoint');
    expect(focusPopupType('chord', ['a@1', 'b@1'], new Set(['a@1', 'b@1', 'a@2']))).toBe('datapoint');
  });

  it("is the cursor's when nothing is visited", () => {
    expect(focusPopupType('series', ['a@0'], new Set())).toBe('series');
  });
});

describe('focusPopupCarriesAnnotations', () => {
  const settings = (activation: PopupTrigger, isShowPopups = true) =>
    ({ popup: { activation }, chart: { isShowPopups } });
  // A visited point under the plain conditions: a single-point cursor, not
  // selected (with the crosshair on, its popup is the crosshair's, which
  // carries the text too)
  const point = { cursorType: 'datapoint', isSelected: false };

  it('is true when the keyboard\'s popup for the point is built', () => {
    expect(focusPopupCarriesAnnotations(settings('onFocus'), 'keyboard', point)).toBe(true);
    expect(focusPopupCarriesAnnotations(settings('all'), 'keyboard', point)).toBe(true);
  });

  it('is false when the keyboard\'s popups don\'t show', () => {
    expect(focusPopupCarriesAnnotations(settings('onHover'), 'keyboard', point)).toBe(false);
    expect(focusPopupCarriesAnnotations(settings('onFocus', false), 'keyboard', point)).toBe(false);
    // Under 'all', the pointer in use
    expect(focusPopupCarriesAnnotations(settings('all'), 'pointer', point)).toBe(false);
  });

  it('is false for chord, sequence, and series cursors, which have popups of their own', () => {
    for (const cursorType of ['chord', 'sequence', 'series']) {
      expect(focusPopupCarriesAnnotations(settings('onFocus'), 'keyboard', { ...point, cursorType })).toBe(false);
    }
  });

  it('is false under \'all\' for a selected point, whose selection popup shows instead', () => {
    expect(focusPopupCarriesAnnotations(settings('all'), 'keyboard', { ...point, isSelected: true })).toBe(false);
    // Without selection popups, a selected point still gets the keyboard's
    expect(focusPopupCarriesAnnotations(settings('onFocus'), 'keyboard', { ...point, isSelected: true })).toBe(true);
  });
});

describe('navigationPopupNote', () => {
  const annots = [{ id: 'a', text: 'Peak' }, { id: 'b', text: 'Recount' }];

  it('is every unselected annotation\'s text, one per line', () => {
    expect(navigationPopupNote(annots, [])).toBe('Peak\nRecount');
  });

  it('leaves out selected annotations, whose own popups show their text', () => {
    expect(navigationPopupNote(annots, ['a'])).toBe('Recount');
  });

  it('is undefined with no annotations, or all of them selected', () => {
    expect(navigationPopupNote([], [])).toBeUndefined();
    expect(navigationPopupNote(annots, ['a', 'b'])).toBeUndefined();
  });
});
