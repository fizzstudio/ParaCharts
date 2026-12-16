import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ParaState, datapointIdToCursor, makeDatapointId, makeSequenceId } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';
import { defaultConfig } from '../../../../lib/config/config_defaults';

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

    it('should remove popup by id', () => {
      state.popups = [
        { id: 'popup1', text: 'Test 1' } as any,
        { id: 'popup2', text: 'Test 2' } as any
      ];

      state.removePopup('popup1');
      expect(state.popups).toHaveLength(1);
      expect(state.popups[0].id).toBe('popup2');
    });

    it('should clear all popups', () => {
      state.popups = [
        { id: 'popup1', text: 'Test 1' } as any,
        { id: 'popup2', text: 'Test 2' } as any
      ];

      state.clearPopups();
      expect(state.popups).toHaveLength(0);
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

// LOAD ORDER: a chart type's own defaults are in the config before the
// config-reset callbacks run, which is where UserPreferenceManager applies
// saved preferences and turns saved modes on. Before, they came after: a
// mode turned on at load recorded the general default (vertical gridlines
// on) and put it back on a line chart when turned off.
describe('chart-type defaults and saved preferences', () => {
  // Sets the chart type and recreates the config, as setManifest() does
  class TypedState extends ParaState {
    load(type: string, input: Record<string, unknown> = {}, extension?: Record<string, unknown>) {
      (this as unknown as { _type: string })._type = type;
      this._createSettings(input as never, extension as never);
    }
  }

  it('has the chart type\'s defaults when the saved preferences are applied', () => {
    const state = new TypedState(new GlobalState({}), {});
    let seen: string | undefined;
    state.onConfigReset(() => { seen = state.config.grid.vertStrokeWidth; });
    state.load('line');
    expect(seen).toBe('0');
    expect(state.config.grid.vertStrokeWidth).toBe('0');
  });

  it('lets the page\'s own settings win over the chart type\'s defaults', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line', { 'grid.vertStrokeWidth': '1' });
    expect(state.config.grid.vertStrokeWidth).toBe('1');
  });

  it('keeps the general default for a chart type without its own', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('scatter');
    expect(state.config.grid.vertStrokeWidth).toBe('1');
  });
});

// THE CASCADE AT LOAD: _createSettings() builds the config with
// buildConfig() (config_cascade.ts): chart-type defaults, then the
// manifest's settings, then the page's; the config-reset callbacks (where
// the reader's saved preferences are applied) run after, so the reader's
// preferences beat the author's.
describe('building the config at load', () => {
  class TypedState extends ParaState {
    load(type: string, input: Record<string, unknown> = {}, extension?: Record<string, unknown>) {
      (this as unknown as { _type: string })._type = type;
      this._createSettings(input as never, extension as never);
    }
  }

  it('has the author\'s settings in place when the reader\'s preferences are applied, so the reader\'s win', () => {
    const state = new TypedState(new GlobalState({}), {});
    let seen: string | undefined;
    // Stands in for UserPreferenceManager applying a saved palette
    state.onConfigReset(() => {
      seen = state.config.color.colorPalette;
      state.updateConfig(draft => { draft.color.colorPalette = 'diva'; }, true);
    });
    state.load('line', {}, { settings: { 'color.colorPalette': 'acme' } });
    expect(seen).toBe('acme');
    expect(state.config.color.colorPalette).toBe('diva');
  });

  it('puts the page\'s settings over the manifest\'s, and the manifest\'s over the chart type\'s defaults', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line', { 'chart.fontFamily': 'Georgia' }, {
      settings: { 'chart.fontFamily': 'Inter', 'grid.vertStrokeWidth': '2', 'chart.width': 800 },
    });
    expect(state.config.chart.fontFamily).toBe('Georgia');
    expect(state.config.grid.vertStrokeWidth).toBe('2');
    expect(state.config.chart.width).toBe(800);
  });

  it('drops settings the config doesn\'t have, from the manifest and the page', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line', { 'chart.notASetting': 1 }, { settings: { 'color.colourPalette': 'acme' } });
    const chart = state.config.chart as unknown as Record<string, unknown>;
    const color = state.config.color as unknown as Record<string, unknown>;
    expect(chart.notASetting).toBeUndefined();
    expect(color.colourPalette).toBeUndefined();
  });

  it('keeps a manifest from hiding the focus ring, but not the page', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line', {}, { settings: { 'ui.isHideSystemFocusRing': true } });
    expect(state.config.ui.isHideSystemFocusRing).toBe(false);
    state.load('line', { 'ui.isHideSystemFocusRing': true });
    expect(state.config.ui.isHideSystemFocusRing).toBe(true);
  });

  it('keeps the config as the author made it, before the reader\'s preferences and later changes', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.onConfigReset(() => {
      state.updateConfig(draft => { draft.color.colorPalette = 'cold'; }, true);
    });
    state.load('line', {}, { settings: { 'color.colorPalette': 'warm' } });
    state.updateConfig(draft => { draft.chart.fontFamily = 'Verdana'; }, true);
    expect(state.config.color.colorPalette).toBe('cold');
    expect(state.authoredValue('color.colorPalette')).toBe('warm');
    expect(state.authoredValue('chart.fontFamily')).toBe(state.authoredConfig.chart.fontFamily);
    expect(state.authoredValue('chart.fontFamily')).not.toBe('Verdana');
    // The chart type's default (a line chart has no vertical gridlines)
    expect(state.authoredValue('grid.vertStrokeWidth')).toBe('0');
    expect(state.authoredValue('chart.notASetting')).toBeUndefined();
  });

  it('starts from the defaults on every load, not from the last config', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line', {}, { settings: { 'color.colorPalette': 'acme' } });
    state.load('line');
    expect(state.config.color.colorPalette).toBe('diva');
  });
});

