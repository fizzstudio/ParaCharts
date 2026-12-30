// UNCERTAINTY: charts with estimated and projected values, whose status is in
// the data (lib/common/point_status.ts). Estimates have even diagonal lines
// and dashes, and projections are sketched, or in styles and modes where that
// wouldn't set them apart, dotted. Later projections are sketchier. See lib/view/sketch/uncertain_bar.ts and
// uncertain_line.ts.
//
// Where each value comes from is in the manifests in uncertainty/ (jim.sources
// and jim.provenance), and in Source Details, on the Control Panel's Data tab.
// The coffee carts are made up, so that the series have different statuses in
// the same year.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const local = (name: string) => new URL(`./uncertainty/${name}.json`, import.meta.url).href;

const meta = {
  title: 'Uncertainty',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

export const SalaryCap: Story = {
  name: '1. Vertical bars: NFL salary cap',
  args: {
    filename: local('nfl-salary-cap'),
    manifestType: 'url',
  },
};

export const Temperature: Story = {
  name: '2. Horizontal bars: global temperature',
  args: {
    filename: local('global-temperature'),
    manifestType: 'url',
  },
};

export const MovieTickets: Story = {
  name: '3. Vertical bars: movie ticket sales',
  args: {
    filename: local('movie-tickets'),
    manifestType: 'url',
  },
};

/** The same data as the horizontal bars */
export const TemperatureLine: Story = {
  name: '4. Line: global temperature',
  args: {
    filename: local('global-temperature'),
    manifestType: 'url',
    forcecharttype: 'line',
  },
};

/** Several projections in a row, each sketchier than the one before */
export const VideoGames: Story = {
  name: '5. Vertical bars: video game sales',
  args: {
    filename: local('video-games'),
    manifestType: 'url',
  },
};

/** The same data as the vertical bars */
export const VideoGamesLine: Story = {
  name: '6. Line: video game sales',
  args: {
    filename: local('video-games'),
    manifestType: 'url',
    forcecharttype: 'line',
  },
};

/** Several series, with different statuses in the same year */
export const CoffeeCarts: Story = {
  name: '7. Vertical bars, grouped: coffee carts',
  args: {
    filename: local('coffee-carts'),
    manifestType: 'url',
  },
};
