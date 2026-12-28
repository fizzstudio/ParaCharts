// PAGE NOTICE LISTENERS: the Legend and Marker dialogs stop listening for
// `paranotice` when they should, and the annotation layers don't listen at
// all.
//
// Why: each of them used to add a `document` listener that was never
// removed (lib/common/page_notices.ts has the whole story):
//   - a dialog per connect: a removed dialog kept listening, and one put
//     back listened twice;
//   - an annotation layer per build: every rebuild added another, and each
//     re-selected the chart's annotations whenever any chart on the page
//     rebuilt, undoing the reader's deselections. The annotation layers no
//     longer listen (Doug's decision to drop that cross-chart reaction):
//     their set-up runs from DocumentView, for their own chart only
//     (setUpModelAnnotations(), tested in model_annotations.test.ts).
// The dialogs still hear every chart's notices, as before (kept for now).
//
// How: real dialogs, attached and removed, and real AnnotationLayers built
// against a small stand-in for the chart. Notices are posted on `document`,
// as ParaChart.postNotice()'s bubbling event arrives there.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { AnnotationLayer } from '../../../../lib/view/layers/annotation/annotation_layer';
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
 * old 'dataLayerSet' listener touched: one annotation, no thresholds or
 * arrows. If anything still re-selected the annotation on a page notice,
 * its ID would show up in _selectedAnnotations.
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

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('annotation layers', () => {
  it("don't listen for page notices, so another chart's rebuild changes nothing", () => {
    const add = vi.spyOn(document, 'addEventListener');
    const chart = fakeChart();
    // Built as PlotLayerManager.createLayers() does
    new AnnotationLayer(chart as any, 100, 100, 'background');
    new AnnotationLayer(chart as any, 100, 100, 'foreground');
    expect(add.mock.calls.filter(([type]) => type === PAGE_NOTICE_EVENT)).toEqual([]);
    // Another chart's document view build. Before: this chart re-selected
    // its annotations (twice, once per layer kind)
    post('dataLayerSet');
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