// RELOADING WITH SETTINGS KEPT (setManifest() with resetSettings false: a
// change of data columns or bins, the API's addRecord(), the explainer)
describe('rebuilding the config with changes kept', () => {
  class TypedState extends ParaState {
    load(type: string, input: Record<string, unknown> = {}, extension?: Record<string, unknown>) {
      (this as unknown as { _type: string })._type = type;
      this._createSettings(input as never, extension as never);
    }
    reload(type: string, input: Record<string, unknown> = {}, extension?: Record<string, unknown>) {
      (this as unknown as { _type: string })._type = type;
      this._rebuildKeepingChanges(input as never, extension as never);
    }
  }

  it('keeps the reader\'s changes over the author\'s settings', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line', {}, { settings: { 'color.colorPalette': 'warm' } });
    // The reader chooses Diva (a saved preference, or a change this page view)
    state.updateConfig(draft => { draft.color.colorPalette = 'diva'; }, true);
    state.reload('line', {}, { settings: { 'color.colorPalette': 'warm' } });
    expect(state.config.color.colorPalette).toBe('diva');
  });

  it('keeps the change that caused the reload, even where the manifest sets it', () => {
    const state = new TypedState(new GlobalState({}), {});
    const extension = { settings: { 'type.histogram.bins': 10 } };
    state.load('histogram', {}, extension);
    state.updateConfig(draft => { draft.type.histogram.bins = 25; }, true);
    state.reload('histogram', {}, extension);
    expect(state.config.type.histogram.bins).toBe(25);
  });

  it('applies a new manifest\'s settings where the reader hasn\'t changed them', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line', {}, { settings: { 'color.colorPalette': 'warm' } });
    state.updateConfig(draft => { draft.chart.fontFamily = 'Verdana'; }, true);
    state.reload('line', {}, { settings: { 'color.colorPalette': 'cold', 'chart.width': 640 } });
    expect(state.config.color.colorPalette).toBe('cold');
    expect(state.config.chart.width).toBe(640);
    expect(state.config.chart.fontFamily).toBe('Verdana');
    // The new manifest's settings are now the author's, for Reset
    expect(state.authoredValue('color.colorPalette')).toBe('cold');
    expect(state.authoredValue('chart.fontFamily')).not.toBe('Verdana');
  });

  it('runs no config-reset callbacks and announces nothing', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line');
    state.updateConfig(draft => { draft.color.colorPalette = 'diva'; }, true);
    const reset = vi.fn();
    const changed = vi.spyOn(state, 'settingDidChange');
    state.onConfigReset(reset);
    state.reload('line', {}, { settings: { 'chart.width': 640 } });
    expect(reset).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });
});

