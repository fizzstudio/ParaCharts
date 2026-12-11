// PERSISTENT POPUPS: the rules for when one shows and what counts as the
// same popup (lib/state/persistent_popups.ts). ParaState's methods that use
// them are tested in parastate.test.ts.
import { describe, it, expect } from 'vitest';
import {
  annotationPopupId, conditionsHold, popupContext, sameConditions, sameContent, samePersistentPopup, sameTarget,
  type PopupContext, type PopupTarget,
} from '../../../../lib/state/persistent_popups';

const context = (activation: PopupContext['activation'], tourGuide = false): PopupContext =>
  ({ activation, tourGuide });
const point = (datapointId: string): PopupTarget => ({ kind: 'datapoint', datapointId });
const sequence = (seriesKey: string, start: number, end: number): PopupTarget =>
  ({ kind: 'sequence', seriesKey, start, end });

describe('popupContext', () => {
  it('reads popup.activation and the Tour Guide setting', () => {
    expect(popupContext({ popup: { activation: 'onSelect' }, ui: { isTourGuideEnabled: true } }))
      .toEqual({ activation: 'onSelect', tourGuide: true });
  });
});

describe('conditionsHold', () => {
  it('holds with no conditions, or empty ones', () => {
    expect(conditionsHold(undefined, context('onHover'))).toBe(true);
    expect(conditionsHold({}, context('onFocus', true))).toBe(true);
  });

  it('holds only while popup.activation is one of those given', () => {
    const when = { activation: ['onFocus', 'onSelect'] as const };
    expect(conditionsHold(when, context('onFocus'))).toBe(true);
    expect(conditionsHold(when, context('onSelect'))).toBe(true);
    expect(conditionsHold(when, context('onHover'))).toBe(false);
  });

  it('holds only in or out of the Tour Guide, as asked', () => {
    expect(conditionsHold({ tourGuide: true }, context('onHover', true))).toBe(true);
    expect(conditionsHold({ tourGuide: true }, context('onHover', false))).toBe(false);
    expect(conditionsHold({ tourGuide: false }, context('onHover', false))).toBe(true);
    expect(conditionsHold({ tourGuide: false }, context('onHover', true))).toBe(false);
  });

  it('needs every condition given to hold', () => {
    const when = { activation: ['onHover'] as const, tourGuide: true };
    expect(conditionsHold(when, context('onHover', true))).toBe(true);
    expect(conditionsHold(when, context('onHover', false))).toBe(false);
    expect(conditionsHold(when, context('onFocus', true))).toBe(false);
  });
});

describe('sameTarget', () => {
  it('matches the same datapoint, or the same sequence', () => {
    expect(sameTarget(point('a@1'), point('a@1'))).toBe(true);
    expect(sameTarget(point('a@1'), point('a@2'))).toBe(false);
    expect(sameTarget(sequence('a', 0, 3), sequence('a', 0, 3))).toBe(true);
    expect(sameTarget(sequence('a', 0, 3), sequence('a', 0, 4))).toBe(false);
    expect(sameTarget(sequence('a', 0, 3), sequence('b', 0, 3))).toBe(false);
  });

  it('never matches a datapoint with a sequence', () => {
    expect(sameTarget(point('a@0'), sequence('a', 0, 1))).toBe(false);
  });
});

describe('sameContent', () => {
  it('is the same target with the same text, or both with the usual text', () => {
    expect(sameContent({ target: point('a@1') }, { target: point('a@1') })).toBe(true);
    expect(sameContent({ target: point('a@1'), text: 'Note' }, { target: point('a@1'), text: 'Note' })).toBe(true);
  });

  it('is different content when the text differs, though on the same point', () => {
    // A point can have several popups; only an exact copy is a duplicate
    expect(sameContent({ target: point('a@1') }, { target: point('a@1'), text: 'Note' })).toBe(false);
    expect(sameContent({ target: point('a@1'), text: 'One' }, { target: point('a@1'), text: 'Two' })).toBe(false);
  });

  it('is different content when the note differs', () => {
    // An annotation popup (value plus note) isn't a copy of the value popup
    expect(sameContent({ target: point('a@1') }, { target: point('a@1'), note: 'Peak' })).toBe(false);
    expect(sameContent({ target: point('a@1'), note: 'Peak' }, { target: point('a@1'), note: 'Peak' })).toBe(true);
  });

  it('is different content on a different point', () => {
    expect(sameContent({ target: point('a@1') }, { target: point('a@2') })).toBe(false);
  });
});

describe('sameConditions', () => {
  it('treats no conditions and empty ones as the same', () => {
    expect(sameConditions(undefined, {})).toBe(true);
    expect(sameConditions(undefined, undefined)).toBe(true);
  });

  it('compares the activation lists, in order', () => {
    expect(sameConditions({ activation: ['onHover'] }, { activation: ['onHover'] })).toBe(true);
    expect(sameConditions({ activation: ['onHover'] }, { activation: ['onFocus'] })).toBe(false);
    expect(sameConditions({ activation: ['onHover'] }, { activation: ['onHover', 'onFocus'] })).toBe(false);
  });

  it('tells a left-out activation list (any) from an empty one (none)', () => {
    expect(sameConditions({}, { activation: [] })).toBe(false);
  });

  it('compares the Tour Guide condition', () => {
    expect(sameConditions({ tourGuide: true }, { tourGuide: true })).toBe(true);
    expect(sameConditions({ tourGuide: true }, {})).toBe(false);
  });
});

describe('samePersistentPopup', () => {
  const popup = { id: 'p', target: point('a@1') };
  it('needs the same id, content, and conditions', () => {
    expect(samePersistentPopup(popup, { ...popup })).toBe(true);
    expect(samePersistentPopup(popup, { ...popup, id: 'q' })).toBe(false);
    expect(samePersistentPopup(popup, { ...popup, text: 'Note' })).toBe(false);
    expect(samePersistentPopup(popup, { ...popup, when: { tourGuide: true } })).toBe(false);
  });
});

describe('annotationPopupId', () => {
  it('starts every id with the same prefix, the one for the empty id', () => {
    // PopupLayer passes annotationPopupId('') to syncPersistentPopups() as
    // the prefix of all of them
    expect(annotationPopupId('note-1').startsWith(annotationPopupId(''))).toBe(true);
    expect(annotationPopupId('note-1')).not.toBe(annotationPopupId('note-2'));
  });
});
