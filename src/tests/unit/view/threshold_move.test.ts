// MOVING A THRESHOLD: by dragging its handle, or by typing its value in
// Marker Options (threshold.ts, marker_dialog.ts).
//
// Why: the reader kept dropping it. The chart released the handle's pointer
// capture on the first move, the handle was removed when the pointer got more
// than 10 pixels away, and a redraw could replace its element. A vertical one
// also went back to where it was when the chart was rebuilt.
//
// How: real thresholds, handles, and pointer handling, on a stand-in for the
// chart: a plot 600 by 300, with both axes from 0 to 100 unless it has
// categories. What a browser does with a captured pointer is checked only by
// which calls it gets.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modelFromInlineManifest } from '@fizz/chartsignal-internal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../lib/control_panel/dialogs/marker_dialog';
import { MarkerSettingsDialog } from '../../../../lib/control_panel/dialogs/marker_dialog';
import { PointerEventManager } from '../../../../lib/paraview/pointermanager';
import { summarizerFor } from '../../../../lib/chart_types/status_sentences';
import { Localization } from '../../../../lib/l10n/l10n';
import { GlobalState, ParaState } from '../../../../lib/state';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { Label } from '../../../../lib/view/label';
import { Threshold } from '../../../../lib/view/layers/annotation/threshold';
import { CandlestickPlotView } from '../../../../lib/view/layers/data/chart_type/candlestick_plot_view';
import { LinePlotView } from '../../../../lib/view/layers/data/chart_type/line_plot_view';
import { PlanePlotView } from '../../../../lib/view/layers/data/chart_type/plane_plot_view';

// happy-dom doesn't lay text out, so every label is the same size
beforeEach(() => { (SVGElement.prototype as any).getBBox = () => new DOMRect(0, -12, 70, 16); });
afterEach(() => {
  delete (SVGElement.prototype as any).getBBox;
  document.body.replaceChildren();
});

function chartWith(orientation: 'horiz' | 'vert', categories?: string[]) {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  const { paraState } = globalState;
  const editAnnotationValue = vi.fn();
  Object.defineProperty(paraState, 'model', { value: {
    editAnnotationValue, independentFacetKeys: ['x'], allFacetValues: () => (categories ?? []).map(raw => ({ raw })),
  } });
  const refreshDescriptions = vi.fn();
  Object.defineProperty(paraState, 'chartInfo', { value: { refreshDescriptions }, configurable: true });
  const interval = { start: 0, end: 100 };
  const nothing = () => {};
  const createDialogContent = vi.fn();
  const paraview = {
    paraState, root: document.createElementNS('http://www.w3.org/2000/svg', 'svg'), requestUpdate: nothing, registerView: nothing, unregisterView: nothing, updatePlotGridlineHover: nothing,
    paraChart: { controlPanel: { annotationPanel: { markerDialogRef: { value: { createDialogContent } } } } },
    documentView: {
      padding: { left: 0, top: 0 },
      pointerMove: () => threshold.pointerMove(),
      // Ticks 100 pixels apart
      xAxis: {
        tickStrip: { ruleXs: categories?.map((_, i) => i * 100) },
        tickLabelTiers: [{ options: { content: { labels: categories ?? [] } }, children: categories ?? [], _tickLabelX: (i: number) => i * 100 }],
      },
      chartLayers: {
        x: 0, y: 0,
        dataLayer: { width: 600, height: 300, datapointViews: [], chartInfo: { yRangeInfo: { interval }, xRangeInfo: categories ? undefined : { interval } } },
      },
    },
  } as any;
  const threshold = new Threshold(paraview, orientation, categories ? Number(categories[0]) : 50, 'one', 'Target');
  const manager = new PointerEventManager(paraview);
  // Where the pointer is, in the plot
  (manager as any)._localCoords = ({ x, y }: { x: number, y: number }) => ({ x, y });
  const element = { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() };
  const event = (x: number, y: number) => ({ x, y, pointerId: 1, target: element, currentTarget: element }) as any;
  const handle = () => (threshold as any).slider;
  return {
    globalState, paraState, threshold, element, handle, editAnnotationValue, createDialogContent, refreshDescriptions, manager,
    // As in the page: the handle gets each event first, and then the chart
    press: (x: number, y: number) => { handle()._startDrag(event(x, y)); manager.handleStart(event(x, y)); },
    move: (x: number, y: number) => { handle()?._drag(event(x, y)); manager.handleMove(event(x, y)); },
    release: (x: number, y: number) => { handle()._endDrag(event(x, y)); manager.handleEnd(event(x, y)); },
  };
}

