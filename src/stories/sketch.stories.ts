// SKETCH: charts drawn as if by hand (the sketch.* settings, on here as the
// page's config; Sketch Options, on the Chart tab, changes them). If you
// turned Sketch off in a chart yourself, your saved choice wins.
//
// The data in sketch/ comes from:
// - shuttle-missions: https://en.wikipedia.org/wiki/Space_Shuttle_orbiter
// - highest-mountains: https://en.wikipedia.org/wiki/Seven_Summits, but
//   Denali's height is the 2015 survey's, 6,190 m
// - us-electricity: https://www.eia.gov/tools/faqs/faq.php?id=427&t=3
//   (2023, preliminary; the smallest sources are added up as Other)
// - ocean-areas: https://www.noaa.gov/jetstream/ocean
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const local = (name: string) => new URL(`./sketch/${name}.json`, import.meta.url).href;

const meta = {
  title: 'Sketch',
  render: (args) => Chart(args),
  args: { config: { 'sketch.isSketched': true } },
} satisfies Meta<ChartProps>;

export default meta;

/** The same chart as Multi Column Charts, Chart 3 */
export const MultiColumn: Story = {
  name: '1. Vertical bars, multi-series: construction machinery',
  args: {
    filename: 'manifests/autogen/bar-multi/bar-multi-manifest-178.json',
    forcecharttype: 'column',
  },
};

export const SingleColumn: Story = {
  name: '2. Vertical bars, single series: Space Shuttle missions',
  args: { filename: local('shuttle-missions'), manifestType: 'url' },
};

export const SingleBar: Story = {
  name: '3. Horizontal bars, single series: highest mountains',
  args: { filename: local('highest-mountains'), manifestType: 'url' },
};

export const SingleLine: Story = {
  name: '4. Line, single series: New York Yankees revenue',
  args: { filename: 'manifests/autogen/line-single/line-single-manifest-843.json' },
};

export const MultiLine: Story = {
  name: '5. Lines, multi-series: tracking trends',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
};

export const Pie: Story = {
  name: '6. Pie: U.S. electricity',
  args: { filename: local('us-electricity'), manifestType: 'url' },
};

export const Donut: Story = {
  name: '7. Donut: ocean areas',
  args: { filename: local('ocean-areas'), manifestType: 'url' },
};

/** Three series, so three symbols */
export const Scatter: Story = {
  name: '8. Scatter, multi-series: iris petals',
  args: { filename: 'manifests/scatter-manifest-iris-petal.json', forcecharttype: 'scatter' },
};

/** The same chart as Bubble Charts, Chart 46 */
export const Bubble: Story = {
  name: '9. Bubbles, multi-series: World Happiness Report',
  args: { filename: 'manifests/DataPanelWHR2019-multi-facet-manifest.json', forcecharttype: 'bubble' },
};
