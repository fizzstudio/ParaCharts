// COMBO CHARTS: bars, and a line with its own axis. Each manifest has two
// datasets, the bars' and then the line's, and cites its sources.
//
// FOR NOW, THE LINES ARE WRONG: combo charts draw their line from the bars' data.
// Each story says what its line should look like.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Charts/Combo Charts',
  args: { manifestType: 'url', forcecharttype: 'combo' },
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** The line is the unemployment rate, from 3.6 to 8.1, highest in 2020 */
export const Unemployment: Story = {
  name: 'US unemployment: one series of bars, one line',
  args: { filename: new URL('./combo/us-unemployment.json', import.meta.url).href },
};

/** The lines are the high and low temperatures, both highest in July */
export const Climate: Story = {
  name: 'London climate: one series of bars, two lines',
  args: { filename: new URL('./combo/london-climate.json', import.meta.url).href },
};

/** The bars are stacked. The line is carbon dioxide, from about 2 million down to 1.6 million */
export const Electricity: Story = {
  name: 'US electricity and carbon dioxide: seven series of bars, one line',
  args: { filename: new URL('./combo/us-electricity-co2.json', import.meta.url).href },
};
