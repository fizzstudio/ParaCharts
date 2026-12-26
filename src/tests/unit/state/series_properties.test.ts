// SERIES COLORS PAST THE END OF THE PALETTE: they start again from its first
// color. Each series' color number was wrapped to the palette's length when
// the chart loaded, counting the 'visit' color, so with eight colors the ninth
// and tenth series were both drawn in the first one.
import { describe, it, expect } from 'vitest';
import { GlobalState, ParaState } from '../../../../lib/state';
import { SeriesPropertyManager } from '../../../../lib/state/series_properties';

const NAMES = 'abcdefgh'.split('');

/** Ten series, with a palette of eight colors chosen */
function tenSeries() {
  const state = new ParaState(new GlobalState({}));
  state.colors.setUserPalettes({
    'user-1': { name: 'Mine', colors: NAMES.map((name, i) => ({ name, value: `#00000${i}` })) },
  });
  state.updateConfig(draft => { draft.color.colorPalette = 'user-1'; });
  const model = { series: Array.from({ length: 10 }, (_, i) => ({ key: `s${i}` })) };
  Object.defineProperty(state, 'model', { value: model });
  const series = new SeriesPropertyManager(state);
  series.reset();
  const drawn = () => model.series.map(s => state.colors.colorValueAt(series.properties(s.key).colorIndex));
  return { state, drawn };
}

describe('series colors', () => {
  it('start again from the first color, then the second', () => {
    const { drawn } = tenSeries();
    expect(drawn()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1].map(i => `#00000${i}`));
  });

  it('use a longer palette\'s own colors if it\'s chosen after the chart loads', () => {
    const { state, drawn } = tenSeries();
    state.updateConfig(draft => { draft.color.colorPalette = 'diva'; });
    expect(drawn()).toEqual(state.colors.palette.colors.slice(0, 10).map(c => c.value));
  });

  it('never wrap to the visit color', () => {
    const { state } = tenSeries();
    expect([7, 8, 9].map(i => state.colors.wrapColorIndex(i))).toEqual([7, 0, 1]);
  });
});
