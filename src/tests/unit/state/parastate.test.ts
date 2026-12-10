import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ParaState, datapointIdToCursor, makeDatapointId, makeSequenceId } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';

describe('ParaState', () => {

  describe('Utility Functions', () => {
    it('should create datapoint ID from seriesKey and index', () => {
      const id = makeDatapointId('series1', 5);
      expect(id).toBe('series1@5');
    });

    it('should parse datapoint ID to cursor', () => {
      const cursor = datapointIdToCursor('series1@10');
      expect(cursor).toEqual({ seriesKey: 'series1', index: 10 });
    });

    it('should create sequence ID from seriesKey and indices', () => {
      const id = makeSequenceId('series1', 0, 10);
      expect(id).toBe('series1@0-10');
    });
  });

  describe('Initialization', () => {
    let globalState: GlobalState;

    beforeEach(() => {
      globalState = new GlobalState({});
    });

    it('should initialize with minimal settings', () => {
      const state = new ParaState(globalState, {});
      expect(state).toBeDefined();
      expect(state.config).toBeDefined();
      expect(state.dataState).toBe('initial');
    });

    it('should initialize with custom settings', () => {
      const state = new ParaState(globalState, {
        'chart.width': 1024
      });
      expect(state.config.chart?.width).toBe(1024);
    });

    it('should register callbacks', () => {
      const state = new ParaState(globalState, {});
      const onUpdate = vi.fn();
      const onNotice = vi.fn();

      state.registerCallbacks({ onUpdate, onNotice });

      state.requestUpdate();
      expect(onUpdate).toHaveBeenCalledOnce();

      state.postNotice('test', { data: 'value' });
      expect(onNotice).toHaveBeenCalledWith('test', { data: 'value' });
    });
  });

  describe('Settings Management', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('should update settings using valid path', () => {
      const originalWidth = state.config.chart?.width;

      state.updateConfig(draft => {
        draft.chart!.width = 2048;
      });

      expect(state.config.chart?.width).toBe(2048);
      expect(state.config.chart?.width).not.toBe(originalWidth);
    });

    it('should notify observers on setting change', () => {
      const observer = vi.fn();
      state.observeSetting('chart.width', observer);

      state.updateConfig(draft => {
        draft.chart!.width = 1920;
      });

      expect(observer).toHaveBeenCalledOnce();
    });

    it('should unobserve settings', () => {
      const observer = vi.fn();
      state.observeSetting('chart.width', observer);
      state.unobserveSetting('chart.width', observer);

      state.updateConfig(draft => {
        draft.chart!.width = 1920;
      });

      expect(observer).not.toHaveBeenCalled();
    });

    it('should throw when observing same setting twice with same observer', () => {
      const observer = vi.fn();
      state.observeSetting('chart.width', observer);

      expect(() => {
        state.observeSetting('chart.width', observer);
      }).toThrow(/already registered/);
    });

    it('should throw when unobserving non-existent observer', () => {
      const observer = vi.fn();

      expect(() => {
        state.unobserveSetting('chart.width', observer);
      }).toThrow(/no observers/);
    });

    it('should skip observers when ignoreObservers flag is true', () => {
      const observer = vi.fn();
      state.observeSetting('chart.width', observer);

      state.updateConfig(draft => {
        draft.chart!.width = 1920;
      }, true);

      expect(observer).not.toHaveBeenCalled();
    });
  });

  describe('Series Visibility - Lowlight', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('should dim a series', () => {
      state.dimSeries('series1');
      expect(state.isSeriesDimmed('series1')).toBe(true);
    });

    it('should not duplicate dimmed series', () => {
      state.dimSeries('series1');
      state.dimSeries('series1');
      expect(state['_dimmedSeries']).toHaveLength(1);
    });

    it('should clear series dimming', () => {
      state.dimSeries('series1');
      state.clearSeriesDimming('series1');
      expect(state.isSeriesDimmed('series1')).toBe(false);
    });

    it('should clear all series dimming', () => {
      state.dimSeries('series1');
      state.dimSeries('series2');
      state.clearAllSeriesDimming();
      expect(state.isSeriesDimmed('series1')).toBe(false);
      expect(state.isSeriesDimmed('series2')).toBe(false);
    });
  });

  describe('Series Visibility - Hide', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('should hide a series', () => {
      state.hideSeries('series1');
      expect(state.isSeriesHidden('series1')).toBe(true);
    });

    it('should not duplicate hidden series', () => {
      state.hideSeries('series1');
      state.hideSeries('series1');
      expect(state['_hiddenSeries']).toHaveLength(1);
    });

    it('should unhide a series', () => {
      state.hideSeries('series1');
      state.unhideSeries('series1');
      expect(state.isSeriesHidden('series1')).toBe(false);
    });

    it('should unhide all series', () => {
      state.hideSeries('series1');
      state.hideSeries('series2');
      state.unhideAllSeries();
      expect(state.isSeriesHidden('series1')).toBe(false);
      expect(state.isSeriesHidden('series2')).toBe(false);
    });
  });
