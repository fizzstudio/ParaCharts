// STATE READS (lib/state/state_reads.ts, ParaComponent.rendersOnStateReads):
// a component that opts in renders again only for changes to the reactive
// state properties its last update read; other changes leave it alone.
//
// Why: every arrow key on the chart changes one state property
// (ParaState._visitedDatapoints), and that re-rendered every open Control
// Panel element (about 217) though none of them shows it.
import { describe, it, expect, afterEach } from 'vitest';
import { property } from '@lit-app/state';
import { StateReads, TrackedState, trackStateReads } from '../../../../lib/state/state_reads';
// Through the components index, as the app loads them (setting_control.ts
// on its own would load the index halfway through itself)
import { ParaComponent } from '../../../../lib/components';
import type { GlobalState } from '../../../../lib/state';

class TestState extends TrackedState {
  @property() shown = 'a';
  @property() other = 0;
}

describe('TrackedState and trackStateReads', () => {
  it('records the reactive properties read inside, and only there', () => {
    const state = new TestState();
    const reads = new StateReads();
    void state.other;
    trackStateReads(reads, () => state.shown);
    void state.other;
    expect(reads.has(state, 'shown')).toBe(true);
    expect(reads.has(state, 'other')).toBe(false);
    expect(reads.list()).toEqual(['TestState.shown']);
  });

  it('keeps the values and change events as they were', () => {
    const state = new TestState();
    const keys: string[] = [];
    state.subscribe(key => keys.push(key));
    trackStateReads(new StateReads(), () => { state.shown = 'b'; });
    expect(state.shown).toBe('b');
    expect(keys).toEqual(['shown']);
  });

  it('puts the outer collection back after an inner one', () => {
    const state = new TestState();
    const outer = new StateReads(), inner = new StateReads();
    trackStateReads(outer, () => {
      trackStateReads(inner, () => state.other);
      return state.shown;
    });
    expect(outer.list()).toEqual(['TestState.shown']);
    expect(inner.list()).toEqual(['TestState.other']);
  });
});

// A component reading one property of the "paraState", counting renders.
// The fake GlobalState gives it the three States a ParaComponent listens to.
class Reader extends ParaComponent {
  static rendersOnStateReads = true;
  renders = 0;
  protected render() {
    this.renders++;
    return (this._paraState as unknown as TestState).shown;
  }
}
customElements.define('test-state-reader', Reader);

// The same, not opted in: renders for every change, as before
class EveryChange extends Reader {
  static rendersOnStateReads = false;
}
customElements.define('test-state-every-change', EveryChange);

function fakeGlobalState() {
  const paraState = new TestState();
  const globalState = new TestState() as unknown as GlobalState;
  Object.defineProperty(globalState, 'paraState', { get: () => paraState });
  Object.defineProperty(globalState, 'paraStates', { get: () => [paraState] });
  return { globalState, paraState };
}

