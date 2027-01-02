// 100% BARS, vertical: type.column.stacking set to 'percent'. The manifests
// have the sources' own amounts, and where each came from (jim.sources and
// jim.provenance). The chart works out the percentages.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const local = (name: string) => new URL(`./percent/${name}.json`, import.meta.url).href;

const meta = {
  title: 'Charts/Bar Charts/100% Column Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** The first class bar should be 62% Saved, and have 325 above it */
export const Titanic: Story = {
  name: 'Titanic',
  args: { filename: local('titanic'), manifestType: 'url' },
};

/** Seven series, some of them thin, over 11 years. 2015 should start with 33% coal */
export const Electricity: Story = {
  name: 'US electricity by source',
  args: { filename: local('electricity'), manifestType: 'url' },
};