/*
  describe('Datapoint Highlighting', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('should highlight a datapoint', () => {
      state.highlightDatapoint('series1', 0);
      expect(state.isDatapointHighlighted('series1', 0)).toBe(true);
    });

    it('should clear a highlight', () => {
      state.highlightDatapoint('series1', 0);
      state.clearDatapointHighlight('series1', 0);
      expect(state.isDatapointHighlighted('series1', 0)).toBe(false);
    });

    it('should clear all highlights', () => {
      state.highlightDatapoint('series1', 0);
      state.highlightDatapoint('series2', 1);
      state.clearAllDatapointHighlights();
      expect(state.isDatapointHighlighted('series1', 0)).toBe(false);
      expect(state.isDatapointHighlighted('series2', 1)).toBe(false);
    });

    it('should get highlighted datapoints set', () => {
      state.highlightDatapoint('series1', 0);
      state.highlightDatapoint('series1', 1);
      const highlighted = state.highlightedDatapoints;
      expect(highlighted.size).toBe(2);
      expect(highlighted.has('series1@0')).toBe(true);
      expect(highlighted.has('series1@1')).toBe(true);
    });
  });

  describe('Sequence Highlighting', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('should highlight a sequence', () => {
      state.highlightSequence('series1', 0, 5);
      const sequences = state.highlightedSequences;
      expect(sequences.has('series1@0-5')).toBe(true);
    });

    it('should clear a sequence highlight', () => {
      state.highlightSequence('series1', 0, 5);
      state.clearSequenceHighlight('series1', 0, 5);
      expect(state.highlightedSequences.size).toBe(0);
    });

    it('should clear all sequence highlights', () => {
      state.highlightSequence('series1', 0, 5);
      state.highlightSequence('series2', 2, 8);
      state.clearAllSequenceHighlights();
      expect(state.highlightedSequences.size).toBe(0);
    });
  });
*/
  describe('Range Highlighting', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('should highlight a range', () => {
      state.highlightRange(0.2, 0.8);
      expect(state.rangeHighlights).toHaveLength(1);
      expect(state.rangeHighlights[0]).toEqual({
        startPortion: 0.2,
        endPortion: 0.8
      });
    });

    it('should unhighlight a range', () => {
      state.highlightRange(0.2, 0.8);
      state.clearRangeHighlight(0.2, 0.8);
      expect(state.rangeHighlights).toHaveLength(0);
    });
  });

  describe('Announcements', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('should announce a string message', () => {
      state.announce('Test message');
      expect(state.announcement.text).toBe('Test message');
      expect(state.announcement.html).toBe('Test message');
    });

    it('should announce array of strings with line breaks', () => {
      state.announce(['Line 1', 'Line 2', 'Line 3']);
      expect(state.announcement.text).toContain('Line 1');
      expect(state.announcement.text).toContain('Line 2');
      expect(state.announcement.text).toContain('\r\n');
    });

    it('should announce HighlightedSummary', () => {
      const summary = {
        text: 'Summary text',
        html: '<span>Summary</span>',
        highlights: [{ start: 0, end: 7, phrasecode: '0' }]
      };
      state.announce(summary);
      expect(state.announcement.text).toBe('Summary text');
      expect(state.announcement.html).toBe('<span>Summary</span>');
      expect(state.announcement.highlights).toHaveLength(1);
    });

    it('should set clear flag', () => {
      state.announce('Message', true);
      expect(state.announcement.clear).toBe(true);
    });

    it('should set startFrom position', () => {
      state.announce('Message', false, 10);
      expect(state.announcement.startFrom).toBe(10);
    });

    it('should not update announcement when disabled', () => {
      state.updateConfig(draft => {
        draft.ui!.isAnnouncementEnabled = false;
      });

      state.announce('Test');
      // When announcements are disabled, the text should not be updated
      expect(state.announcement.text).toBe('');
    });
  });

  describe('Popups', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    // ParaState's popups are in its popup store, by owner
    // (popup_store.test.ts tests the store itself)
    it('should remove popup by id', () => {
      state.popupStore.add('hover', { id: 'popup1', text: 'Test 1' } as any);
      state.popupStore.add('hover', { id: 'popup2', text: 'Test 2' } as any);

      state.removePopup('popup1');
      const popups = state.popupStore.get('hover');
      expect(popups).toHaveLength(1);
      expect(popups[0].id).toBe('popup2');
    });

    it('should remove nothing for an id that isn\'t there', () => {
      state.popupStore.add('hover', { id: 'popup1', text: 'Test 1' } as any);

      state.removePopup('missing');
      expect(state.popupStore.get('hover')).toHaveLength(1);
    });

    it('should remove a popup from the owner given, and only there', () => {
      // A datapoint's annotation popup and its hover popup share its id
      state.popupStore.add('hover', { id: 'dp1' } as any);
      state.popupStore.add('annotation', { id: 'dp1' } as any);

      state.removePopup('dp1', 'annotation');
      expect(state.popupStore.has('annotation', 'dp1')).toBe(false);
      expect(state.popupStore.has('hover', 'dp1')).toBe(true);
    });

    it('should clear only hover popups and the hover crosshair when the pointer leaves', () => {
      state.popupStore.add('hover', { id: 'hovered' } as any);
      state.popupStore.add('focus', { id: 'visited' } as any);
      state.popupStore.add('select', { id: 'selected' } as any);
      state.popupStore.add('annotation', { id: 'annotated' } as any);
      state.crosshairStore.add('hover', { id: 'pointer', popups: [] });
      state.crosshairStore.add('focus', { id: 'keyboard', popups: [] });

      state.clearHoverPopups();
      expect(state.popupStore.all().map(p => p.id)).toEqual(['visited', 'annotated', 'selected']);
      expect(state.crosshairStore.all().map(c => c.id)).toEqual(['keyboard']);
    });

    it('should clear all popups and crosshairs', () => {
      state.popupStore.add('hover', { id: 'popup1', text: 'Test 1' } as any);
      state.popupStore.add('focus', { id: 'popup2', text: 'Test 2' } as any);
      state.popupStore.add('select', { id: 'popup3', text: 'Test 3' } as any);
      state.crosshairStore.add('hover', { id: 'crosshair1', popups: [] });

      state.clearPopups();
      expect(state.popupStore.all()).toHaveLength(0);
      expect(state.crosshairStore.all()).toHaveLength(0);
    });
  });

  // The input in use, for popup.activation 'all' (popup_activation.ts)
  describe('Active input', () => {
    let state: ParaState;

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
      state.popupStore.add('hover', { id: 'hovered' } as any);
      state.crosshairStore.add('hover', { id: 'hover-crosshair', popups: [] });
      state.popupStore.add('focus', { id: 'visited' } as any);
    });

    it('starts as the keyboard, since nothing is hovered', () => {
      expect(state.activeInput).toBe('keyboard');
    });

    it('records the input used', () => {
      state.setActiveInput('pointer');
      expect(state.activeInput).toBe('pointer');
      state.setActiveInput('keyboard');
      expect(state.activeInput).toBe('keyboard');
    });

    it('under \'all\', removes what the pointer showed on switching to the keyboard', () => {
      state.updateConfig(draft => {
        draft.popup.activation = 'all';
      });
      state.setActiveInput('pointer');
      state.setActiveInput('keyboard');
      expect(state.popupStore.get('hover')).toEqual([]);
      expect(state.crosshairStore.get('hover')).toEqual([]);
      // The keyboard's own popups stay
      expect(state.popupStore.has('focus', 'visited')).toBe(true);
    });

    it('with any one trigger, leaves the pointer\'s popups alone', () => {
      state.setActiveInput('pointer');
      state.setActiveInput('keyboard');
      expect(state.popupStore.has('hover', 'hovered')).toBe(true);
      expect(state.crosshairStore.has('hover', 'hover-crosshair')).toBe(true);
    });
  });

  // Persistent popups (persistent_popups.ts has the rules; this tests
  // ParaState keeping them)
  describe('Persistent popups', () => {
    let state: ParaState;
    const ids = () => state.persistentPopups.map(p => p.id);
    const shownIds = () => state.shownPersistentPopups.map(p => p.id);
    const onPoint = (id: string, datapointId: string, text?: string) =>
      ({ id, target: { kind: 'datapoint' as const, datapointId }, text });

    beforeEach(() => {
      state = new ParaState(new GlobalState({}), {});
    });

    it('starts with none', () => {
      expect(state.persistentPopups).toEqual([]);
    });

    it('adds them, in order', () => {
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      state.addPersistentPopup(onPoint('p2', 'a@2'));
      expect(ids()).toEqual(['p1', 'p2']);
    });

    it('replaces one with the same id', () => {
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      state.addPersistentPopup(onPoint('p1', 'a@2'));
      expect(state.persistentPopups).toEqual([onPoint('p1', 'a@2')]);
    });

    it('replaces one with the same content, so it isn\'t drawn twice', () => {
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      state.addPersistentPopup(onPoint('p2', 'a@1'));
      expect(ids()).toEqual(['p2']);
    });

    it('keeps several on one point when their text differs', () => {
      state.addPersistentPopup(onPoint('value', 'a@1'));
      state.addPersistentPopup(onPoint('note', 'a@1', 'A note'));
      state.addPersistentPopup(onPoint('other', 'a@1', 'Another note'));
      expect(ids()).toEqual(['value', 'note', 'other']);
    });

    it('keeps its own copy, so changing the caller\'s object changes nothing', () => {
      const popup = { ...onPoint('p1', 'a@1'), when: { tourGuide: true } };
      state.addPersistentPopup(popup);
      popup.when.tourGuide = false;
      expect(state.persistentPopups[0].when).toEqual({ tourGuide: true });
    });

    it('removes by id, and does nothing for an id that isn\'t there', () => {
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      state.addPersistentPopup(onPoint('p2', 'a@2'));
      state.removePersistentPopup('missing');
      state.removePersistentPopup('p1');
      expect(ids()).toEqual(['p2']);
    });

    it('clears them all', () => {
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      state.clearPersistentPopups();
      expect(state.persistentPopups).toEqual([]);
    });

    it('survives clearPopups(), as for the Tour Guide starting or ending', () => {
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      state.clearPopups();
      expect(ids()).toEqual(['p1']);
    });

    it('gives a new version object on every change, the same one otherwise', () => {
      const before = state.persistentPopupsVersion;
      expect(state.persistentPopupsVersion).toBe(before);
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      const added = state.persistentPopupsVersion;
      expect(added).not.toBe(before);
      state.removePersistentPopup('missing');
      expect(state.persistentPopupsVersion).toBe(added);
      state.removePersistentPopup('p1');
      expect(state.persistentPopupsVersion).not.toBe(added);
    });

    it('shows only those whose conditions hold', () => {
      state.addPersistentPopup(onPoint('always', 'a@1'));
      state.addPersistentPopup({ ...onPoint('onFocus', 'a@2'), when: { activation: ['onFocus'] } });
      // The default is onHover
      expect(shownIds()).toEqual(['always']);
      state.updateConfig(draft => {
        draft.popup.activation = 'onFocus';
      });
      expect(shownIds()).toEqual(['always', 'onFocus']);
    });

    it('shows them whether popups are on or off', () => {
      // Kept up on purpose, so the popups setting doesn't hide them
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      for (const isShowPopups of [false, true]) {
        state.updateConfig(draft => {
          draft.chart.isShowPopups = isShowPopups;
        });
        expect(shownIds()).toEqual(['p1']);
      }
    });

    it('hides one while its conditions don\'t hold, without removing it', () => {
      state.addPersistentPopup({ ...onPoint('p1', 'a@1'), when: { tourGuide: true } });
      expect(shownIds()).toEqual([]);
      expect(ids()).toEqual(['p1']);
    });

    it('says whether the same content shows persistently, for leaving out copies', () => {
      state.addPersistentPopup(onPoint('p1', 'a@1'));
      const valueOfA1 = { target: { kind: 'datapoint' as const, datapointId: 'a@1' } };
      expect(state.isShownPersistent(valueOfA1)).toBe(true);
      // Different text on the same point isn't a copy
      expect(state.isShownPersistent({ ...valueOfA1, text: 'A note' })).toBe(false);
      // Not while it's hidden by its conditions
      state.addPersistentPopup({ ...onPoint('p1', 'a@1'), when: { tourGuide: true } });
      expect(state.isShownPersistent(valueOfA1)).toBe(false);
    });

    describe('syncPersistentPopups()', () => {
      it('makes the ones with the prefix exactly those given, leaving the rest', () => {
        state.addPersistentPopup(onPoint('mine', 'a@9'));
        state.syncPersistentPopups('annotation:', [onPoint('annotation:1', 'a@1'), onPoint('annotation:2', 'a@2')]);
        expect(ids()).toEqual(['mine', 'annotation:1', 'annotation:2']);
        // One deselected
        state.syncPersistentPopups('annotation:', [onPoint('annotation:2', 'a@2')]);
        expect(ids()).toEqual(['mine', 'annotation:2']);
        // None left
        state.syncPersistentPopups('annotation:', []);
        expect(ids()).toEqual(['mine']);
      });

      it('changes nothing when they\'re already the same, so nothing is built again', () => {
        state.syncPersistentPopups('annotation:', [onPoint('annotation:1', 'a@1')]);
        const version = state.persistentPopupsVersion;
        // New objects, same popups: as on every render
        state.syncPersistentPopups('annotation:', [onPoint('annotation:1', 'a@1')]);
        expect(state.persistentPopupsVersion).toBe(version);
      });

      it('changes when one of them changes', () => {
        state.syncPersistentPopups('annotation:', [onPoint('annotation:1', 'a@1')]);
        const version = state.persistentPopupsVersion;
        state.syncPersistentPopups('annotation:', [onPoint('annotation:1', 'a@1', 'New text')]);
        expect(state.persistentPopupsVersion).not.toBe(version);
      });

      it('replaces another persistent popup with the same content', () => {
        state.addPersistentPopup(onPoint('persisted', 'a@1'));
        state.syncPersistentPopups('annotation:', [onPoint('annotation:1', 'a@1')]);
        expect(ids()).toEqual(['annotation:1']);
      });
    });

    describe('persist()', () => {
      // A popup that says what it shows, as datapoint and sequence popups do
      const valuePopup = (id: string, datapointId: string) =>
        ({ id, source: { target: { kind: 'datapoint', datapointId } } }) as any;

      it('moves a popup from its owner to the persistent popups, and returns the new id', () => {
        state.popupStore.add('focus', valuePopup('view-1', 'a@1'));
        const id = state.persist('focus', 'view-1', { activation: ['onFocus'] });
        expect(id).not.toBeNull();
        expect(state.persistentPopups).toEqual([{
          id, target: { kind: 'datapoint', datapointId: 'a@1' }, when: { activation: ['onFocus'] },
        }]);
        expect(state.popupStore.has('focus', 'view-1')).toBe(false);
      });

      it('gives each persisted popup its own id', () => {
        state.popupStore.add('hover', valuePopup('view-1', 'a@1'));
        state.popupStore.add('hover', valuePopup('view-2', 'a@2'));
        const first = state.persist('hover', 'view-1');
        const second = state.persist('hover', 'view-2');
        expect(first).not.toBe(second);
        expect(ids()).toEqual([first, second]);
      });

      it('returns null, changing nothing, for a popup that isn\'t there', () => {
        state.popupStore.add('hover', valuePopup('view-1', 'a@1'));
        // Right id, wrong owner
        expect(state.persist('focus', 'view-1')).toBeNull();
        expect(state.persistentPopups).toEqual([]);
        expect(state.popupStore.has('hover', 'view-1')).toBe(true);
      });

      it('returns null for a popup that can\'t say what it shows', () => {
        // Tooltips and tick label popups have no source
        state.popupStore.add('hover', { id: 'tooltip' } as any);
        expect(state.persist('hover', 'tooltip')).toBeNull();
        expect(state.popupStore.has('hover', 'tooltip')).toBe(true);
      });
    });
  });

  describe('Page size', () => {
    let globalState: GlobalState;

    beforeEach(() => {
      globalState = new GlobalState({});
    });

    it('is chart.pageSize outside tactile mode (auto by default)', () => {
      const state = new ParaState(globalState, {});
      expect(state.pageSize).toBe('auto');
      const a4 = new ParaState(globalState, { 'chart.pageSize': 'a4_portrait' });
      expect(a4.pageSize).toBe('a4_portrait');
    });

    it('is chart.tactilePageSize in tactile mode (letter landscape by default)', () => {
      const state = new ParaState(globalState, { 'chart.isTactileEnabled': true });
      expect(state.pageSize).toBe('letter_landscape');
      const tractor = new ParaState(globalState, {
        'chart.isTactileEnabled': true,
        'chart.tactilePageSize': 'tractor_us_standard',
        'chart.pageSize': 'a4_portrait',
      });
      expect(tractor.pageSize).toBe('tractor_us_standard');
    });

    it('follows tactile mode being switched on and off', () => {
      const state = new ParaState(globalState, { 'chart.pageSize': 'a4_landscape' });
      state.updateConfig(draft => { draft.chart.isTactileEnabled = true; });
      expect(state.pageSize).toBe('letter_landscape');
      state.updateConfig(draft => { draft.chart.isTactileEnabled = false; });
      expect(state.pageSize).toBe('a4_landscape');
    });
  });

});
