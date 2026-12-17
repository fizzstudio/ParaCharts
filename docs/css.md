# Styling with CSS

You can set a chart's settings in CSS, the same way you style the rest of your site. You don't need a manifest or any JavaScript: put a data table inside a `<para-chart>` element, and add a few lines of CSS.

## A chart from a table

```html
<para-chart type="line">
  <table>
    <tr>
      <th data-type="date" data-independent="true">Year</th>
      <th data-type="number">Visitors (thousands)</th>
    </tr>
    <tr><td>2022</td><td>371</td></tr>
    <tr><td>2023</td><td>445</td></tr>
    <tr><td>2024</td><td>489</td></tr>
  </table>
</para-chart>
```

The page also needs the ParaCharts script; see [Custom Elements](customElements.md).

Then style it in your style sheet:

```css
para-chart {
  --para-chart-font-family: "Georgia";
  --para-chart-font-size: 16px;
  --para-color-color-palette: warm;
}
```

## Property names

Every setting has one CSS custom property. Its name is the setting's path, with `--para-` in front, the dots turned into dashes, and each capital letter turned into a dash and a lowercase letter:

| Setting | CSS property |
|---|---|
| `chart.fontFamily` | `--para-chart-font-family` |
| `chart.fontSize` | `--para-chart-font-size` |
| `color.colorPalette` | `--para-color-color-palette` |
| `type.line.lineWidth` | `--para-type-line-line-width` |

The [Configuration](config.md) pages list every setting, with its CSS property under its path.

## Values

- **Numbers:** a plain number or a number in pixels: `14` or `14px`. Other units (`em`, `%`) aren't used.
- **On or off:** `true` or `false`.
- **A choice from a list:** one of the values listed in the setting's Type column, such as `warm` for the palette. Quotes are optional.
- **Text:** as written, in quotes or not. Any font name works for the fonts, not just the ones in the Control Panel's list.

A value that isn't valid for its setting is left out, and the browser's console shows a warning naming the property and what's wrong.

You can also see this without the console: in the chart's Control Panel, open the Controls tab, then Preferences. Under **Settings from CSS**, it lists each setting the chart read from your CSS, and marks the ones set elsewhere too (by the chart's manifest, or changed in the Control Panel). Then it lists the ones it ignored, and why. The section only appears when the page's CSS sets something. A misspelled property name can't be caught, so it's simply not used: check the name against the Configuration pages.

## It's real CSS

The chart reads the settings from its own computed style, so everything CSS does works here:

- **Selectors.** `para-chart.report { … }` styles only the charts with the `report` class; `#sales { … }` only the chart with that id.
- **Inheritance.** A property set on a container reaches every chart inside it, so `body { … }` styles every chart on the page.
- **Inline style.** `<para-chart style="--para-chart-font-size: 18px">` styles one chart.
- **Style sheets from other sites.** An organization can host one style sheet for its charts, and every site links to it with `<link rel="stylesheet">`. It doesn't need to be on the same site as the page.
- **Media queries.** `@media print { para-chart { … } }` works. Settings are read when the page loads, so a media query that changes later (switching the system to dark mode, say) takes effect on the next load.

### Styling one chart type

Once a chart's data has loaded, the chart marks its type with a `data-chart-type` attribute, so CSS can style each type differently:

```css
para-chart[data-chart-type="line"] {
  --para-type-line-line-width: 5px;
}
```

The type names are the ones in the Type column on the [Custom Elements](customElements.md) page (`line`, `column`, `bar`, `pie`, and so on). In ParaCharts, `bar` is horizontal bars and `column` is vertical ones.

## Series colors and symbols

Give each series a color, and name the set of colors as a palette. The colors become a palette the reader can see (and change) in the Control Panel:

```css
para-chart {
  --para-palette: "brand", "Our colors";
  --para-series-0-color: hsl(38, 96%, 45%), "orange";
  --para-series-1-color: hsl(273, 70%, 50%), "purple";
}
```

- `--para-palette` is the palette's key, then its name as the Control Panel shows it.
- `--para-series-N-color` is a color for series N, counting from 0, then a name for the color.

Symbols for each series work the same way: a shape, then its fill.

```css
para-chart {
  --para-chart-is-draw-symbols: true;
  --para-series-0-symbol: "star", "outline";
  --para-series-1-symbol: "diamond", "solid";
}
```

The shapes are `circle`, `square`, `triangle_up`, `triangle_down`, `diamond`, `plus`, `star`, and `x`; the fills are `outline`, `solid`, and `empty`. The fill is optional: a shape alone is drawn in outline. A symbol with a shape or fill not on these lists is left out, with a warning in the console, and that series gets the default symbol.

### The Control Panel's icon

The licensed edition's Control Panel toggle shows a circle-i. To put your own icon there, such as your logo, set `--control-panel-icon` to an image:

```css
para-chart {
  --control-panel-icon: url("/images/our-logo.svg");
}
```

This and the series colors and symbols are the only properties here that aren't settings. It's CSS only, so only your page can set it, never a chart's data. The free edition always shows the Fizz Studio logo.

### The chart and its caption keep their own look

Your page's ordinary styles don't reach the chart's text or its caption area (the caption and the exploration bar under the chart, or in the Control Panel's Captions tab). Their text color, alignment, italics, capitals, shadows, and other text styles are the chart's own, and the caption takes the chart's colors, so it reads as part of the chart in light and dark themes. Fonts, sizes, and spacing come from their own settings (Text Options), which you can set like any other: `--para-chart-font-family` and `--para-control-panel-caption-font-family`, for example.

To let your page's styles in instead, as ordinary page content would get them, turn on `chart.isPageStyled`:

```css
para-chart {
  --para-chart-is-page-styled: true;
}
```

## What wins

CSS is the lowest of the author's settings:

1. **CSS** (every style sheet and inline style, in CSS's own order)
2. **The chart's manifest**, if it has one, beats CSS
3. **The page's `config` attribute** beats both

Readers come last, and win: what a reader chooses in the Control Panel (a palette, a larger font, low vision mode) beats every author setting, CSS included. So if a chart doesn't show your CSS, check whether its manifest sets the same setting, or whether you chose something else in the Control Panel while testing (Reset all in the Control Panel goes back to the author's settings).

One setting can't be set from CSS, a manifest, or the page's `config`: hiding the focus ring (`ui.isHideSystemFocusRing`), since keyboard users need it to see where they are. Only the reader can hide it, or Minimal, whose visited highlight shows focus instead. A style based on Minimal hides it only while the other series are dimmed on a visit and the visited highlight stands out from the background at 3:1 or more; if your style turns either off, the ring shows.

### Readers' changes to your style

When a reader changes a setting your style sets, ParaCharts saves it as their change to your style, under the style's name, and applies it on every chart with that style on your site. A style set by CSS or the page's `config` has no name, so all the unnamed styles on a site count as one style: a change a reader makes on one chart applies on every other chart whose style sets the same setting. That suits a site-wide style sheet. If charts on one site have different looks that should be kept apart, give each style a name in the chart's manifest, in `extensions.paracharts.style.name`.

## Checking what a chart read

`chart.api.getCustomProperties()` returns the settings a chart reads from CSS right now, by setting path. The demo at `src/demo/custom-props/` shows it under each chart.
