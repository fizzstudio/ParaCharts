// Vertical bars with one datapoint, with the other column charts.
import { Chart, type ChartProps } from './Chart';
import { gdpPart } from './stacked/gdp_part';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Bar Charts/Single Column Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** A single bar, up from zero, with its year below it */
export const OneDatapoint: Story = {
  name: 'US private investment, one datapoint',
  args: {
    filename: gdpPart('Private investment', 'Contribution of private investment to US GDP growth, 2025', '2025'),
    manifestType: 'url',
    forcecharttype: 'column',
  },
};
