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