describe('dragging a threshold', () => {
  it('follows the pointer however fast it goes, and stops at the edges of the plot', () => {
    const { threshold, press, move, handle, release } = chartWith('horiz');
    move(300, 152);
    const held = handle();
    press(300, 152);
    // 90 pixels in one move
    move(300, 60);
    expect(threshold.align).toBe(80);
    expect(held.centerY).toBe(60);
    move(900, -500);
    expect(threshold.align).toBe(100);
    move(300, 1000);
    expect(threshold.align).toBe(0);
    expect(handle()).toBe(held);
    release(300, 1000);
    move(300, 60);
    expect(threshold.align).toBe(0);
    expect(handle()).toBeUndefined();
  });

  it('keeps the pointer captured until it lets go, and the chart releases it otherwise', () => {
    const { element, press, move, release, paraState, createDialogContent } = chartWith('horiz');
    move(300, 152);
    expect(element.releasePointerCapture).toHaveBeenCalledTimes(1);
    press(300, 152);
    expect(element.setPointerCapture).toHaveBeenCalledExactlyOnceWith(1);
    move(300, 60);
    move(300, 20);
    expect(element.releasePointerCapture).toHaveBeenCalledTimes(1);
    release(300, 20);
    expect(paraState.dragPointerId).toBeNull();
    expect(createDialogContent).toHaveBeenCalledOnce();
    element.releasePointerCapture.mockClear();
    move(300, 200);
    expect(element.releasePointerCapture).toHaveBeenCalledOnce();
  });

  it('forgets the drag if the view it was in is gone when the pointer lets go', () => {
    const { manager, press, move, paraState } = chartWith('horiz');
    move(300, 152);
    press(300, 152);
    manager.handleEnd({ pointerId: 1 } as any);
    expect(paraState.dragPointerId).toBeNull();
  });

  it.each(['horiz', 'vert'] as const)('keeps the handle last, so that its element stays the same (%s)', orientation => {
    const { threshold, press, move, handle } = chartWith(orientation);
    move(300, 150);
    press(300, 150);
    const places = () => threshold.children.map(child => child === handle() ? 'handle' : child instanceof Label ? 'label' : 'line');
    expect(places()).toEqual(['line', 'line', 'label', 'handle']);
    move(120, 60);
    expect(places()).toEqual(['line', 'line', 'label', 'handle']);
  });

  it.each([['horiz', 80], ['vert', 20]] as const)('saves the new value (%s)', (orientation, value) => {
    const { press, move, editAnnotationValue } = chartWith(orientation);
    move(300, 150);
    press(300, 150);
    move(120, 60);
    expect(editAnnotationValue).toHaveBeenLastCalledWith('one', value);
  });

  it('goes to the nearest category', () => {
    const { threshold, press, move, editAnnotationValue } = chartWith('vert', ['2000', '2005', '2010']);
    move(0, 10);
    press(0, 10);
    move(120, 10);
    expect(threshold.align).toBe(2005);
    expect(editAnnotationValue).toHaveBeenLastCalledWith('one', 2005);
  });
});

