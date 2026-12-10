// POPUP STORE: popups by owner and id (lib/state/popup_store.ts).
// The store only needs an `id`, so small plain objects stand in for Popups.
import { describe, it, expect, beforeEach } from 'vitest';
import { PopupStore } from '../../../../lib/state/popup_store';

interface Item { id: string; text?: string }
const ids = (items: Item[]) => items.map(i => i.id);

describe('PopupStore', () => {
  let store: PopupStore<Item>;

  beforeEach(() => {
    store = new PopupStore<Item>();
  });

  it('starts empty', () => {
    expect(store.get('hover')).toEqual([]);
    expect(store.all()).toEqual([]);
    expect(store.has('hover', 'a')).toBe(false);
  });

  it('keeps each owner\'s popups apart', () => {
    store.add('hover', { id: 'a' });
    store.add('focus', { id: 'b' });
    expect(ids(store.get('hover'))).toEqual(['a']);
    expect(ids(store.get('focus'))).toEqual(['b']);
    expect(store.has('focus', 'a')).toBe(false);
  });

  it('replaces a popup added again with the same id, so copies can\'t stack', () => {
    // The stacked-popups bug: the same popup added on every render
    store.add('focus', { id: 'a', text: 'first' });
    store.add('focus', { id: 'a', text: 'second' });
    expect(store.get('focus')).toEqual([{ id: 'a', text: 'second' }]);
  });

  it('moves a replaced popup to the end, so it\'s drawn on top as push() did', () => {
    store.add('hover', { id: 'a' });
    store.add('hover', { id: 'b' });
    store.add('hover', { id: 'a' });
    expect(ids(store.get('hover'))).toEqual(['b', 'a']);
  });

  it('lets the same id live in two owners\' groups', () => {
    // A datapoint's hover popup and its focus popup share the datapoint's id
    store.add('hover', { id: 'a' });
    store.add('focus', { id: 'a' });
    expect(store.all()).toHaveLength(2);
  });

  it('removes by owner and id', () => {
    store.add('hover', { id: 'a' });
    store.add('hover', { id: 'b' });
    store.remove('hover', 'a');
    expect(ids(store.get('hover'))).toEqual(['b']);
  });

  it('removes nothing when the id isn\'t there', () => {
    // The old splice(findIndex(...), 1) removed the last item on a miss
    store.add('hover', { id: 'a' });
    store.add('hover', { id: 'b' });
    store.remove('hover', 'missing');
    store.remove('select', 'a');
    expect(ids(store.get('hover'))).toEqual(['a', 'b']);
  });

  it('clears one owner\'s popups and leaves the rest', () => {
    store.add('hover', { id: 'a' });
    store.add('focus', { id: 'b' });
    store.clear('focus');
    expect(ids(store.all())).toEqual(['a']);
  });

  it('clears everyone\'s popups with no owner', () => {
    store.add('hover', { id: 'a' });
    store.add('select', { id: 'b' });
    store.clear();
    expect(store.all()).toEqual([]);
  });

  it('set() replaces an owner\'s popups and leaves the rest', () => {
    store.add('hover', { id: 'h' });
    store.add('focus', { id: 'old' });
    store.set('focus', [{ id: 'x' }, { id: 'y' }]);
    expect(ids(store.get('focus'))).toEqual(['x', 'y']);
    expect(ids(store.get('hover'))).toEqual(['h']);
  });

  it('draws hover, then focus, then selection popups, whatever order they were added in', () => {
    store.add('select', { id: 's' });
    store.add('focus', { id: 'f' });
    store.add('hover', { id: 'h' });
    expect(ids(store.all())).toEqual(['h', 'f', 's']);
  });

  it('draws annotation popups between focus and selection popups', () => {
    // Annotation popups were in the focus list before they had their own
    // group, so they're drawn where that list was
    store.add('select', { id: 's' });
    store.add('annotation', { id: 'a' });
    store.add('focus', { id: 'f' });
    expect(ids(store.all())).toEqual(['f', 'a', 's']);
  });

  it('draws persistent popups first, under everything else', () => {
    // Whatever the user is doing now is drawn over what's kept up
    store.add('hover', { id: 'h' });
    store.add('persistent', { id: 'p' });
    expect(ids(store.all())).toEqual(['p', 'h']);
  });

  it('all() can be limited to some owners, still in drawing order', () => {
    store.add('hover', { id: 'h' });
    store.add('focus', { id: 'f' });
    store.add('select', { id: 's' });
    expect(ids(store.all(['select', 'hover']))).toEqual(['h', 's']);
  });

  describe('rebuild()', () => {
    // A build that counts its runs and adds one popup per run
    let builds: number;
    const build = (owner: 'focus' | 'select', id = 'p') => () => {
      builds++;
      store.add(owner, { id, text: `build ${builds}` });
    };

    beforeEach(() => {
      builds = 0;
    });

    it('builds the first time', () => {
      expect(store.rebuild('focus', ['k'], build('focus'))).toBe(true);
      expect(builds).toBe(1);
      expect(ids(store.get('focus'))).toEqual(['p']);
    });

    it('keeps last build\'s popups, without building, when the key is the same', () => {
      store.rebuild('focus', ['k', 1, 2], build('focus'));
      const kept = store.get('focus')[0];
      expect(store.rebuild('focus', ['k', 1, 2], build('focus'))).toBe(false);
      expect(builds).toBe(1);
      // The very same popup object, not a new one
      expect(store.get('focus')[0]).toBe(kept);
    });

    it('builds again, replacing last build\'s popups, when any key item changes', () => {
      store.rebuild('focus', ['k', 1, 2], build('focus', 'old'));
      // A point moved
      store.rebuild('focus', ['k', 1, 3], build('focus', 'new'));
      expect(builds).toBe(2);
      expect(ids(store.get('focus'))).toEqual(['new']);
    });

    it('builds again when the key gets longer or shorter', () => {
      // A point visited, then one more: [a] then [a, b] isn't the same key
      store.rebuild('focus', ['a'], build('focus'));
      store.rebuild('focus', ['a', 'b'], build('focus'));
      store.rebuild('focus', ['a'], build('focus'));
      expect(builds).toBe(3);
    });

    it('compares objects in the key by identity', () => {
      // The config is immutable, so a changed setting is a new object, even
      // with the same contents
      store.rebuild('focus', [{ setting: 1 }], build('focus'));
      store.rebuild('focus', [{ setting: 1 }], build('focus'));
      expect(builds).toBe(2);
    });

    it('builds again after its group is cleared', () => {
      store.rebuild('focus', ['k'], build('focus'));
      store.clear('focus');
      store.rebuild('focus', ['k'], build('focus'));
      expect(builds).toBe(2);
      expect(ids(store.get('focus'))).toEqual(['p']);
    });

    it('builds again after everything is cleared', () => {
      store.rebuild('focus', ['k'], build('focus'));
      store.clear();
      store.rebuild('focus', ['k'], build('focus'));
      expect(builds).toBe(2);
    });

    it('builds again after set() replaces its group by hand', () => {
      store.rebuild('focus', ['k'], build('focus'));
      store.set('focus', [{ id: 'by hand' }]);
      store.rebuild('focus', ['k'], build('focus'));
      expect(builds).toBe(2);
    });

    it('keeps each owner\'s key apart, and leaves other groups alone', () => {
      store.add('hover', { id: 'h' });
      store.rebuild('focus', ['k'], build('focus', 'f'));
      store.rebuild('select', ['k'], build('select', 's'));
      // Clearing one group makes only that one build again
      store.clear('select');
      store.rebuild('focus', ['k'], build('focus', 'f'));
      store.rebuild('select', ['k'], build('select', 's'));
      expect(builds).toBe(3);
      expect(ids(store.all())).toEqual(['h', 'f', 's']);
    });
  });

  it('hands out copies, so changing one doesn\'t change the store', () => {
    store.add('hover', { id: 'a' });
    store.get('hover').push({ id: 'sneaky' });
    store.all().splice(0);
    expect(ids(store.get('hover'))).toEqual(['a']);
  });
});
