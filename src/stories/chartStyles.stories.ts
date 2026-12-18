// CHART STYLES: charts for testing the config cascade
// (lib/state/config_cascade.ts, _ignore/ai/claude/chart-style-dialog-plan.md):
// the Demos' manifests as they are, then copies with settings of their own
// in extensions.paracharts (in chart-styles/), to check that the reader's
// saved preferences beat the author's, that a mode the author starts in is
// applied, and that settings that aren't valid are ignored.
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { Chart, type ChartProps } from './Chart';
// The theme color lab's contrast checks
import { wcagContrastRatio } from '../../lib/common/contrast';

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

// AN AUTHOR'S STYLE ON MINIMAL, WITH THEIR OWN SETTINGS (a manifest's
// style.basedOn and settings; after the CSS stories, in number order)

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

// THE SEAL (paraview.ts, caption.ts): the page's ordinary styles don't
// reach the chart's text or its caption area unless the author lets them
// in (chart.isPageStyled). Both stories put the chart in a container with
// loud page styles: dark red text on a pale yellow background, centered,
// italic, uppercase, underlined, letter-spaced, with a text shadow. A
// paragraph of ordinary page text in the same container shows those
// styles, to compare the chart and caption with. Under the container, in
// plain text, a readout says what the chart read for the setting and
// whether the chart and the caption box are sealed, updated twice a second.
const loudPage = `
    .SCOPE {
      color: darkred;
      background-color: lightyellow;
      text-align: center;
      font-style: italic;
      text-transform: uppercase;
      text-decoration: underline;
      letter-spacing: 0.2em;
      text-shadow: 1px 1px 2px orange;
      padding: 1em;
    }`;

// What the chart read, and the caption box's state, for the readout
interface ChartForReadout extends HTMLElement {
  api?: { getConfigSetting(path: string): unknown };
  captionBox?: HTMLElement;
}

// The readout's text: the CSS property as the container computes it, the
// setting as the chart has it, and whether the caption box is sealed
function captionReadout(container: Element): string {
  const chart = container.querySelector('para-chart') as ChartForReadout | null;
  const property = getComputedStyle(container)
    .getPropertyValue('--para-chart-is-page-styled').trim() || '(not set)';
  let setting = '(chart not ready)';
  // The reader's style choice ('author' unless they chose one), which can
  // drop the author's CSS look
  let style = '';
  try {
    setting = String(chart?.api?.getConfigSetting('chart.isPageStyled'));
    style = String(chart?.api?.getConfigSetting('chart.style'));
  } catch {
    // Not loaded yet
  }
  // Sealed unless the element has page-styled
  const sealed = (element?: Element | null) => !element ? '(not drawn yet)'
    : element.hasAttribute('page-styled') ? 'no' : 'yes';
  const view = chart?.shadowRoot?.querySelector('para-view');
  return `CSS --para-chart-is-page-styled: ${property} · `
    + `chart setting chart.isPageStyled: ${setting} · `
    + `chart sealed: ${sealed(view)} · caption sealed: ${sealed(chart?.captionBox)}`
    + (style ? ` · style chosen: ${style}` : '');
}

const withCaptionPage = (name: string, css: string, args: ChartProps) => {
  const scope = `css-settings-${name}`;
  // Refreshed twice a second while the story is shown. Lit calls this while
  // it builds the story, before the output is in the page, so it waits for
  // that, and stops once the output has been in the page and is gone (the
  // story closed)
  const watch = (output?: Element) => {
    if (!output) return;
    let shown = false;
    const tick = () => {
      if (output.isConnected) {
        shown = true;
        const container = output.previousElementSibling;
        // Only when it changes, so a selection in it isn't reset
        const text = container ? captionReadout(container) : '';
        if (text && output.textContent !== text) output.textContent = text;
      } else if (shown) {
        return;
      }
      setTimeout(tick, 500);
    };
    tick();
  };
  return html`
    <style>
      ${css.replaceAll('.SCOPE', `.${scope}`)}
      /* The readout, in plain text outside the loud container */
      .caption-readout {
        display: block;
        margin-top: 1em;
        font: 14px/1.4 system-ui, sans-serif;
        color: black;
      }
    </style>
    <div class=${scope}>
      <p>
        This paragraph is ordinary page text in the same container as the chart.
        It shows the page's styles: dark red on pale yellow, centered, italic,
        uppercase, underlined, letter-spaced, with an orange shadow.
        Compare the caption under the chart with it.
      </p>
      ${Chart(args)}
    </div>
    <output class="caption-readout" ${ref(watch)}>
      (reading…)
    </output>
  `;
};