describe('dragging on an axis with a small, large, or odd range', () => {
  it.each([
    [0, 0.005, [0, 0.00125, 0.0025, 0.005]],
    [0, 1, [0, 0.25, 0.5, 1]],
    [-0.3, 0.3, [-0.3, -0.15, 0, 0.3]],
    [0, 4e9, [0, 1e9, 2e9, 4e9]],
  ])('from %d to %d goes to the ends, a quarter, and the middle', (start, end, values) => {
    const { threshold, press, move } = chartWith('horiz');
    Object.assign(threshold.chartInfo.yRangeInfo!.interval, { start, end });
    move(300, 150);
    press(300, 150);
    expect([300, 225, 150, 0].map(y => { move(300, y); return threshold.align; })).toEqual(values);
  });

  it('gives a short number, not every digit', () => {
    const { threshold, press, move } = chartWith('horiz');
    move(300, 150);
    press(300, 150);
    move(300, 200);
    expect(threshold.align).toBe(33.3);
  });
});

describe('the description', () => {
  it('is updated once after a drag, not during it, and after its value is typed or put back', () => {
    const { threshold, press, move, release, refreshDescriptions } = chartWith('horiz');
    move(300, 152);
    press(300, 152);
    move(300, 60);
    move(300, 90);
    expect(refreshDescriptions).not.toHaveBeenCalled();
    release(300, 90);
    expect(refreshDescriptions).toHaveBeenCalledTimes(1);
    threshold.moveTo(20);
    expect(refreshDescriptions).toHaveBeenCalledTimes(2);
    threshold.resetValue();
    expect(refreshDescriptions).toHaveBeenCalledTimes(3);
  });
});

describe('its sound', () => {
  const playedWhen = (polarity: string | undefined, playName?: 'crossing' | 'above' | 'below') => {
    const { threshold, paraState } = chartWith('horiz');
    Object.assign(paraState.model!, { allThresholdAnnotations: [{ id: 'other', polarity: 'above-is-better' }, { id: 'one', polarity }] });
    if (playName) paraState.updateConfig(draft => { draft.marker.playName = playName; }, false, 'one');
    const { playWhen } = threshold;
    SettingsManager.clearInstanceOverrides();
    return playWhen;
  };

  it('is on the better side, unless it is set', () => {
    expect([undefined, 'above-is-better', 'below-is-better'].map(polarity => playedWhen(polarity))).toEqual(['above', 'above', 'below']);
    expect(playedWhen('below-is-better', 'above')).toBe('above');
    expect(playedWhen('below-is-better', 'crossing')).toBe('crossing');
  });
});

describe('letting go of a threshold', () => {
  it('is not a click on the background, but the next click is', () => {
    const { manager, paraState, press, move, release } = chartWith('horiz');
    const didClickBackground = vi.fn();
    Object.defineProperty(paraState, 'chartInfo', { value: { didClickBackground, refreshDescriptions: () => {} } });
    const click = () => manager.handleClick({ target: { closest: () => null }, detail: 1 } as any);
    move(300, 152);
    press(300, 152);
    move(300, 60);
    release(300, 60);
    click();
    expect(didClickBackground).not.toHaveBeenCalled();
    manager.handleStart({ pointerId: 1 } as any);
    click();
    expect(didClickBackground).toHaveBeenCalledOnce();
  });

  it('off the chart, where no click follows, does not lose the next click', () => {
    const { manager, paraState, press, move, release } = chartWith('horiz');
    const didClickBackground = vi.fn();
    Object.defineProperty(paraState, 'chartInfo', { value: { didClickBackground, refreshDescriptions: () => {} } });
    move(300, 152);
    press(300, 152);
    release(2000, 60);
    manager.handleStart({ pointerId: 1 } as any);
    manager.handleClick({ target: { closest: () => null }, detail: 1 } as any);
    expect(didClickBackground).toHaveBeenCalledOnce();
  });
});

