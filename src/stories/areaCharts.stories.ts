// AREA CHARTS: a line, with the area between it and zero filled in. Only
// charts with one series are filled until they can be stacked.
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
