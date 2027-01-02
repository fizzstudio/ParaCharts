// AREA CHARTS with one series: a line, with the area between it and zero
// filled in.
import { Chart, type ChartProps } from './Chart';
import { gdpPart } from './stacked/gdp_part';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Area Charts/Single Area Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** The values are 215 to 668, so a line chart's axis wouldn't start at zero */
export const Yankees: Story = {
  name: 'New York Yankees revenue',
  args: {
    filename: 'manifests/autogen/line-single/line-single-manifest-843.json',
    forcecharttype: 'area',
  },
};

/** Below zero in 2016 and 2020, where the fill should hang down from zero */
export const Investment: Story = {
  name: 'US private investment, with negative values',
  args: {
    filename: gdpPart('Private investment', 'Contribution of private investment to US GDP growth, 2016 to 2025'),
    manifestType: 'url',
    forcecharttype: 'area',
  },
};

/** 60 datapoints */
export const Unemployment: Story = {
  name: 'Unemployment in Spain',
  args: {
    filename: 'manifests/autogen/line-single/line-single-manifest-1107.json',
    forcecharttype: 'area',
  },
};

/** A single dot in the middle, with its year below it */
export const OneDatapoint: Story = {
  name: 'US private investment, one datapoint',
  args: {
    filename: gdpPart('Private investment', 'Contribution of private investment to US GDP growth, 2025', '2025'),
    manifestType: 'url',
    forcecharttype: 'area',
  },
};
