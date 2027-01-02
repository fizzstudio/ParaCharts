// 100% AREA CHARTS: type.area.stacking set to 'percent'. The manifest has the
// source's own amounts, and the chart works out the percentages.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Area Charts/100% Area Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** The same data as the Multi Area Charts one: 2015 should start with 33% coal, on top, and the top edge be flat */
export const Electricity: Story = {
  name: 'US electricity by source',
  args: {
    filename: new URL('./percent/electricity.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'area',
    config: { 'type.area.stacking': 'percent' },
  },
};
