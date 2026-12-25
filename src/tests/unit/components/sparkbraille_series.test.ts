// SPARKBRAILLE SERIES: the series named in SparkBrailleInfo is the one whose
// data the strip shows, wherever the cursor is.
//
// Why: at the top level of a multi-series chart the strip shows the first
// series, but no series was named, so the strip had no label (#269). And the
// first series has to be the first in navigation order, not the manifest's.
//
// How: the chart types' own methods, on a stand-in with just the model and
// cursor they read.
import { describe, it, expect } from 'vitest';
import '../../../../lib/parachart/parachart';
import { LineChartInfo } from '../../../../lib/chart_types/line_chart';
import { PastryChartInfo } from '../../../../lib/chart_types/pastry_chart';

const series = (key: string, values: number[]) => ({
  key,
  datapoints: values.map(value => ({
    facetValue: () => key,
    facetValueAsNumber: () => value,
    facetValueNumericized: () => value,
  })),
});
const NORTH = series('North', [1, 2]);
const SOUTH = series('South', [3, 4]);

/** What the strip gets with the cursor on a node of this type */
function infoAt(
  chartType: { prototype: object }, nodeType: string, seriesKey?: string, all = [NORTH, SOUTH]
) {
  const model = {
    series: all,
    multi: all.length > 1,
    dependentFacetKeys: ['y'],
    atKey: (key: string) => all.find(s => s.key === key),
  };
  const cursor = { isNodeType: (type: string) => type === nodeType, options: { seriesKey } };
  const info = Object.create(chartType.prototype, {
    model: { value: model },
    _paraState: { value: { model } },
    _navMap: { value: { cursor } },
    _type: { value: 'line' },
    _datapointNavNodeType: { value: 'datapoint' },
  });
  return info._sparkBrailleInfo();
}

describe('line chart', () => {
  // Line charts go through their series by first value, highest first
  it.each([
    ['last', [NORTH, SOUTH]],
    ['first', [SOUTH, NORTH]],
  ])('shows and names the first series in navigation order at the top level, when the manifest has it %s', (_, all) => {
    expect(infoAt(LineChartInfo, 'top', undefined, all))
      .toMatchObject({ data: '3 4', currentSeries: 'South', seriesKey: 'South' });
  });

  it.each(['series', 'datapoint', 'sequence'])("names the cursor's series on a %s", nodeType => {
    expect(infoAt(LineChartInfo, nodeType, 'South'))
      .toMatchObject({ data: '3 4', currentSeries: 'South' });
  });

  it('names none where the data is not from one series', () => {
    expect(infoAt(LineChartInfo, 'chord')).toMatchObject({ data: '0', currentSeries: '', seriesKey: null });
  });

  it('names none on a single-series chart', () => {
    expect(infoAt(LineChartInfo, 'top', undefined, [NORTH]))
      .toMatchObject({ data: '1 2', currentSeries: '', seriesKey: 'North' });
  });
});

describe('pie chart', () => {
  it('names the first series, whose data it always shows', () => {
    expect(infoAt(PastryChartInfo, 'top').currentSeries).toBe('North');
    expect(infoAt(PastryChartInfo, 'datapoint', 'South').currentSeries).toBe('North');
  });
});
