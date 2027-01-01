// AREA CHARTS with several series, which are stacked: positive values up from
// zero, and negative ones down.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Area Charts/Multi Area Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** Coal, the first series, should be on top, and the totals about 4 million */
export const Electricity: Story = {
  name: 'US electricity by source',
  args: {
    filename: new URL('./percent/electricity.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'area',
  },
};

/** All four series go through zero, where their lines should break */
export const Gdp: Story = {
  name: 'US GDP growth, with negative values',
  args: {
    filename: new URL('./stacked/gdp.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'area',
  },
};
