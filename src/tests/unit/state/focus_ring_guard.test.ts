// FOCUS RING GUARD (lib/state/focus_ring_guard.ts): the reader may always
// hide the chart's focus ring; otherwise only Minimal may, while the other
// series are dimmed and the visited highlight stands out at 3:1; the page,
// CSS, and an author's style can't. Decided by Doug, 2026-12-12 and
// 2026-12-17 (_ignore/ai/claude/focus-ring-decisions.md).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { isFocusRingHidden, type FocusRingGuardInput } from '../../../../lib/state/focus_ring_guard';
import { ParaState } from '../../../../lib/state/parastate';
import { GlobalState } from '../../../../lib/state';
import { UserPreferenceManager } from '../../../../lib/state/preference_manager';

// Minimal's own case: hidden by its default, dimming on, a strong halo
const minimal: FocusRingGuardInput = {
  hide: true, isReadersHide: false, isMinimal: true,
  dimsOtherSeries: true, isReadersDimming: false,
  highlightContrast: () => 4.5, isReadersHighlight: false,
};

describe('isFocusRingHidden', () => {
  it('shows the ring when nothing hides it', () => {
    expect(isFocusRingHidden({ ...minimal, hide: false })).toBe(false);
  });

  it('hides it under Minimal while its conditions hold', () => {
    expect(isFocusRingHidden(minimal)).toBe(true);
  });

  it('always keeps the reader\'s own choice, whatever else is set', () => {
    expect(isFocusRingHidden({
      ...minimal, isReadersHide: true, isMinimal: false,
      dimsOtherSeries: false, highlightContrast: () => 1.2,
    })).toBe(true);
  });

  it('shows it when something other than the reader hides it outside Minimal', () => {
    expect(isFocusRingHidden({ ...minimal, isMinimal: false })).toBe(false);
  });

  it('shows it under Minimal when the other series aren\'t dimmed, unless the reader turned dimming off', () => {
    expect(isFocusRingHidden({ ...minimal, dimsOtherSeries: false })).toBe(false);
    expect(isFocusRingHidden({ ...minimal, dimsOtherSeries: false, isReadersDimming: true })).toBe(true);
  });

  it('shows it under Minimal when the highlight is under 3:1, unless the reader chose it', () => {
    expect(isFocusRingHidden({ ...minimal, highlightContrast: () => 2.9 })).toBe(false);
    expect(isFocusRingHidden({ ...minimal, highlightContrast: () => 3 })).toBe(true);
    expect(isFocusRingHidden({ ...minimal, highlightContrast: () => 2.9, isReadersHighlight: true })).toBe(true);
  });

  // ChatGPT's review of #1521: worked out only when the rule needs it
  it('works out the highlight\'s contrast only when it decides', () => {
    const contrast = vi.fn(() => 4.5);
    isFocusRingHidden({ ...minimal, hide: false, highlightContrast: contrast });
    isFocusRingHidden({ ...minimal, isReadersHide: true, highlightContrast: contrast });
    isFocusRingHidden({ ...minimal, isReadersHighlight: true, highlightContrast: contrast });
    isFocusRingHidden({ ...minimal, dimsOtherSeries: false, highlightContrast: contrast });
    expect(contrast).not.toHaveBeenCalled();
    isFocusRingHidden({ ...minimal, highlightContrast: contrast });
    expect(contrast).toHaveBeenCalledTimes(1);
  });

  it('doesn\'t take colors it can\'t read as weak', () => {
    expect(isFocusRingHidden({ ...minimal, highlightContrast: () => null })).toBe(true);
  });
});

// The guard on a chart: who set what
class GuardedState extends ParaState {
  load(input: Record<string, unknown> = {}, extension?: Record<string, unknown>) {
    (this as unknown as { _type: string })._type = 'line';
    this._createSettings(input as never, extension as never);
    (this as unknown as { _manifest: object })._manifest = {};
  }
}

