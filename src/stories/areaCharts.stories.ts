// AREA CHARTS: a line, with the area between it and zero filled in. Several
// series are stacked, positive values up from zero, and negative ones down.
import { Chart, type ChartProps } from './Chart';
import gdp from './stacked/gdp.json';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Area Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** One series of the GDP chart, with its own citations */
function gdpSeries(key: string, title: string): string {
  const manifest = structuredClone(gdp) as any;
  const [dataset] = manifest.jim.datasets;
  dataset.title = title;
  dataset.series = dataset.series.filter((series: { key: string }) => series.key === key);
  manifest.jim.provenance = manifest.jim.provenance.filter((statement: { json: string }) =>
    statement.json.includes(`'${key}'`));
  const cited = new Set(manifest.jim.provenance.flatMap((statement: { sources: { source: string }[] }) =>
    statement.sources.map(({ source }) => source)));
  manifest.jim.sources = manifest.jim.sources.filter((source: { id: string }) => cited.has(source.id));
  delete manifest.extensions;
  return `data:application/json,${encodeURIComponent(JSON.stringify(manifest))}`;
}

/** The values are 215 to 668, so a line chart's axis wouldn't start at zero */
export const Yankees: Story = {
  name: '1. New York Yankees revenue',
  args: {
    filename: 'manifests/autogen/line-single/line-single-manifest-843.json',
    forcecharttype: 'area',
  },
};

/** Below zero in 2016 and 2020, where the fill should hang down from zero */
export const Investment: Story = {
  name: '2. US private investment, with negative values',
  args: {
    filename: gdpSeries('Private investment', 'Contribution of private investment to US GDP growth, 2016 to 2025'),
    manifestType: 'url',
    forcecharttype: 'area',
  },
};

/** 60 datapoints */
export const Unemployment: Story = {
  name: '3. Unemployment in Spain',
  args: {
    filename: 'manifests/autogen/line-single/line-single-manifest-1107.json',
    forcecharttype: 'area',
  },
};

/** Coal, the first series, should be on top, and the totals about 4 million */
export const Electricity: Story = {
  name: '4. US electricity by source, stacked',
  args: {
    filename: new URL('./percent/electricity.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'area',
  },
};

/** The same data as shares: 2015 should start with 33% coal, on top, and the top edge be flat */
export const ElectricityShares: Story = {
  name: '6. US electricity by source, 100%',
  args: {
    filename: new URL('./percent/electricity.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'area',
    config: { 'type.area.stacking': 'percent' },
  },
};

/** All four series go through zero, where their lines should break */
export const Gdp: Story = {
  name: '5. US GDP growth, stacked with negative values',
  args: {
    filename: new URL('./stacked/gdp.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'area',
  },
};
