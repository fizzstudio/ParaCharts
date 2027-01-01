// The Titanic chart, stacked by amount: the same data as the 100% bars in
// percentCharts.stories.ts, to compare. It's an ordinary stacked chart, so
// it's with the other column charts that have several series.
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
