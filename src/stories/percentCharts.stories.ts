// 100% BARS: type.bar.stacking and type.column.stacking set to 'percent'.
// The manifests have the sources' own amounts, and where each came from
// (jim.sources and jim.provenance). The chart works out the percentages.
// The India chart is different: it's from our chart data package, where its
// values are already percentages, and no source is given.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const local = (name: string) => new URL(`./percent/${name}.json`, import.meta.url).href;

const meta = {
  title: 'Charts/Bar Charts/100% Bar Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** The first class bar should be 62% Saved, and have 325 above it */
export const TitanicVertical: Story = {
  name: '1. Titanic, vertical bars',
  args: { filename: local('titanic'), manifestType: 'url' },
};

export const TitanicHorizontal: Story = {
  name: '2. Titanic, horizontal bars',
  args: { filename: local('titanic'), manifestType: 'url', forcecharttype: 'bar' },
};

/** Seven series, some of them thin, over 11 years. 2015 should start with 33% coal */
export const ElectricityVertical: Story = {
  name: '3. US electricity by source, vertical bars',
  args: { filename: local('electricity'), manifestType: 'url' },
};

/**
 * The values are rounded percentages, so their totals are 99.99 to 100.01. The
 * bars should all end at 100% anyway. The total labels are off, since they
 * would show those totals.
 */
export const IndiaHorizontal: Story = {
  name: '4. Age distribution in India, horizontal bars',
  args: {
    filename: 'manifests/autogen/bar-multi/bar-multi-manifest-61.json',
    forcecharttype: 'bar',
    config: { 'type.bar.stacking': 'percent', 'type.bar.isDrawTotalLabels': false },
  },
};