describe('popups while dragging', () => {
  it('go when the drag starts', () => {
    const { paraState, press, move } = chartWith('horiz');
    const clear = vi.spyOn(paraState, 'clearHoverPopups');
    move(300, 152);
    expect(clear).not.toHaveBeenCalled();
    press(300, 152);
    expect(clear).toHaveBeenCalledOnce();
  });

  it.each([LinePlotView, CandlestickPlotView, PlanePlotView])('are not added until it is over (%o)', ({ prototype }) => {
    const { paraState } = chartWith('horiz');
    paraState.updateConfig(draft => {
      draft.chart.isShowPopups = true;
      draft.popup.activation = 'onHover';
      draft.crosshair.isShown = true;
      draft.crosshair.target = 'closestDatapoint';
    });
    paraState.pointerCoords = { x: 10, y: 10 };
    const point = { x: 10, y: 10, cousins: [], addDatapointPopup: vi.fn() };
    const makeCrosshairsLocked = vi.fn();
    const view = Object.create(prototype, {
      paraview: { value: { paraState } }, width: { value: 600 }, height: { value: 300 }, datapointViews: { value: [point] },
      removeDatapointPopup: { value: () => {} }, makeCrosshairsLocked: { value: makeCrosshairsLocked },
    });
    paraState.dragPointerId = 1;
    view.pointerMove();
    expect(point.addDatapointPopup).not.toHaveBeenCalled();
    expect(makeCrosshairsLocked).not.toHaveBeenCalled();
    paraState.dragPointerId = null;
    view.pointerMove();
    expect(makeCrosshairsLocked).toHaveBeenCalled();
  });
});

// With ChartSignal's own model, since the bugs were in how it's used
describe('a threshold that has been moved', () => {
  function movedTo29() {
    const model = modelFromInlineManifest(JSON.parse(readFileSync(
      resolve(__dirname, '../../../stories/thresholds/movie-tickets-target.json'), 'utf8')));
    const [{ id }] = model.allThresholdAnnotations;
    model.editAnnotationValue(id, 29);
    return { model, id, saved: () => (model.manifest.jim.annotations as any)[0]?.target.marker.selector.value };
  }

  it('can be moved again after the chart is described', async () => {
    const { model, id, saved } = movedTo29();
    const { text } = await summarizerFor(model, new Localization(() => 'en'), 'en').getChartSummaryHighlighted();
    // The part that makes a second model, of only the known values
    expect(text).toContain('projected');
    model.editAnnotationValue(id, 28);
    expect(saved()).toBe(28);
  });

  it('can be moved again after the note about trends is removed, or there was none', () => {
    const { model, id, saved } = movedTo29();
    const removeTrendAnnotation = () => (ParaState.prototype as any)._removeTrendAnnotation.call({ model });
    removeTrendAnnotation();
    model.editAnnotationValue(id, 28);
    expect(saved()).toBe(28);
    // As showMDRAnnotations() adds it
    model.addAnnotation({ type: 'trend', id: 'trend-analysis-annotation', text: 'Falling' } as any);
    expect(model.annotations).toHaveLength(2);
    removeTrendAnnotation();
    expect(model.annotations.map(annotation => annotation.id)).toEqual([id]);
    model.editAnnotationValue(id, 27);
    expect(saved()).toBe(27);
  });
});

describe('the values it can have', () => {
  it('are in its axis\'s range, in steps that fit it', () => {
    const { threshold } = chartWith('horiz');
    expect(threshold.valueRange).toEqual({ min: 0, max: 100, step: 1 });
    Object.assign(threshold.chartInfo.yRangeInfo!.interval, { end: 0.5 });
    expect(threshold.valueRange!.step).toBe(0.001);
  });

  it('are categories that are numbers, in order, once each', () => {
    expect(chartWith('vert', ['2010', '2000', '2001', '2001']).threshold.valueChoices).toEqual([2000, 2001, 2010]);
    expect(chartWith('vert', ['2000', '2001']).threshold.valueRange).toBeUndefined();
    // Nowhere to move it
    for (const categories of [['North', 'South'], ['2000']]) expect(chartWith('vert', categories).threshold.valueChoices).toEqual([]);
    expect(chartWith('horiz').threshold.valueChoices).toEqual([]);
  });
});