describe('ParaState.isFocusRingHidden', () => {
  it('shows the ring by default', () => {
    const state = new GuardedState(new GlobalState({}), {});
    state.load();
    expect(state.isFocusRingHidden).toBe(false);
  });

  it('doesn\'t let the page\'s config hide it', () => {
    const state = new GuardedState(new GlobalState({}), {});
    state.load({ 'ui.isHideSystemFocusRing': true });
    expect(state.config.ui.isHideSystemFocusRing).toBe(false);
    expect(state.isFocusRingHidden).toBe(false);
  });

  it('hides it under an author\'s Minimal-based style that keeps Minimal\'s conditions', () => {
    const state = new GuardedState(new GlobalState({}), {});
    state.load({}, { style: { name: 'Calm', basedOn: 'minimal' } });
    expect(state.styleInEffect).toBe('minimal');
    expect(state.isFocusRingHidden).toBe(true);
  });

  it('shows it under an author\'s Minimal-based style that turns dimming off', () => {
    for (const settings of [
      { 'chart.isDimOtherSeriesOnVisit': false },
      { 'ui.minimal.isDimOtherSeries': false },
    ]) {
      const state = new GuardedState(new GlobalState({}), {});
      state.load({}, { style: { name: 'Busy', basedOn: 'minimal' }, settings });
      expect(state.config.chart.isDimOtherSeriesOnVisit, JSON.stringify(settings)).toBe(false);
      expect(state.config.ui.isHideSystemFocusRing).toBe(true);
      expect(state.isFocusRingHidden, JSON.stringify(settings)).toBe(false);
    }
  });

  // The background is '' until the preference manager works it out, and
  // colors that can't be read aren't measured, so these give it one
  it('shows it under an author\'s Minimal-based style whose halo is too faint', () => {
    const faint = new GuardedState(new GlobalState({}), {});
    faint.load({ 'color.backgroundColor': '#ffffff' },
      { style: { name: 'Faint', basedOn: 'minimal' }, settings: { 'ui.minimal.haloOpacity': 0.1 } });
    expect(faint.config.highlight.haloOpacity).toBe(0.1);
    expect(faint.isFocusRingHidden).toBe(false);
    // Minimal's own opacity is enough (halo_contrast.test.ts)
    const calm = new GuardedState(new GlobalState({}), {});
    calm.load({ 'color.backgroundColor': '#ffffff' }, { style: { name: 'Calm', basedOn: 'minimal' } });
    expect(calm.isFocusRingHidden).toBe(true);
  });
});

// With saved preferences: the reader's own choices stand
describe('ParaState.isFocusRingHidden, with the reader\'s preferences', () => {
  let state: GuardedState;
  let manager: UserPreferenceManager;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({
      matches: false, addEventListener: () => {}, removeEventListener: () => {},
    }));
    state = new GuardedState(new GlobalState({}), {});
    manager = new UserPreferenceManager(state);
    manager.init();
    state.load();
  });

  afterEach(() => {
    manager.destroy();
    vi.unstubAllGlobals();
  });

  // ChatGPT's review of #1521: ParaView reads this on every render
  it('reads the saved preferences not at all when nothing hides the ring, and once when it checks', () => {
    // Each load() reads and parses the saved preferences from storage
    const reads = vi.spyOn(manager, 'load');
    expect(state.isFocusRingHidden).toBe(false);
    expect(reads).not.toHaveBeenCalled();
    state.updateConfig(draft => { draft.chart.style = 'minimal'; });
    reads.mockClear();
    expect(state.isFocusRingHidden).toBe(true);
    expect(reads).toHaveBeenCalledTimes(1);
    reads.mockRestore();
  });

  it('keeps the reader\'s choice to hide it, outside Minimal and with no dimming', () => {
    state.updateConfig(draft => { draft.ui.isHideSystemFocusRing = true; });
    expect(manager.savedSettings()['ui.isHideSystemFocusRing']).toBe(true);
    expect(state.config.chart.isDimOtherSeriesOnVisit).toBe(false);
    expect(state.isFocusRingHidden).toBe(true);
  });

  it('keeps it hidden in Minimal when the reader turns dimming off themselves', () => {
    state.updateConfig(draft => { draft.chart.style = 'minimal'; });
    expect(state.isFocusRingHidden).toBe(true);
    state.updateConfig(draft => { draft.chart.isDimOtherSeriesOnVisit = false; });
    expect(state.config.chart.isDimOtherSeriesOnVisit).toBe(false);
    expect(state.isFocusRingHidden).toBe(true);
  });
});
