// THE COMBO CHART STORIES' DATA: every value is in the words that it cites, and
// ChartSignal can read both datasets. The charts themselves draw the wrong line
// for now: see comboCharts.stories.ts.
import { describe, it, expect } from 'vitest';
import { planeModelFromInlineData, type Manifest } from '@fizz/chartsignal-internal';
import '../../../../lib/common';
import climate from '../../../stories/combo/london-climate.json';
import electricity from '../../../stories/combo/us-electricity-co2.json';
import unemployment from '../../../stories/combo/us-unemployment.json';

/** Which number in a quoted row, after its label, each series is */
const COLUMNS: Record<string, number> = {
  'Unemployed people': 8, 'Unemployment rate': 9,
  'Average high': 1, 'Average low': 2, 'Rainfall': 5,
  'Carbon dioxide': 1,
};

describe.each(Object.entries({ climate, electricity, unemployment }))('%s', (_, manifest) => {
  const { sources, provenance, datasets } = manifest.jim as any;

  it('has the values that it quotes', () => {
    for (const [d, { series }] of datasets.entries()) {
      for (const { key, records } of series) {
        // The electricity bars are a copy, checked below
        if (!(key in COLUMNS)) continue;
        for (const { x, y } of records) {
          const statements = provenance.filter(({ json }: any) =>
            [`$.jim.datasets[*].series[*].records[?(@.x=='${x}')]`, `$.jim.datasets[${d}].series[*].records[?(@.x=='${x}')]`].includes(json));
          expect(statements).toHaveLength(1);
          const [{ source, selector }] = statements[0].sources;
          const row = selector.match.split(' ');
          expect(row[0]).toBe(x);
          expect(row[COLUMNS[key]].replaceAll(',', '')).toBe(y);
          expect(sources.map(({ id }: any) => id)).toContain(source);
        }
      }
    }
  });

  it('has a bar and a line for the same years or months', () => {
    const places = datasets.flatMap(({ series }: any) => series.map(({ records }: any) => records.map(({ x }: any) => x)));
    places.forEach((place: string[]) => expect(place).toEqual(places[0]));
  });

  it('is read by ChartSignal, one dataset at a time', () => {
    for (const dataset of datasets) {
      const model = planeModelFromInlineData({ jim: { ...manifest.jim, datasets: [structuredClone(dataset)] } } as unknown as Manifest);
      expect(model.series.map(({ datapoints }) => datapoints.map(point => point.facetValueAsNumber('y'))))
        .toEqual(dataset.series.map(({ records }: any) => records.map(({ y }: any) => Number(y))));
    }
  });
});

it('the unemployment rate is the unemployed as a share of the labor force', () => {
  for (const { sources: [{ selector }] } of unemployment.jim.provenance) {
    const row = selector.match.split(' ').map(text => Number(text.replaceAll(',', '')));
    expect(Math.abs(row[8] / row[2] * 100 - row[9])).toBeLessThan(0.051);
  }
});

it('the electricity bars are the same as the 100% bar chart\'s', async () => {
  const original = (await import('../../../stories/percent/electricity.json')).default;
  expect(electricity.jim.datasets[0].series).toEqual(original.jim.datasets[0].series);
});
