// PAGE NOTICE LISTENERS: the annotation layers and the Legend and Marker
// dialogs stop listening for `paranotice` when they should, and still hear
// every chart's notices while they listen.
//
// Why: each of them used to add a `document` listener that was never
// removed (lib/common/page_notices.ts has the whole story):
//   - an annotation layer per build: the chart's layers are built again on
//     every document view rebuild, so after n rebuilds each 'dataLayerSet'
//     ran the handler n+1 times per layer kind, re-pushing the chart's
//     annotations onto _selectedAnnotations each time;
//   - a dialog per connect: a removed dialog kept listening, and one put
//     back listened twice.
// Charts hearing each other's notices is kept on purpose (dashboards may
// want it); these tests check it still happens.
//
// How: real AnnotationLayers, built against a small stand-in for the chart
// (the handler only reads and writes paraState), and real dialogs, attached
// and removed. Notices are posted on `document`, as ParaChart.postNotice()'s
// bubbling event arrives there.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { AnnotationLayer } from '../../../../lib/view/layers/annotation/annotation_layer';
import { annotationNoticeSlots } from '../../../../lib/view/layers/annotation/annotation_notices';
import { PAGE_NOTICE_EVENT } from '../../../../lib/common/page_notices';
import { GlobalState } from '../../../../lib/state';
import '../../../../lib/control_panel/dialogs/legend_dialog';
import '../../../../lib/control_panel/dialogs/marker_dialog';
import type { LegendSettingsDialog } from '../../../../lib/control_panel/dialogs/legend_dialog';

/** Post a notice on the page, as a chart's bubbling `paranotice` arrives. */
function post(key: string) {
  document.dispatchEvent(new CustomEvent(PAGE_NOTICE_EVENT, { detail: { key, value: null } }));
}

/**
 * A stand-in for a chart (its ParaView), with what the annotation layers'
 * 'dataLayerSet' handler touches: one annotation, no thresholds or arrows.
 * Each run of the handler pushes the annotation's id once, so the count of
 * ids says how many times the handler ran.
 */
function fakeChart() {
  return {
    paraState: {
      model: {
        annotations: [{ id: 'note-1', type: 'datapoint-annotation' }],
        allThresholdAnnotations: [],
        allArrowAnnotations: [],
      },
      _selectedAnnotations: [] as string[],
      clearThresholds() {},
      clearArrows() {},
      thresholds: [],
      arrows: [],
    },
  };
}

/** Build a chart's two annotation layers, as PlotLayerManager.createLayers() does. */
function buildLayers(chart: object) {
  new AnnotationLayer(chart as any, 100, 100, 'background');
  new AnnotationLayer(chart as any, 100, 100, 'foreground');
}

// Charts made in a test, paused afterward so their listeners don't carry
// into the next test
const charts: object[] = [];
function newChart() {
  const chart = fakeChart();
  charts.push(chart);
  return chart;
}

