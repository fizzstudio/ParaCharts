// UNCERTAINTY: Standard charts whose estimated and projected values are
// sketched, and the rest drawn plainly. Each value's status is in the data
// (lib/common/point_status.ts). In Sketchbook, where every bar is sketched,
// these have dashed outlines; in low vision mode, they have a pattern of
// diagonal lines, and dashed outlines. On a line chart, it's the line from
// the last actual value on, and it's only dashed in low vision mode.
//
// The data in uncertainty/, looked up on December 28, 2026:
// - nfl-salary-cap: 2022 to 2026 are the league's.
//   https://www.espn.com/nfl/story/_/id/48055711/nfl-salary-cap-hits-new-milestone-3012-million-2026
//   https://www.foxsports.com/articles/nfl/nfl-salary-cap-for-2022-increases-by-nearly-$26m-to-$2082m
//   2027 is the middle of the 315 to 325 million that teams are reported to
//   expect, not a published figure. The league sets it in March.
//   https://sports.yahoo.com/nfl/articles/nfl-teams-expect-record-breaking-130129124.html
// - global-temperature: 2022 to 2025 are the World Meteorological
//   Organization's. 2026 is about what's expected, before the year is over.
//   https://wmo.int/news/media-centre/past-eight-years-confirmed-be-eight-warmest-record
//   https://wmo.int/sites/default/files/2025-03/WMO-1368-2024_en.pdf
//   https://wmo.int/news/media-centre/wmo-confirms-2025-was-one-of-warmest-years-record
//   2027 is the Met Office's forecast (from 1.58 to 1.82).
//   https://www.metoffice.gov.uk/about-us/news-and-media/media-centre/weather-and-climate-news/2026/2027-heading-for-a-global-temperature-record
// - movie-tickets: Gower Street Analytics' estimates. 2026 is its latest,
//   before the year is over, and 2027 its first forecast.
//   https://gower.st/articles/gower-street-estimates-2022-global-box-office-hit-25-9-billion/
//   https://www.koimoi.com/box-office/2025-global-box-office-ends-at-33-55-billion-how-does-it-compare-to-2023-2024-2026-projections/
//   https://www.screendaily.com/news/global-box-office-predicted-to-dip-slightly-in-2027/5223539.article
//   https://gower.st/articles/forecast-2027-gower-street-announces-34-9-billion-early-global-box-office-estimate/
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
