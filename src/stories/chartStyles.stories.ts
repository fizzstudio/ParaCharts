// CHART STYLES: charts for testing the config cascade
// (lib/state/config_cascade.ts, _ignore/ai/claude/chart-style-dialog-plan.md):
// the Demos' manifests as they are, then copies with settings of their own
// in extensions.paracharts (in chart-styles/), to check that the reader's
// saved preferences beat the author's, that a mode the author starts in is
// applied, and that settings that aren't valid are ignored.
import { html } from 'lit';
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

/**
 * The author's style based on Minimal (style.basedOn): thin lines, light
 * text, popups on hover. The Style dropdown lists the author's style by
 * its name and basis; this one is named Minimal, a built-in style's name,
 * so it shows as "Author (Minimal)". Then Standard, Minimal, and As
 * authored.
 */
export const AuthorMinimalMode: Story = {
  name: '15. Author style based on Minimal',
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

/**
 * An author's style based on Minimal, with their own palette (Warm) and
 * font (Georgia) over Minimal's: Minimal's thin lines and halo, in Warm and
 * Georgia. The Style dropdown lists it as "Calm". Choosing Standard drops
 * the author's whole look (Warm and Georgia too); choosing Minimal gives
 * Minimal itself, without them; As authored ignores the reader's
 * preferences and modes for this page view.
 */
export const AuthorStyleOnMinimal: Story = {
  name: '22. Author style on Minimal, with Warm and Georgia',
  args: { filename: local('line-multi-128-calm'), manifestType: 'url' },
};

// CSS SETTINGS (lib/state/css_settings.ts): settings from the page's CSS,
// as custom properties named from each setting's path. Each story wraps the
// chart in a container that sets them, so they're inherited, as from a
// site's or an organization's style sheet. The CSS is written with
// `.SCOPE`, which becomes the story's own container class (`name`). A
// story's <style> applies to the whole page; Storybook shows one story at a
// time here, so they can't meet now, but the class keeps them apart if
// several are ever shown together (if Docs pages are turned on).

const withCss = (name: string, css: string, args: ChartProps) => {
  const scope = `css-settings-${name}`;
  return html`
    <style>${css.replaceAll('.SCOPE', `.${scope}`)}</style>
    <div class=${scope}>${Chart(args)}</div>
  `;
};

/**
 * Georgia, thick lines, and the Cold palette, all from CSS on a container.
 * The chart should show all three.
 */
export const CssOnContainer: Story = {
  name: '17. CSS: font, line width, palette (inherited)',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
  render: (args) => withCss('container', `
    .SCOPE {
      --para-chart-font-family: "Georgia";
      --para-type-line-line-width: 6px;
      --para-color-color-palette: cold;
    }`, args),
};

/**
 * The manifest beats CSS: CSS asks for Cold, the manifest (story 12's) for
 * Warm. The chart should be Warm, in Georgia (which only CSS sets).
 */
export const CssUnderManifest: Story = {
  name: '18. CSS under the manifest: Warm wins over CSS Cold',
  args: { filename: local('line-multi-128-palette'), manifestType: 'url' },
  render: (args) => withCss('under-manifest', `
    .SCOPE {
      --para-color-color-palette: cold;
      --para-chart-font-family: "Georgia";
    }`, args),
};

/**
 * Series colors and symbols from CSS: orange, green, and purple, with star,
 * diamond, and plus symbols. "Our colors" should be chosen in the Colors tab.
 */
export const CssSeries: Story = {
  name: '19. CSS: series colors and symbols',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
  render: (args) => withCss('series', `
    .SCOPE {
      --para-palette: "brand", "Our colors";
      --para-series-0-color: hsl(38, 96%, 58%), "orange";
      --para-series-1-color: hsl(82, 77%, 40%), "green";
      --para-series-2-color: hsl(273, 98%, 60%), "purple";
      --para-chart-is-draw-symbols: true;
      --para-series-0-symbol: "star", "outline";
      --para-series-1-symbol: "diamond", "outline";
      --para-series-2-symbol: "plus", "outline";
    }`, args),
};

/**
 * CSS for one chart type: line charts get a 20px font, and nothing else
 * does. The type is known only once the data loads, so this checks the
 * re-read after load. (The pie in story 5 shouldn't change.)
 */
export const CssByChartType: Story = {
  name: '20. CSS by chart type: line charts at 20px',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
  render: (args) => withCss('by-type', `
    .SCOPE para-chart[data-chart-type="line"] {
      --para-chart-font-size: 20px;
    }`, args),
};

/**
 * Values that should be ignored, each with a console warning naming the
 * property: a size in em, a theme that isn't a choice, a true-or-false
 * setting set to "yes", and hiding the focus ring. The chart should look
 * like the plain chart (story 3), with the focus ring showing.
 */
export const CssInvalid: Story = {
  name: '21. CSS that should be ignored (see the console)',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
  render: (args) => withCss('invalid', `
    .SCOPE {
      --para-chart-font-size: 2em;
      --para-color-theme-mode: purple;
      --para-chart-is-draw-symbols: yes;
      --para-ui-is-hide-system-focus-ring: true;
    }`, args),
};