async function mount<T extends Reader>(tag: string) {
  const { globalState, paraState } = fakeGlobalState();
  const el = document.createElement(tag) as T;
  el.globalState = globalState;
  document.body.append(el);
  await el.updateComplete;
  return { el, paraState };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('ParaComponent.rendersOnStateReads', () => {
  it('renders again for a property it read, not for others', async () => {
    const { el, paraState } = await mount<Reader>('test-state-reader');
    const start = el.renders;
    paraState.other = 1;
    await el.updateComplete;
    expect(el.renders).toBe(start);
    paraState.shown = 'b';
    await el.updateComplete;
    expect(el.renders).toBe(start + 1);
    expect(el.shadowRoot!.textContent).toContain('b');
    expect(el.stateReads).toContain('TestState.shown');
  });

  it('without the flag, renders for every change, as before', async () => {
    const { el, paraState } = await mount<EveryChange>('test-state-every-change');
    const start = el.renders;
    paraState.other = 1;
    await el.updateComplete;
    expect(el.renders).toBe(start + 1);
  });
});

// THE PALETTES (Colors.palettes, ParaState.palettes): a reactive property,
// replaced on every change, so reading the palettes is a tracked read and
// every change is seen. Without it, editing a palette that isn't in use (no
// setting changes) would leave its card stale.
import { Colors, type Palette } from '../../../../lib/common/colors';

// Just what Colors reads: the palettes, and config.color (its constructor
// checks for a color map)
class FakeParaState extends TrackedState {
  @property() palettes: readonly Palette[] = [];
  config = { color: { colorMap: '' } };
}

describe('Colors.palettes', () => {
  it('reading the palettes reads ParaState.palettes', () => {
    const paraState = new FakeParaState();
    const colors = new Colors(paraState as never);
    const reads = new StateReads();
    trackStateReads(reads, () => colors.palettes);
    expect(reads.list()).toEqual(['FakeParaState.palettes']);
  });

  it('adding a palette or replacing the user\'s replaces the list', () => {
    const paraState = new FakeParaState();
    const colors = new Colors(paraState as never);
    const before = colors.palettes;
    const keys: string[] = [];
    paraState.subscribe(key => keys.push(key));
    colors.setUserPalettes({ 'user-1': { name: 'Mine', colors: [{ name: 'a', value: '#123456' }] } });
    colors.addPalette({ key: 'brand', title: 'Brand', colors: [{ name: 'a', value: '#654321' }] });
    expect(keys).toEqual(['palettes', 'palettes']);
    expect(colors.palettes.map(p => p.key)).toEqual([...before.map(p => p.key), 'user-1', 'brand']);
    // The old list is left as it was
    expect(before.some(p => p.key === 'user-1')).toBe(false);
  });

  it('replaces a palette with the same key in place, and the user\'s set as a whole', () => {
    const paraState = new FakeParaState();
    const colors = new Colors(paraState as never);
    const count = colors.palettes.length;
    colors.addPalette({ key: 'brand', title: 'Brand', colors: [{ name: 'a', value: '#654321' }] });
    colors.addPalette({ key: 'brand', title: 'Brand 2', colors: [{ name: 'a', value: '#111111' }] });
    expect(colors.palettes.length).toBe(count + 1);
    expect(colors.palettes[colors.indexOfPalette('brand')].title).toBe('Brand 2');
    colors.setUserPalettes({ 'user-1': { name: 'A', colors: [] }, 'user-2': { name: 'B', colors: [] } });
    colors.setUserPalettes({ 'user-3': { name: 'C', colors: [] } });
    expect(colors.palettes.filter(p => p.key.startsWith('user-')).map(p => p.key)).toEqual(['user-3']);
  });
});

// THE KEYS (KeymapManager.setOverlay(), ParaState.keymapVersion): the keys
// in effect change with no setting changing (the user's own keys, a preset,
// a reset), so the manager announces each change; ParaState bumps
// keymapVersion on it, and reading ParaState.keymapManager reads that.
import { KeymapManager } from '../../../../lib/state/keymap_manager';
import { actionMap } from '../../../../lib/state/action_map';

describe('KeymapManager keymapchange', () => {
  it('is sent each time the keys are replaced, and the keys change', () => {
    const manager = new KeymapManager(actionMap);
    let changes = 0;
    manager.addEventListener('keymapchange', () => changes++);
    expect(manager.keysForAction('toggleDataTable').length).toBeGreaterThan(0);
    // An empty list leaves the action with no keys
    manager.setOverlay({ toggleDataTable: [] });
    expect(changes).toBe(1);
    expect(manager.keysForAction('toggleDataTable')).toEqual([]);
    manager.setOverlay({});
    expect(changes).toBe(2);
    expect(manager.keysForAction('toggleDataTable').length).toBeGreaterThan(0);
  });
});

// THE ANNOTATIONS (ParaState.annotations, annotationsVersion): the Model's
// list, changed in place by many callers, so ParaState watches each Model it
// creates (watchAnnotationChanges()) and bumps a reactive counter that
// reading the list reads. Without it, the Notes tab would miss an annotation
// added or removed anywhere but in the tab itself.
import { watchAnnotationChanges, ANNOTATION_CHANGING_METHODS } from '../../../../lib/state/annotation_changes';
import { ParaState } from '../../../../lib/state/parastate';

// Just the Model's annotation methods, on a class, as the real Model has them
class FakeModel {
  annotations: { id: string, text?: string }[] = [];
  addAnnotation(annot: { id: string }) { this.annotations.push(annot); }
  removeAnnotation(id: string) { this.annotations = this.annotations.filter(a => a.id !== id); }
  editAnnotationText(id: string, text: string) { this.annotations.find(a => a.id === id)!.text = text; }
  editAnnotationValue() {}
  clearTemporaryAnnotations() {}
}

describe('watchAnnotationChanges', () => {
  it('calls back after each change, and the change still happens', () => {
    const model = new FakeModel();
    let changes = 0;
    watchAnnotationChanges(model, () => changes++);
    model.addAnnotation({ id: 'a' });
    model.editAnnotationText('a', 'Note');
    expect(changes).toBe(2);
    expect(model.annotations).toEqual([{ id: 'a', text: 'Note' }]);
    model.removeAnnotation('a');
    model.editAnnotationValue();
    model.clearTemporaryAnnotations();
    expect(changes).toBe(ANNOTATION_CHANGING_METHODS.length);
    expect(model.annotations).toEqual([]);
  });

  it('watches only the one Model, not its class', () => {
    const watched = new FakeModel(), other = new FakeModel();
    let changes = 0;
    watchAnnotationChanges(watched, () => changes++);
    other.addAnnotation({ id: 'b' });
    expect(changes).toBe(0);
    expect(other.annotations).toEqual([{ id: 'b' }]);
  });
});

// Just what ParaState.annotations reads
class FakeAnnotationsState extends TrackedState {
  @property() annotationsVersion = 0;
  _model: FakeModel | null = new FakeModel();
}
const annotationsGetter = Object.getOwnPropertyDescriptor(ParaState.prototype, 'annotations')!.get!;

describe('ParaState.annotations', () => {
  it('reading the annotations reads annotationsVersion', () => {
    const state = new FakeAnnotationsState();
    state._model!.addAnnotation({ id: 'a' });
    const reads = new StateReads();
    const list = trackStateReads(reads, () => annotationsGetter.call(state));
    expect(list).toEqual([{ id: 'a' }]);
    expect(reads.list()).toEqual(['FakeAnnotationsState.annotationsVersion']);
  });

  it('is an empty list before there is a model', () => {
    const state = new FakeAnnotationsState();
    state._model = null;
    expect(annotationsGetter.call(state)).toEqual([]);
  });
});

// THE READER'S OWN STYLES (ParaState._customStyles, customStylesVersion):
// kept in the preferences, not the config, so renaming one changes no
// setting. The counter was bumped but, until 2026-12-21, nothing read it,
// so the Style dropdowns kept the old name.
class FakeStylesState extends TrackedState {
  @property() customStylesVersion = 0;
  preferences = { customStyles: { 'user-style-1': { name: 'Mine', basis: 'standard', settings: {} } } };
}
const customStylesGetter = Object.getOwnPropertyDescriptor(ParaState.prototype, '_customStyles')!.get!;

describe('ParaState._customStyles', () => {
  it('reading the reader\'s styles reads customStylesVersion', () => {
    const state = new FakeStylesState();
    const reads = new StateReads();
    const styles = trackStateReads(reads, () => customStylesGetter.call(state));
    expect(Object.keys(styles)).toEqual(['user-style-1']);
    expect(reads.list()).toEqual(['FakeStylesState.customStylesVersion']);
  });
});