/**
 * Sealed (the default). The chart's text (title, axis titles, tick labels,
 * direct labels) and the caption under the chart should look as they do on
 * a plain page: not italic, uppercase, underlined, letter-spaced, or
 * shadowed, unlike the paragraph above the chart. The caption is in the
 * chart's colors (gray text on the chart's background, not dark red on
 * yellow) and left-aligned. The same in the Captions tab with the Control
 * Panel open, and in dark mode with the chart's dark background. The
 * readout should say: not set · false · yes · yes.
 */
export const CaptionSealed: Story = {
  name: '23. Chart and caption sealed against the page\'s styles',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
  render: (args) => withCaptionPage('caption-sealed', loudPage, args),
};

/**
 * The same page, with the author letting the page's styles in
 * (--para-chart-is-page-styled). The chart's text and the caption should
 * now follow the page, like the paragraph above the chart: italic,
 * uppercase, and shadowed, and the caption also dark red and centered.
 * Fonts, sizes, weights, letter and word spacing, and line spacing stay
 * their own, from Text Options, so the page's letter spacing doesn't show.
 * The readout should say: true · true · no · no.
 */
export const CaptionPageStyled: Story = {
  name: '24. Chart and caption with the page\'s styles let in',
  args: { filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json' },
  render: (args) => withCaptionPage('caption-page-styled', `${loudPage}
    .SCOPE {
      --para-chart-is-page-styled: true;
    }`, args),
};

// THEME COLOR LAB: try theme colors for the Control Panel and dialogs live.
// The colors are the chart's own settings (controlPanel.themeColor,
// themeColorLight, themeContrastColor), given as the page's config, as an
// author would, so they're the author's and never saved as the reader's.
// Presets set all three; the pickers change one at a time. A table checks
// the contrast of the pairs the panel draws. Once the chart is ready, the
// lab opens the Control Panel and shows the chart in the author's style (a
// Standard basis) for this page view, without saving: a saved style choice
// would otherwise hide the
// theme (Minimal's plain tabs mute the panel's colors, and choosing Standard
// or Minimal drops the author's look, the page's config included).

// Each preset: the theme color, its light tint, and the contrast color (text
// on the theme color, such as the tab labels; controlPanel.themeContrastColor)
const THEME_PRESETS: { name: string; color: string; light: string; contrast: string }[] = [
  { name: 'Navy (now)', color: '#000080', light: '#c2e0ff', contrast: '#f8f8ff' },
  { name: 'Fizz purple (logo)', color: '#944bbb', light: '#ecdcf5', contrast: '#fbf8fd' },
  { name: 'Fizz violet (logo)', color: '#5a4785', light: '#e0dbee', contrast: '#f9f8fc' },
  { name: 'Deeper Fizz purple', color: '#6f358d', light: '#ead9f2', contrast: '#fbf8fd' },
  { name: 'Softer blue', color: '#295ca3', light: '#d3e2f7', contrast: '#f7f9fd' },
  { name: 'Indigo', color: '#343eb2', light: '#d9dbf6', contrast: '#f8f8fd' },
  { name: 'Teal', color: '#1f6f78', light: '#d2ecee', contrast: '#f6fbfb' },
  { name: 'Slate', color: '#3d4a5c', light: '#dde2e9', contrast: '#f8f9fb' },
];

// What the lab uses of a chart
interface LabChart {
  ready: Promise<void>;
  loaded: Promise<void> | null;
  isControlPanelOpen: boolean;
  paraState?: {
    updateConfig(change: (draft: { chart: { style: string } }) => void): void;
    preferences?: { withoutSaving(change: () => void): void } | null;
  };
}

// The checks: [what, foreground, background, minimum]
type ThemeColors = { color: string; light: string; contrast: string };
const themeChecks = (c: ThemeColors): [string, string, string, number][] => [
  ['White text on the theme color (OK buttons, selected tab)', '#ffffff', c.color, 4.5],
  ['Contrast color text on the theme color (tab labels)', c.contrast, c.color, 4.5],
  ['Theme color text on the light tint (hovered buttons)', c.color, c.light, 4.5],
  ['Light tint on a dark chart (the closed panel\'s toggle in dark mode)', c.light, '#0a0a0a', 3],
];

// The author's style for this page view, not saved: the page's settings
// (the lab's colors) on a Standard basis. Not 'standard' itself, which, like
// Minimal, drops the author's look, and the page's config with it. Done
// before every change of colors, since a reload of the manifest applies the
// reader's saved style choice again.
function useAuthorsStyle(chart: LabChart) {
  const state = chart.paraState;
  if (!state) return;
  const authors = () => state.updateConfig(draft => { draft.chart.style = 'author'; });
  if (state.preferences) state.preferences.withoutSaving(authors);
  else authors();
}

const themeLab = (args: ChartProps) => {
  const scope = 'theme-lab';
  let colors: ThemeColors = { ...THEME_PRESETS[0] };
  // Give the chart the colors, as the page's settings, and the checks to
  // the table
  const apply = (root: Element) => {
    const chart = root.querySelector('para-chart') as (HTMLElement & LabChart & { config: object }) | null;
    if (chart) {
      useAuthorsStyle(chart);
      chart.config = {
        ...args.config,
        'controlPanel.themeColor': colors.color,
        'controlPanel.themeColorLight': colors.light,
        'controlPanel.themeContrastColor': colors.contrast,
      };
    }
    for (const [key, value] of Object.entries(colors)) {
      const input = root.querySelector<HTMLInputElement>(`input[name="${key}"]`);
      if (input && input.value !== value) input.value = value;
    }
    const rows = themeChecks(colors).map(([what, fg, bg, min]) => {
      const ratio = wcagContrastRatio(fg, bg);
      return `<tr><th scope="row">${what}</th><td>${ratio.toFixed(2)}:1</td>`
        + `<td class=${ratio >= min ? 'pass' : 'fail'}>${ratio >= min ? 'passes' : 'fails'} ${min}:1</td></tr>`;
    });
    const body = root.querySelector('tbody');
    if (body) body.innerHTML = rows.join('');
  };
  const labOf = (event: Event) => (event.currentTarget as Element).closest(`.${scope}`)!;
  const choose = (event: Event, preset: typeof THEME_PRESETS[number]) => {
    colors = { color: preset.color, light: preset.light, contrast: preset.contrast };
    apply(labOf(event));
  };
  const pick = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    colors = { ...colors, [input.name]: input.value };
    apply(labOf(event));
  };
  // A readout, refreshed twice a second: the color the lab asked for, the
  // chart's setting, the color the chart's host actually has, any panel
  // color the reader saved (which wins over the page's), and the style
  // in effect
  const watchLab = (output?: Element) => {
    if (!output) return;
    let shown = false;
    const tick = () => {
      if (output.isConnected) {
        shown = true;
        const chart = output.closest(`.${scope}`)?.querySelector('para-chart') as
          (HTMLElement & { paraState?: { config: { controlPanel: { themeColor: string }; chart: { style: string } };
            styleInEffect?: string } }) | null;
        const figure = chart?.shadowRoot?.querySelector('figure');
        let saved = '(none)';
        try {
          const stored = JSON.parse(localStorage.getItem('paracharts:preferences:v1') ?? '{}');
          saved = stored.panelThemeColor ?? '(none)';
        } catch {
          // Storage unreadable
        }
        const text = `asked for: ${colors.color} · `
          + `setting controlPanel.themeColor: ${chart?.paraState?.config.controlPanel.themeColor ?? '(not ready)'} · `
          // The chart's own --theme-color, set on its figure (parachart.ts)
          + `chart uses --theme-color: ${figure ? getComputedStyle(figure).getPropertyValue('--theme-color').trim() || '(none)' : '(no chart)'} · `
          + `your saved panel color: ${saved} · `
          + `style: ${chart?.paraState?.config.chart.style ?? '?'} (in effect: ${chart?.paraState?.styleInEffect ?? '?'})`;
        // Only when it changes, so a selection in it isn't reset
        if (output.textContent !== text) output.textContent = text;
      } else if (shown) {
        return;
      }
      setTimeout(tick, 500);
    };
    tick();
  };
  // Once the lab is in the page (Lit calls this while it builds the story,
  // before then) and the chart is ready: the author's style (a Standard
  // basis) for this page view, not saved; the Control Panel open (the config's default-open setting opens
  // it too, unless a saved setting of the reader's says closed); then the
  // colors
  const start = (element?: Element) => {
    if (!element) return;
    const fill = async () => {
      if (!element.isConnected) {
        requestAnimationFrame(fill);
        return;
      }
      const chart = element.querySelector('para-chart') as (HTMLElement & LabChart) | null;
      // After the manifest has loaded: loading applies the reader's saved
      // preferences again, a saved style choice included
      await chart?.ready;
      await chart?.loaded;
      if (chart) chart.isControlPanelOpen = true;
      apply(element);
    };
    fill();
  };
  return html`
    <style>
      .${scope} {
        font: 14px/1.4 system-ui, sans-serif;
        display: grid;
        gap: 1em;
      }
      .${scope} .presets {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5em;
      }
      .${scope} .pickers {
        display: flex;
        flex-wrap: wrap;
        gap: 1.5em;
        border: none;
        padding: 0;
      }
      .${scope} .pickers label {
        display: flex;
        align-items: center;
        gap: 0.5em;
      }
      .${scope} table {
        border-collapse: collapse;
      }
      .${scope} th, .${scope} td {
        text-align: start;
        padding: 0.25em 0.75em 0.25em 0;
        font-weight: normal;
      }
      .${scope} .lab-readout {
        display: block;
      }
      .${scope} .pass {
        color: green;
      }
      .${scope} .fail {
        color: firebrick;
        font-weight: bold;
      }
    </style>
    <div class=${scope} ${ref(start)}>
      <!-- The chart first, so its Control Panel is in view; the controls under it -->
      <div class="chart-area">${Chart(args)}</div>
      <div class="presets" role="group" aria-label="Presets">
        ${THEME_PRESETS.map(preset => html`
          <button type="button" @click=${(event: Event) => choose(event, preset)}>${preset.name}</button>`)}
      </div>
      <fieldset class="pickers">
        <legend>Or pick each color</legend>
        <label><input type="color" name="color" @input=${pick}> Theme color</label>
        <label><input type="color" name="light" @input=${pick}> Light tint</label>
        <label><input type="color" name="contrast" @input=${pick}> Contrast color (text on the theme color)</label>
      </fieldset>
      <table>
        <caption>Contrast (WCAG)</caption>
        <tbody></tbody>
      </table>
      <output class="lab-readout" ${ref(watchLab)}>(reading…)</output>
    </div>
  `;
};

