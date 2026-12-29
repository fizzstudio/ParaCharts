// UNCERTAINTY: charts with estimated and projected values, whose status is in
// the data (lib/common/point_status.ts). Estimates have even diagonal lines
// and dashes, and projections are sketched, or in styles and modes where that
// wouldn't set them apart, dotted. Later projections are sketchier. See lib/view/sketch/uncertain_bar.ts and
// uncertain_line.ts.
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
// - video-games (looked up on December 29, 2026): Newzoo's 2026 report. 2026 to
//   2029 are its forecasts, made during 2026. 2023 and 2024 are worked out from
//   the growth it gives (9.1% in 2025, and 6.3% a year from 2023 to 2026).
//   https://gamedevreports.substack.com/p/newzoo-the-gaming-market-in-2026-934
// - coffee-carts: made up, so that the series have different statuses in the
//   same year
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
