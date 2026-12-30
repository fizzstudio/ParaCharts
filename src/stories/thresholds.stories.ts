// THRESHOLDS: lines at a value, such as a target, and the patterns they can be
// drawn with (lib/view/line_pattern.ts). To try the others, open Marker Options
// from the Annotations tab.
//
// The data is uncertainty/movie-tickets.json, with a made-up target. Its
// sources are in the manifest (jim.sources and jim.provenance).
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const meta = {
  title: 'Thresholds',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

/** The threshold's line spells "Target", over and over */
export const MorseCodeLine: Story = {
  name: '1. Morse code, line: movie ticket sales',
  args: {
    filename: new URL('./thresholds/movie-tickets-target.json', import.meta.url).href,
    manifestType: 'url',
    forcecharttype: 'line',
    config: { 'marker.linePattern': 'morse' },
  },
};

/** The same, in front of bars */
export const MorseCodeBars: Story = {
  name: '2. Morse code, vertical bars: movie ticket sales',
  args: {
    filename: new URL('./thresholds/movie-tickets-target.json', import.meta.url).href,
    manifestType: 'url',
    config: { 'marker.linePattern': 'morse' },
  },
};