describe('its value in Marker Options', () => {
  async function dialogFor(chart: ReturnType<typeof chartWith>) {
    MarkerSettingsDialog.registerControls(chart.paraState);
    chart.paraState.thresholds.push(chart.threshold);
    const dialog = document.createElement('para-marker-settings-dialog') as MarkerSettingsDialog;
    dialog.globalState = chart.globalState;
    dialog.createDialogContent();
    document.body.append(dialog);
    await dialog.updateComplete;
    const field = () => dialog.shadowRoot!.querySelector<HTMLInputElement>('.marker-value input')!;
    const type = async (text: string) => {
      field().value = text;
      field().dispatchEvent(new Event('change'));
      await dialog.updateComplete;
    };
    return { dialog, field, type };
  }

  it('is shown, with a label, and moves the threshold when it is changed', async () => {
    const chart = chartWith('horiz');
    const { dialog, field, type } = await dialogFor(chart);
    expect(field().closest('label')!.textContent!.trim()).toBe('Value of Target');
    expect([field().value, field().min, field().max]).toEqual(['50', '0', '100']);
    await type('32.125');
    expect(chart.threshold.align).toBe(32.125);
    expect(chart.editAnnotationValue).toHaveBeenLastCalledWith('one', 32.125);
    expect(dialog.shadowRoot!.textContent).toContain('Above Target: 32.125');
  });

  it('shows what it became if it is out of range or empty', async () => {
    const chart = chartWith('horiz');
    const { field, type } = await dialogFor(chart);
    await type('500');
    expect([chart.threshold.align, field().value]).toEqual([100, '100']);
    await type('500');
    expect(field().value).toBe('100');
    await type('');
    expect([chart.threshold.align, field().value]).toEqual([100, '100']);
  });

  it('goes back to the author\'s with "Reset to Defaults", however often it was moved', async () => {
    const chart = chartWith('horiz');
    const { dialog, field, type } = await dialogFor(chart);
    await type('80');
    await type('20');
    (dialog as any)._resetToDefaults();
    await dialog.updateComplete;
    expect([chart.threshold.align, field().value]).toEqual([50, '50']);
    expect(chart.editAnnotationValue).toHaveBeenLastCalledWith('one', 50);
    expect(dialog.shadowRoot!.textContent).toContain('Above Target: 50');
  });

  it('goes back even after the chart is rebuilt, or to a value outside the axis', async () => {
    const chart = chartWith('horiz');
    chart.threshold.align = 140;
    chart.threshold.moveTo(80);
    // Made again from the model, as in a rebuild
    const again = new Threshold(chart.threshold.paraview, 'horiz', 80, 'one', 'Target');
    again.resetValue();
    expect(again.align).toBe(140);
    expect(chart.editAnnotationValue).toHaveBeenLastCalledWith('one', 140);
  });

  it('is a list on an axis of categories, so that uneven ones can all be reached', async () => {
    const chart = chartWith('vert', ['2001', '2000', '2010']);
    const { dialog } = await dialogFor(chart);
    const list = () => dialog.shadowRoot!.querySelector<HTMLSelectElement>('.marker-value select')!;
    const options = () => [...list().options].map(({ value }) => value);
    expect(list().closest('label')!.textContent).toContain('Value of Target');
    expect([list().value, options()]).toEqual(['2001', ['2000', '2001', '2010']]);
    for (const year of ['2010', '2001', '2000']) {
      list().value = year;
      list().dispatchEvent(new Event('change'));
      await dialog.updateComplete;
      expect([chart.threshold.align, list().value]).toEqual([Number(year), year]);
    }
    (dialog as any)._resetToDefaults();
    await dialog.updateComplete;
    expect(list().value).toBe('2001');
    // An author's value between two of them is shown as it is
    chart.threshold.align = 2004;
    dialog.requestUpdate();
    await dialog.updateComplete;
    expect([list().value, options()]).toEqual(['2004', ['2000', '2001', '2004', '2010']]);
  });

  it('is up to date after a drag', async () => {
    const chart = chartWith('horiz');
    const { dialog, field } = await dialogFor(chart);
    chart.createDialogContent.mockImplementation(() => dialog.createDialogContent());
    chart.move(300, 150);
    chart.press(300, 150);
    chart.move(300, 60);
    chart.release(300, 60);
    await dialog.updateComplete;
    expect(field().value).toBe('80');
  });
});
