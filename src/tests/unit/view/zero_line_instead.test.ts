// NO AXIS LINE WHERE THERE'S A ZERO LINE: if the value axis's zero line is
// inside the plot, the line at the plot's edge is left out, and its tick marks
// and labels stay (Axis, axis.isLineDrawnWithZeroLine).
import { describe, it, expect } from 'vitest';
import '../../../../lib/common';
import '../../../../lib/parachart/parachart';
import { GlobalState } from '../../../../lib/state';
import { ParaState } from '../../../../lib/state/parastate';
import { HorizAxis, VertAxis } from '../../../../lib/view/axis/axis';
import gdp from '../../../stories/stacked/gdp.json';
import geyser from '../../../demo-data/scatter-manifest-geyser.json';

/** Which parts each axis of a chart has. `edit` changes each GDP value. */
async function parts(type: string, settings = {}, edit = (y: number) => y, data: object = gdp) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = new ParaState(globalState, settings);
  const manifest = structuredClone(data) as any;
  manifest.jim.datasets[0].representation.subtype = type;
  delete manifest.extensions;
  manifest.jim.datasets[0].series.forEach((series: any) => series.records.forEach((record: any) => {
    record.y = String(edit(Number(record.y)));
  }));
  await state.setManifest(manifest);
  const chartInfo = state.chartInfo as any;
  const of = (AxisClass: any, orientation: string, facet: any) => {
    const made: string[] = [];
    const axis = Object.create(AxisClass.prototype, {
      orientation: { value: orientation }, _facet: { value: facet }, _chartInfo: { value: chartInfo },
      _paraState: { value: state }, paraview: { value: { paraState: state } }, _isPrimary: { value: true }, _titleText: { value: '' },
      ...Object.fromEntries([
        ['_createTickLabelTiers', 'labels'], ['_createTickStrip', 'ticks'], ['_createAxisLine', 'line'],
      ].map(([method, part]) => [method, { value: () => { made.push(part); } }])),
      ...Object.fromEntries(['_appendTickLabelTiers', '_appendTickStrip', '_appendAxisLine']
        .map(method => [method, { value: () => {} }])),
      _tickLabelTiers: { writable: true }, _tickStrip: { writable: true },
    });
    axis.createComponents();
    return made;
  };
  return {
    horiz: of(HorizAxis, 'horiz', chartInfo.horizFacet), vert: of(VertAxis, 'vert', chartInfo.vertFacet),
  };
}

const ALL = ['labels', 'ticks', 'line'];
const NO_LINE = ['labels', 'ticks'];

describe('with zero inside the plot', () => {
  it.each(['column', 'line', 'stepline', 'lollipop', 'area'])('%s charts have no horizontal axis line', async type => {
    expect(await parts(type)).toEqual({ horiz: NO_LINE, vert: ALL });
  });

  it('horizontal bar charts have no vertical axis line', async () => {
    expect(await parts('bar')).toEqual({ horiz: ALL, vert: NO_LINE });
  });

  it('the setting brings it back, unless the axis line itself is off', async () => {
    const on = { 'axis.isLineDrawnWithZeroLine': true };
    expect((await parts('column', on)).horiz).toEqual(ALL);
    expect((await parts('column', { ...on, 'axis.horiz.line.isDrawAxisLine': false })).horiz).toEqual(NO_LINE);
  });

  it('it stays if there is no zero line to take its place', async () => {
    for (const settings of [
      { 'grid.zeroLineEmphasis': 'never' }, { 'grid.horizStrokeWidth': '0' }, { 'axis.vert.isDrawAxis': false },
    ]) {
      expect((await parts('column', settings)).horiz).toEqual(ALL);
    }
  });
});

describe('otherwise', () => {
  it('both lines are there if zero is on the axis, or not on the chart', async () => {
    expect(await parts('column', {}, Math.abs)).toEqual({ horiz: ALL, vert: ALL });
    expect(await parts('bar', {}, Math.abs)).toEqual({ horiz: ALL, vert: ALL });
    expect(await parts('line', {}, y => 100 + y)).toEqual({ horiz: ALL, vert: ALL });
  });

  it('a scatter plot with no negative values has both', async () => {
    expect(await parts('scatter', {}, y => y, geyser)).toEqual({ horiz: ALL, vert: ALL });
  });
});

it('the line is left out if every value is negative, with zero at the top', async () => {
  expect((await parts('column', {}, y => -Math.abs(y))).horiz).toEqual(NO_LINE);
});
