// 100% BARS, horizontal: type.bar.stacking set to 'percent'. The chart works
// out the percentages. The Titanic manifest has its source's own amounts, and
// where each came from (jim.sources and jim.provenance). The India chart is
// from our chart data package, where its values are already percentages, and
// no source is given.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const local = (name: string) => new URL(`./percent/${name}.json`, import.meta.url).href;

const meta = {
  title: 'Charts/Bar Charts/100% Bar Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

export const Titanic: Story = {
  name: 'Titanic',
  args: { filename: local('titanic'), manifestType: 'url', forcecharttype: 'bar' },
};

/**
 * The values are rounded percentages, so their totals are 99.99 to 100.01. The
 * bars should all end at 100% anyway. The total labels are off, since they
 * would show those totals.
 */
export const India: Story = {
  name: 'Age distribution in India',
  args: {
    filename: 'manifests/autogen/bar-multi/bar-multi-manifest-61.json',
    forcecharttype: 'bar',
    config: { 'type.bar.stacking': 'percent', 'type.bar.isDrawTotalLabels': false },
  },
};