describe('low vision mode across a rebuild', () => {
  class TypedState extends ParaState {
    load(type: string) {
      (this as unknown as { _type: string })._type = type;
      this._createSettings({} as never);
    }
  }

  it('stays on, with its values, without being turned off and on again', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line');
    state.updateConfig(draft => { draft.ui.isLowVisionModeEnabled = true; });
    state.onConfigReset(() => {
      // The reader's preferences are applied with the mode still on
      expect(state.config.ui.isLowVisionModeEnabled).toBe(true);
    });
    const seen: unknown[] = [];
    const original = state.settingDidChange.bind(state);
    state.settingDidChange = (path, oldValue, newValue) => {
      if (path === 'ui.isLowVisionModeEnabled') seen.push(newValue);
      original(path, oldValue, newValue);
    };
    state.load('line');
    expect(state.config.ui.isLowVisionModeEnabled).toBe(true);
    expect(state.config.color.colorPalette).toBe('low-vision');
    expect(seen).toEqual([]);
  });

  it('stays off when it was off', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line');
    state.load('line');
    expect(state.config.ui.isLowVisionModeEnabled).toBe(false);
  });
});

// CSS SETTINGS (css_settings.ts): the page's CSS as the lowest of the
// author's layers
describe('the CSS settings layer', () => {
  class TypedState extends ParaState {
    load(type: string, input: Record<string, unknown> = {}, extension?: Record<string, unknown>) {
      (this as unknown as { _type: string })._type = type;
      this._createSettings(input as never, extension as never);
    }
    loaded() {
      (this as unknown as { _manifest: object })._manifest = {};
    }
  }

  it('puts the manifest\'s settings over the CSS, and the page\'s config over both', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.setCssSettings({ 'chart.fontFamily': 'Georgia', 'color.colorPalette': 'cold', 'chart.fontSize': 15 });
    state.load('line', { 'chart.fontSize': 17 }, { settings: { 'color.colorPalette': 'warm', 'chart.fontSize': 16 } });
    expect(state.config.chart.fontFamily).toBe('Georgia');
    expect(state.config.color.colorPalette).toBe('warm');
    expect(state.config.chart.fontSize).toBe(17);
    expect(state.authoredValue('chart.fontFamily')).toBe('Georgia');
  });

  it('applies CSS read before the first load at once, silently', () => {
    const state = new TypedState(new GlobalState({}), {});
    const changed = vi.spyOn(state, 'settingDidChange');
    state.setCssSettings({ 'controlPanel.isControlPanelDefaultOpen': true });
    expect(state.config.controlPanel.isControlPanelDefaultOpen).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it('after a load, applies changed CSS and announces only what changed, keeping the reader\'s changes', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.load('line');
    state.loaded();
    // The reader's saved palette is the default (Diva), the same as the
    // author's here, so only the saved preferences can say it's the reader's
    state.preferences = {
      savedSettings: () => ({ 'color.colorPalette': 'diva' }),
      styleEdits: () => ({}),
      withoutSaving: (change: () => void) => change(),
    } as never;
    const changed: string[] = [];
    const original = state.settingDidChange.bind(state);
    state.settingDidChange = (path, oldValue, newValue) => {
      changed.push(path);
      original(path, oldValue, newValue);
    };
    expect(state.setCssSettings({ 'chart.fontFamily': 'Georgia', 'color.colorPalette': 'cold' })).toBe(true);
    expect(state.config.chart.fontFamily).toBe('Georgia');
    expect(state.config.color.colorPalette).toBe('diva');
    expect(changed).toEqual(['chart.fontFamily']);
  });

  // Every announced change is written into the manifest's own settings
  // (_syncPatchesToManifest()); a rebuild for new CSS must still use the
  // author's settings as the manifest had them at load
  describe('with author settings in the manifest', () => {
    class ManifestState extends ParaState {
      loadFrom(manifest: { extensions: { paracharts: object } }) {
        (this as unknown as { _type: string })._type = 'line';
        (this as unknown as { _manifest: object })._manifest = manifest;
        this._createSettings({} as never, manifest.extensions.paracharts as never);
      }
    }
    const warmManifest = () => ({ extensions: { paracharts: { settings: { 'color.colorPalette': 'warm' } } } });

    it('doesn\'t take the reader\'s choice as the author\'s, so Reset still goes back to the author\'s', () => {
      const state = new ManifestState(new GlobalState({}), {});
      state.loadFrom(warmManifest());
      state.updateConfig(draft => { draft.color.colorPalette = 'diva'; });
      state.setCssSettings({ 'chart.fontFamily': 'Georgia' });
      expect(state.authoredValue('color.colorPalette')).toBe('warm');
      expect(state.config.color.colorPalette).toBe('diva');
    });

    it('lets a later CSS change replace an earlier one', () => {
      const state = new ManifestState(new GlobalState({}), {});
      state.loadFrom(warmManifest());
      state.setCssSettings({ 'chart.fontFamily': 'Georgia' });
      state.setCssSettings({ 'chart.fontFamily': 'Verdana' });
      expect(state.config.chart.fontFamily).toBe('Verdana');
      expect(state.authoredValue('chart.fontFamily')).toBe('Verdana');
    });
  });

  it('keeps the settings CSS ignored, for the Preferences dialog, even when the settings are the same', () => {
    const state = new TypedState(new GlobalState({}), {});
    const problem = { property: '--para-chart-font-size', value: '2em', reason: 'unit' as const };
    state.setCssSettings({ 'chart.fontFamily': 'Georgia' }, [problem]);
    expect(state.cssProblems).toEqual([problem]);
    // The same settings, now with nothing ignored (the author fixed the value)
    expect(state.setCssSettings({ 'chart.fontFamily': 'Georgia' }, [])).toBe(false);
    expect(state.cssProblems).toEqual([]);
  });

  it('does nothing when the CSS hasn\'t changed', () => {
    const state = new TypedState(new GlobalState({}), {});
    state.setCssSettings({ 'chart.fontFamily': 'Georgia' });
    state.load('line');
    state.loaded();
    const changed = vi.spyOn(state, 'settingDidChange');
    expect(state.setCssSettings({ 'chart.fontFamily': 'Georgia' })).toBe(false);
    expect(changed).not.toHaveBeenCalled();
  });
});

