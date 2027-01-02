// Stacked vertical bars, with the other column charts that have several series.
// Titanic: the same data as the 100% bars in columnPercent.stories.ts, to
// compare. GDP: positive and negative values in the same stacks.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Bar Charts/Multi Column Charts',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

export const TitanicAmounts: Story = {
  name: 'Titanic, stacked by amount',
  args: {
    filename: new URL('./percent/titanic.json', import.meta.url).href,
    manifestType: 'url',
    config: { 'type.column.stacking': 'standard' },
  },
};

export const GdpVertical: Story = {
  name: 'US GDP growth, stacked with negative values',
  args: {
    filename: new URL('./stacked/gdp.json', import.meta.url).href,
    manifestType: 'url',
  },
};