/**
 * Try theme colors for the Control Panel and dialogs: presets (navy, the
 * Fizz logo's purple and violet, and others), or pick each of the three
 * colors. The chart starts in the author's style, on a Standard basis (for
 * this page view only), with the
 * Control Panel open; open a gear's dialog to see its buttons, and try dark
 * mode (Colors tab) for the closed panel's toggle. The table checks each
 * pair's contrast. If the panel still doesn't change, a saved Control Panel
 * color of yours is winning (a reader's own colors beat the author's):
 * reset the Control Panel's colors in Advanced Settings.
 */
export const ThemeColorLab: Story = {
  name: '25. Theme color lab',
  args: {
    filename: 'manifests/autogen/line-multi/line-multi-manifest-128.json',
    config: { 'controlPanel.isControlPanelDefaultOpen': true },
  },
  render: (args) => themeLab(args),
};

// PAGE-ONLY SETTINGS (lib/state/page_only.ts): the downloaded voices'
// folders can be set only by the page itself, its config or code, not by a
// manifest or CSS (#1518, item 1)

/**
 * The manifest points both voice folders at a decoy runtime (the browser
 * tests' src/tests/fixtures/decoy-ort/), and the CSS points the runtime's
 * there too. Both should be ignored, with three warnings in the console (two
 * for the manifest, one for the CSS). Tick "Use downloaded voices" (Audio
 * tab, Voices): they should load and speak, from Storybook's own offer
 * (/voices/). Had either been obeyed, the voices would come from the decoy,
 * which the runtime check refuses, so they'd fail to load.
 */
export const VoiceFoldersIgnored: Story = {
  name: '26. Voice folders from a manifest and CSS are ignored (see the console)',
  args: { filename: local('line-multi-128-voice-folders'), manifestType: 'url' },
  render: (args) => withCss('voice-folders', `
    .SCOPE { --para-ui-voicing-downloaded-runtime-url: "/src/tests/fixtures/decoy-ort/"; }
  `, args),
};
