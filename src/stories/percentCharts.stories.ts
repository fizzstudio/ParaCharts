// 100% BARS: type.bar.stacking and type.column.stacking set to 'percent'.
// The manifests have the sources' own amounts, and where each came from
// (jim.sources and jim.provenance). The chart works out the percentages.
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