afterEach(() => {
  charts.splice(0).forEach(chart => annotationNoticeSlots.pause(chart));
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('annotation layers', () => {
  it('run once per layer kind per notice, however often they are rebuilt', () => {
    const chart = newChart();
    // Built, then rebuilt twice (each document view rebuild builds them again)
    buildLayers(chart);
    buildLayers(chart);
    buildLayers(chart);
    post('dataLayerSet');
    // Once per kind (background and foreground), as on the first build.
    // Before the fix: 6, once per layer ever built.
    expect(chart.paraState._selectedAnnotations).toEqual(['note-1', 'note-1']);
  });

  it("still hear another chart's notice (charts on one page react to each other)", () => {
    const chartA = newChart();
    const chartB = newChart();
    buildLayers(chartA);
    buildLayers(chartB);
    // One notice, from either chart: both redo their own annotations, as
    // with the old `document` listeners
    post('dataLayerSet');
    expect(chartA.paraState._selectedAnnotations).toHaveLength(2);
    expect(chartB.paraState._selectedAnnotations).toHaveLength(2);
  });

  it('stop while their chart is off the page, and start again when it is back', () => {
    const chart = newChart();
    buildLayers(chart);
    // ParaView.disconnectedCallback()
    annotationNoticeSlots.pause(chart);
    post('dataLayerSet');
    expect(chart.paraState._selectedAnnotations).toEqual([]);
    // ParaView.connectedCallback()
    annotationNoticeSlots.resume(chart);
    post('dataLayerSet');
    expect(chart.paraState._selectedAnnotations).toHaveLength(2);
  });

  it('ignore other notices', () => {
    const chart = newChart();
    buildLayers(chart);
    post('docView created');
    expect(chart.paraState._selectedAnnotations).toEqual([]);
  });
});

/** A chart state for a dialog, as the Control Panel gives it. */
function globalState() {
  const state = new GlobalState({});
  state.init();
  state.createParaState();
  return state;
}

/**
 * Count the `paranotice` listeners added to and removed from `document`
 * while `run` goes (spies on addEventListener and removeEventListener).
 */
async function countListeners(run: () => Promise<void> | void) {
  const add = vi.spyOn(document, 'addEventListener');
  const remove = vi.spyOn(document, 'removeEventListener');
  await run();
  const count = (spy: typeof add) => spy.mock.calls.filter(([type]) => type === PAGE_NOTICE_EVENT).length;
  return { added: count(add), removed: count(remove) };
}

describe.each([
  ['para-legend-settings-dialog'],
  ['para-marker-settings-dialog'],
])('%s', tag => {
  function makeDialog() {
    const dialog = document.createElement(tag) as LegendSettingsDialog;
    const state = globalState();
    dialog.globalState = state;
    // Its controls, registered as the tab that renders it does before it
    // renders (SettingControlContainer explains); Marker Options won't
    // render without its own
    (customElements.get(tag) as { registerControls?: (paraState: unknown) => void })
      .registerControls?.(state.paraState);
    return dialog;
  }

  it('stops listening when taken off the page (the leak: it never did)', async () => {
    const dialog = makeDialog();
    const { added, removed } = await countListeners(() => {
      document.body.append(dialog);
      dialog.remove();
    });
    expect(added).toBe(1);
    expect(removed).toBe(1);
  });

  it('listens once, not twice, after being put back', async () => {
    const dialog = makeDialog();
    const { added, removed } = await countListeners(() => {
      document.body.append(dialog);
      dialog.remove();
      document.body.append(dialog);
    });
    // Two added, one removed: one listening now. Before the fix: two added,
    // none removed, so two listening.
    expect(added - removed).toBe(1);
  });
});

describe('the Legend dialog', () => {
  it("still inserts its legend's controls on a 'docView created' notice", () => {
    const dialog = document.createElement('para-legend-settings-dialog') as LegendSettingsDialog;
    const state = globalState();
    dialog.globalState = state;
    document.body.append(dialog);
    post('docView created');
    // No legends yet, so it inserts the controls for the first one
    expect(state.paraState.settingControls.info('legend.position::legend-0')).toBeDefined();
  });
});

// A guard for the future: the leak came from `document` listeners added by
// hand. Every `paranotice` listener goes through lib/common/page_notices.ts,
// which always gives back a way to stop it.
describe('paranotice listeners in lib/', () => {
  const LIB_DIR = resolve(__dirname, '../../../../lib');

  function tsFiles(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        return tsFiles(path);
      }
      return name.endsWith('.ts') ? [path] : [];
    });
  }

  it('are all added through page_notices.ts', () => {
    const byHand = tsFiles(LIB_DIR)
      .filter(file => !file.endsWith(join('common', 'page_notices.ts')))
      .filter(file => /addEventListener\(\s*['"`]paranotice['"`]/.test(readFileSync(file, 'utf-8')))
      .map(file => relative(LIB_DIR, file));
    expect(byHand).toEqual([]);
  });
});