// THE CHART STYLE (chart.style): Minimal's values are the config's basis
// layer, under the author's settings and the reader's; choosing a style
// rebuilds the config, changing only what the style changes
// (_rebuildKeepingChanges()). Step 4 of the chart style plan.
describe('the chart style', () => {
  class StyledState extends ParaState {
    load(input: Record<string, unknown> = {}, extension?: Record<string, unknown>) {
      (this as unknown as { _type: string })._type = 'line';
      this._createSettings(input as never, extension as never);
      (this as unknown as { _manifest: object })._manifest = {};
    }
  }
  const choose = (state: ParaState, style: 'standard' | 'minimal') =>
    state.updateConfig(draft => { draft.chart.style = style; });
  const standardFont = defaultConfig.chart.fontFamily;

  it('sets Minimal\'s values when chosen, and Standard\'s again when it\'s chosen back', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load();
    choose(state, 'minimal');
    expect(state.config.chart.fontFamily).toBe('Inter');
    expect(state.config.type.line.lineWidth).toBe(2);
    expect(state.config.highlight.visitedStyle).toBe('halo');
    // Reset all goes back to the author's style; resetting one setting
    // goes back to the chosen style's value
    expect(state.authoredValue('chart.style')).toBe('author');
    expect(state.authoredValue('chart.fontFamily')).toBe('Inter');
    choose(state, 'standard');
    expect(state.config.chart.fontFamily).toBe(standardFont);
    expect(state.config.highlight.visitedStyle).toBe('color');
  });

  it('keeps the reader\'s Standard values for Standard: Minimal\'s show under Minimal', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load();
    state.preferences = {
      savedSettings: () => ({ 'chart.fontSize': 20 }),
      styleEdits: () => ({}),
      withoutSaving: (change: () => void) => change(),
    } as never;
    state.updateConfig(draft => { draft.chart.fontSize = 20; });
    choose(state, 'minimal');
    expect(state.config.chart.fontSize).toBe(defaultConfig.ui.minimal.fontSize);
    // Back to Standard: the reader's saved value again
    choose(state, 'standard');
    expect(state.config.chart.fontSize).toBe(20);
  });

  it('keeps the reader\'s other preferences, which Minimal doesn\'t set, over any style', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load();
    state.preferences = {
      savedSettings: () => ({ 'chart.isDrawSymbols': false }),
      styleEdits: () => ({}),
      withoutSaving: (change: () => void) => change(),
    } as never;
    state.updateConfig(draft => { draft.chart.isDrawSymbols = false; });
    choose(state, 'minimal');
    expect(state.config.chart.isDrawSymbols).toBe(false);
  });

  it('writes a change made under Minimal back to Minimal, so Standard keeps its own', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load();
    let saved: Record<string, unknown> = {};
    state.preferences = {
      savedSettings: () => saved,
      styleEdits: () => ({}),
      withoutSaving: (change: () => void) => change(),
    } as never;
    choose(state, 'minimal');
    // As the preference manager does when the reader changes the font
    state.updateConfig(draft => { draft.chart.fontFamily = 'Georgia'; });
    expect(state.writeBackToOverlay('chart.fontFamily', 'Georgia')).toBe(true);
    saved = { 'ui.minimal.fontFamily': 'Georgia' };
    expect(state.config.ui.minimal.fontFamily).toBe('Georgia');
    choose(state, 'standard');
    expect(state.config.chart.fontFamily).toBe(standardFont);
    choose(state, 'minimal');
    expect(state.config.chart.fontFamily).toBe('Georgia');
    // Not under Standard, and not for a setting Minimal doesn't set
    choose(state, 'standard');
    expect(state.writeBackToOverlay('chart.fontFamily', 'Verdana')).toBe(false);
    choose(state, 'minimal');
    expect(state.writeBackToOverlay('chart.isDrawSymbols', false)).toBe(false);
  });

  // DYSLEXIA MODE: its values go over the style's while it's on
  // (_overlays()); where it and Minimal both set a setting, the one turned
  // on last wins (ui.dyslexia.isOverMinimal). Step 5 of the chart style plan.
  const dyslexia = (state: ParaState, on: boolean) =>
    state.updateConfig(draft => { draft.ui.isDyslexiaModeEnabled = on; });
  const dyslexiaState = () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load();
    state.updateConfig(draft => { draft.ui.dyslexia.fontFamily = 'Verdana'; });
    return state;
  };
  const { fontSize: dyslexiaSize, letterSpacing: dyslexiaLetters } = defaultConfig.ui.dyslexia;

  it('sets Dyslexia mode\'s values while it\'s on, and puts back what\'s under them', () => {
    const state = dyslexiaState();
    dyslexia(state, true);
    expect(state.config.chart.fontFamily).toBe('Verdana');
    expect(state.config.controlPanel.caption.fontSize).toBe(dyslexiaSize);
    expect(state.config.crosshair.isShown).toBe(true);
    expect(state.config.crosshair.target).toBe('closestDatapoint');
    expect(state.modePaths).toContain('chart.fontFamily');
    expect(state.modePaths).toContain('crosshair.width');
    dyslexia(state, false);
    expect(state.config.chart.fontFamily).toBe(standardFont);
    expect(state.config.controlPanel.caption.fontSize).toBe(defaultConfig.controlPanel.caption.fontSize);
    expect(state.config.crosshair.isShown).toBe(defaultConfig.crosshair.isShown);
    expect(state.config.crosshair.target).toBe(defaultConfig.crosshair.target);
    expect(state.modePaths).toEqual([]);
  });

  it('follows a change to its own settings while it\'s on', () => {
    const state = dyslexiaState();
    dyslexia(state, true);
    state.updateConfig(draft => { draft.ui.dyslexia.applyTo = 'captions'; });
    expect(state.config.chart.fontFamily).toBe(standardFont);
    expect(state.config.controlPanel.caption.fontFamily).toBe('Verdana');
    state.updateConfig(draft => { draft.ui.dyslexia.isCrosshairShown = false; });
    expect(state.config.crosshair.isShown).toBe(defaultConfig.crosshair.isShown);
  });

  it('keeps the reader\'s own crosshair target and width over its starting ones', () => {
    const state = dyslexiaState();
    state.preferences = {
      savedSettings: () => ({ 'crosshair.width': 4 }),
      styleEdits: () => ({}),
      withoutSaving: (change: () => void) => change(),
    } as never;
    state.updateConfig(draft => { draft.crosshair.width = 4; });
    dyslexia(state, true);
    expect(state.config.crosshair.width).toBe(4);
    expect(state.config.crosshair.target).toBe('closestDatapoint');
  });

  it('gives Minimal the overlap when Minimal is chosen after Dyslexia mode', () => {
    const state = dyslexiaState();
    dyslexia(state, true);
    choose(state, 'minimal');
    expect(state.config.ui.dyslexia.isOverMinimal).toBe(false);
    // The overlap is Minimal's; the rest is still Dyslexia mode's
    expect(state.config.chart.fontFamily).toBe('Inter');
    expect(state.config.chart.letterSpacing).toBe(dyslexiaLetters);
    expect(state.config.ui.isDyslexiaModeEnabled).toBe(true);
    // Off: Minimal's values stay
    dyslexia(state, false);
    expect(state.config.chart.fontFamily).toBe('Inter');
    expect(state.config.chart.letterSpacing).toBe(defaultConfig.chart.letterSpacing);
    // On again: now Dyslexia mode is last
    dyslexia(state, true);
    expect(state.config.ui.dyslexia.isOverMinimal).toBe(true);
    expect(state.config.chart.fontFamily).toBe('Verdana');
  });

  it('gives Dyslexia mode the overlap when it\'s turned on after Minimal, and over Standard', () => {
    const state = dyslexiaState();
    choose(state, 'minimal');
    dyslexia(state, true);
    expect(state.config.chart.fontFamily).toBe('Verdana');
    // Minimal's own, which Dyslexia mode doesn't set, stay
    expect(state.config.type.line.lineWidth).toBe(2);
    choose(state, 'standard');
    expect(state.config.chart.fontFamily).toBe('Verdana');
    expect(state.config.type.line.lineWidth).toBe(defaultConfig.type.line.lineWidth);
    dyslexia(state, false);
    expect(state.config.chart.fontFamily).toBe(standardFont);
  });

  it('keeps the order when the change isn\'t the reader\'s', () => {
    const state = dyslexiaState();
    let programmatic = false;
    state.preferences = {
      savedSettings: () => ({}),
      styleEdits: () => ({}),
      withoutSaving: (change: () => void) => change(),
      get isProgrammaticUpdate() { return programmatic; },
    } as never;
    dyslexia(state, true);
    // A saved Minimal applied at load, say
    programmatic = true;
    choose(state, 'minimal');
    programmatic = false;
    expect(state.config.ui.dyslexia.isOverMinimal).toBe(true);
    expect(state.config.chart.fontFamily).toBe('Verdana');
  });

  it('writes a change made while Dyslexia mode is on back to it, so Standard keeps its own', () => {
    const state = dyslexiaState();
    dyslexia(state, true);
    // As the preference manager does when the reader changes the size
    state.updateConfig(draft => { draft.chart.fontSize = 24; });
    expect(state.writeBackToOverlay('chart.fontSize', 24)).toBe(true);
    expect(state.config.ui.dyslexia.fontSize).toBe(24);
    expect(state.config.controlPanel.caption.fontSize).toBe(24);
    dyslexia(state, false);
    expect(state.config.chart.fontSize).toBe(defaultConfig.chart.fontSize);
    // Hiding the crosshair turns off the mode's Show crosshair
    dyslexia(state, true);
    expect(state.writeBackToOverlay('crosshair.isShown', false)).toBe(true);
    expect(state.config.ui.dyslexia.isCrosshairShown).toBe(false);
    // The crosshair's width is the reader's own
    expect(state.writeBackToOverlay('crosshair.width', 4)).toBe(false);
  });

  it('starts in Dyslexia mode when the author does', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load({ 'ui.isDyslexiaModeEnabled': true });
    expect(state.config.controlPanel.caption.fontSize).toBe(dyslexiaSize);
    expect(state.config.crosshair.isShown).toBe(true);
  });

  it('announces what the style changes, without saving it as the reader\'s', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load();
    const withoutSaving = vi.fn((change: () => void) => change());
    state.preferences = { savedSettings: () => ({}), styleEdits: () => ({}), withoutSaving } as never;
    const changed: string[] = [];
    const original = state.settingDidChange.bind(state);
    state.settingDidChange = (path, oldValue, newValue) => {
      changed.push(path);
      original(path, oldValue, newValue);
    };
    choose(state, 'minimal');
    expect(changed).toContain('chart.style');
    expect(changed).toContain('chart.fontFamily');
    expect(withoutSaving).toHaveBeenCalledTimes(1);
  });

  it('starts on a Minimal basis from a manifest\'s style.basedOn, never from chart.style', () => {
    const based = new StyledState(new GlobalState({}), {});
    based.load({}, { style: { name: 'Calm', basedOn: 'minimal' } });
    expect(based.config.chart.style).toBe('author');
    expect(based.styleInEffect).toBe('minimal');
    expect(based.config.chart.fontFamily).toBe('Inter');
    const written = new StyledState(new GlobalState({}), {});
    written.load({}, { settings: { 'chart.style': 'minimal', 'chart.styleBasis': 'minimal' } });
    expect(written.config.chart.style).toBe('author');
    expect(written.styleInEffect).toBe('standard');
    expect(written.config.chart.fontFamily).toBe(standardFont);
  });

  it('takes the basis from CSS or the page\'s config, for a chart with no manifest', () => {
    const css = new StyledState(new GlobalState({}), {});
    css.setCssSettings({ 'chart.styleBasis': 'minimal' });
    css.load();
    expect(css.config.chart.fontFamily).toBe('Inter');
    const page = new StyledState(new GlobalState({}), {});
    page.load({ 'chart.styleBasis': 'minimal' });
    expect(page.config.chart.fontFamily).toBe('Inter');
    // But not the reader's choice
    const chosen = new StyledState(new GlobalState({}), {});
    chosen.load({ 'chart.style': 'minimal' });
    expect(chosen.config.chart.style).toBe('author');
    expect(chosen.config.chart.fontFamily).toBe(standardFont);
  });

  it('puts the author\'s values over Minimal\'s', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load({}, { style: { basedOn: 'minimal' }, settings: { 'chart.fontFamily': 'Verdana' } });
    expect(state.config.chart.fontFamily).toBe('Verdana');
    expect(state.config.type.line.lineWidth).toBe(2);
  });

  // STEP 6, PART 1: the author's style is its own choice ('author', the
  // default); Standard and Minimal drop the author's whole look, keeping
  // only per-chart settings; As authored ignores everything of the reader's
  const calm = {
    style: { name: 'Calm', basedOn: 'minimal' },
    settings: { 'color.colorPalette': 'warm', 'chart.fontFamily': 'Georgia', 'chart.width': 800 },
  };

  it('drops the author\'s whole look for Standard or Minimal, keeping per-chart settings', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.setCssSettings({ 'chart.fontSize': 20 });
    state.load({ 'chart.letterSpacing': 0.05 }, calm);
    expect(state.config.chart.fontFamily).toBe('Georgia');
    expect(state.config.chart.fontSize).toBe(20);
    choose(state, 'standard');
    expect(state.config.chart.fontFamily).toBe(standardFont);
    expect(state.config.color.colorPalette).toBe(defaultConfig.color.colorPalette);
    // The page's CSS and config are the author's look too
    expect(state.config.chart.fontSize).toBe(defaultConfig.chart.fontSize);
    expect(state.config.chart.letterSpacing).toBe(defaultConfig.chart.letterSpacing);
    expect(state.config.highlight.visitedStyle).toBe('color');
    expect(state.config.chart.width).toBe(800);
    choose(state, 'minimal');
    // Minimal itself, not the author's style based on it
    expect(state.config.chart.fontFamily).toBe('Inter');
    expect(state.config.color.colorPalette).toBe('om');
    expect(state.config.chart.width).toBe(800);
    choose(state, 'author');
    expect(state.config.chart.fontFamily).toBe('Georgia');
    expect(state.config.color.colorPalette).toBe('warm');
    expect(state.config.highlight.visitedStyle).toBe('halo');
  });

  it('lists the author\'s style by name and basis, and As authored, only when there is one', () => {
    const strings: Record<string, string> = {
      'cpanel.tabs.chart.style_author': 'author',
      'cpanel.tabs.chart.style_as_authored': 'as authored',
    };
    const localize = (key: string) => strings[key] ?? key;
    const named = new StyledState(new GlobalState({}), {});
    named.load({}, calm);
    expect(named.styleChoices(localize)).toEqual({
      options: ['Calm (Minimal)', 'Standard', 'Minimal', 'As authored'],
      values: ['author', 'standard', 'minimal', 'asAuthored'],
    });
    // No name: "Author", capitalized like Standard and Minimal; on
    // Standard, so no basis shown
    const unnamed = new StyledState(new GlobalState({}), {});
    unnamed.load({}, { settings: { 'chart.fontFamily': 'Georgia' } });
    expect(unnamed.styleChoices(localize).options[0]).toBe('Author');
    // A built-in style's name is shown as no name
    const copy = new StyledState(new GlobalState({}), {});
    copy.load({}, { style: { name: 'Minimal', basedOn: 'minimal' } });
    expect(copy.styleChoices(localize).options[0]).toBe('Author (Minimal)');
    // Without one, Standard is the default, unless Standard was saved
    const plain = new StyledState(new GlobalState({}), {});
    plain.load();
    expect(plain.hasAuthorStyle).toBe(false);
    expect(plain.styleChoices(localize)).toEqual({ options: ['Standard', 'Minimal'], values: ['author', 'minimal'] });
    choose(plain, 'standard');
    expect(plain.styleChoices(localize).values).toEqual(['standard', 'minimal']);
  });

  it('lists the reader\'s own styles after Minimal, marking one named like the author\'s', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load({}, calm);
    state.preferences = {
      savedSettings: () => ({}),
      styleEdits: () => ({}),
      customStyles: {
        'user-style-1': { name: 'calm', basis: 'standard', settings: {} },
        'user-style-2': { name: 'Bright', basis: 'standard', settings: {} },
      },
    } as never;
    const localize = (key: string) => key === 'cpanel.tabs.chart.style_mine' ? 'mine' : key;
    // The basis shown where it's Minimal, for the reader's styles too
    state.preferences!.customStyles['user-style-2'].basis = 'minimal';
    expect(state.styleChoices(localize)).toEqual({
      options: ['Calm (Minimal)', 'Standard', 'Minimal', 'calm (mine)', 'Bright (Minimal)', 'Cpanel.tabs.chart.style_as_authored'],
      values: ['author', 'standard', 'minimal', 'user-style-1', 'user-style-2', 'asAuthored'],
    });
  });

  it('shows the chart as authored, then puts back the reader\'s preferences and this page view\'s changes', () => {
    const state = new StyledState(new GlobalState({}), {});
    state.load({}, calm);
    // The palette: Minimal doesn't set it, so the reader's saved one shows
    // under the author's Minimal-based style
    const saved = { 'color.colorPalette': 'cold' };
    const reapply = vi.fn(() => state.updateConfig(draft => { draft.color.colorPalette = 'cold'; }));
    state.preferences = {
      savedSettings: () => saved,
      styleEdits: () => ({}),
      withoutSaving: (change: () => void) => change(),
      reapplySavedPreferences: reapply,
    } as never;
    state.updateConfig(draft => {
      draft.color.colorPalette = 'cold';
      // Not saved: this page view's
      draft.chart.isDrawSymbols = false;
      draft.ui.dyslexia.fontFamily = 'Verdana';
      draft.ui.isDyslexiaModeEnabled = true;
    });
    expect(state.config.chart.fontFamily).toBe('Verdana');
    choose(state, 'asAuthored' as never);
    expect(state.config.ui.isDyslexiaModeEnabled).toBe(false);
    expect(state.config.chart.fontFamily).toBe('Georgia');
    expect(state.config.color.colorPalette).toBe('warm');
    expect(state.config.chart.isDrawSymbols).toBe(defaultConfig.chart.isDrawSymbols);
    expect(state.config.chart.style).toBe('asAuthored');
    choose(state, 'author');
    expect(reapply).toHaveBeenCalledTimes(1);
    expect(state.config.color.colorPalette).toBe('cold');
    expect(state.config.chart.isDrawSymbols).toBe(false);
  });
});

// The Chart Style dialog's highlights: a control's aria-description, which
// also draws its highlight (dialogLayoutStyles)
describe('the description of a control the chart style sets', () => {
  it('is "set by the chart style" while the setting is highlighted, and nothing otherwise', () => {
    const globalState = new GlobalState({});
    // Its localization is made by init(), as the chart does
    globalState.init();
    const state = new ParaState(globalState, {});
    expect(state.styleSetDescription('chart.fontFamily')).toBeUndefined();
    state.highlightedSettings = new Set(['chart.fontFamily']);
    expect(state.styleSetDescription('chart.fontFamily')).toBe('set by the chart style');
    expect(state.styleSetDescription('chart.fontSize')).toBeUndefined();
  });
});
