// Stacked horizontal bars, with the other bar charts that have several series.
// (The same chart with vertical bars is in stackedCharts.stories.ts.)
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Bar Charts/Multi Bar Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

export const GdpHorizontal: Story = {
  name: 'US GDP growth, stacked with negative values',
  args: {
    filename: new URL('./stacked/gdp.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'bar',
  },
};
