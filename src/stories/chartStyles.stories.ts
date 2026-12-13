// CHART STYLES: charts for testing the config cascade
// (lib/state/config_cascade.ts, _ignore/ai/claude/chart-style-dialog-plan.md):
// the Demos' manifests as they are, then copies with settings of their own
// in extensions.paracharts (in chart-styles/), to check that the reader's
// saved preferences beat the author's, that a mode the author starts in is
// applied, and that settings that aren't valid are ignored.
import { Chart, type ChartProps } from './Chart';

import type { Meta, StoryObj } from '@storybook/web-components';

type Story = StoryObj<ChartProps>;

const local = (name: string) => new URL(`./chart-styles/${name}.json`, import.meta.url).href;

const meta = {
  title: 'Chart Styles',
  render: (args) => Chart(args),
} satisfies Meta<ChartProps>;

export default meta;

// THE DEMOS' MANIFESTS, unchanged: no settings of their own

export const SimpleRisingTrend: Story = {
  name: '1. Simple rising trend',
  args: { filename: 'manifests/autogen/line-single/line-single-manifest-843.json' },
};

export const ReboundTrend: Story = {
  name: '2. Rebound trend',
  args: { filename: 'manifests/autogen/line-single/line-single-manifest-172.json' },
};

export const TrackingTrends: Story = {
  name: '3. Tracking trends',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
};

export const Intersections: Story = {
  name: '4. Intersections',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-57.json' },
};

export const Pastry: Story = {
  name: '5. Pastry',
  args: { filename: 'manifests/pie-manifest-dark-matter.json' },
};

export const MultiseriesLine: Story = {
  name: '6. Multiseries line',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-261.json' },
};

export const StackedBar: Story = {
  name: '7. Stacked bar',
  args: { filename: 'manifests/autogen/bar-multi/bar-multi-manifest-48.json' },
};

export const ScatterplotClusters: Story = {
  name: '8. Scatterplot clusters',
  args: { filename: 'manifests/scatter-manifest-geyser.json' },
};

export const Venn: Story = {
  name: '9. Venn diagram',
  args: { filename: 'manifests/venn-manifest-1.json' },
};

export const Venn2: Story = {
  name: '10. Venn diagram 2',
  args: {
    filename: new URL('./local-venn-manifest-2.json', import.meta.url).href,
    manifestType: 'url',
  },
};

export const Venn3: Story = {
  name: '11. Venn diagram 3',
  args: {
    filename: new URL('./local-venn-manifest-3.json', import.meta.url).href,
    manifestType: 'url',
  },
};

// WITH THE AUTHOR'S SETTINGS (extensions.paracharts.settings)

/**
 * Tracking trends, with the author's palette: Warm. Choose another palette
 * in the Colors tab and reload: yours should stay.
 */
export const AuthorPalette: Story = {
  name: '12. Author palette: Warm (line)',
  args: { filename: local('line-multi-128-palette'), manifestType: 'url' },
};

/** The pastry chart, with the author's palette: Rainbow */
export const AuthorPalettePastry: Story = {
  name: '13. Author palette: Rainbow (pie)',
  args: { filename: local('pie-dark-matter-palette'), manifestType: 'url' },
};

/**
 * The Warm palette, starting in Dyslexia mode: the chart's font and spacing
 * should be the mode's when it loads
 */
export const AuthorDyslexiaMode: Story = {
  name: '14. Author starts in Dyslexia mode, Warm palette',
  args: { filename: local('line-multi-128-dyslexia'), manifestType: 'url' },
};

/** Starting in Minimal mode: thin lines, light text, popups on hover */
export const AuthorMinimalMode: Story = {
  name: '15. Author starts in Minimal mode',
  args: { filename: local('line-multi-261-minimal'), manifestType: 'url' },
};

/**
 * The Cold palette, with settings that should all be ignored: a misspelled
 * setting (color.colourPalette: rainbow), one that doesn't exist, hiding the
 * focus ring (which an author's manifest can't do), and a font that isn't a
 * plain value. The chart should look like the Cold palette and nothing else,
 * with the focus ring showing.
 */
export const AuthorInvalidSettings: Story = {
  name: '16. Author settings that should be ignored',
  args: { filename: local('line-multi-128-invalid'), manifestType: 'url' },
};
