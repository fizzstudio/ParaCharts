// CHART STYLE EXPORT: a chart style (its name, basis, and settings, where it
// differs from its basis) as the Chart Style dialog exports it, and back:
// - a manifest snippet (styleSnippet()), the shape a manifest uses
//   (extensions.paracharts: style, with its name and basis, and settings),
//   so an author can paste it into a manifest, or a reader can import it as
//   one of their own styles (readStyleSnippet());
// - CSS (styleCss()), the same settings as --para-* custom properties, for
//   a page author to paste into their site's style sheet (css_settings.ts
//   reads them).
// Pure functions, so they can be unit-tested.

import { readAuthorSettings, type BaseStyle } from './config_cascade';
import { BASE_STYLE_NAMES } from './built_in_styles';
import { cssPropertyName, CSS_FORBIDDEN } from './css_settings';
import type { ConfigSetting } from '../config/config_types';

/** A chart style to export: its name, its basis, and where it differs from that */
export interface StyleDefinition {
  name: string;
  basis: BaseStyle;
  settings: Record<string, ConfigSetting>;
}

/** The exported manifest snippet */
export interface StyleSnippet {
  extensions: {
    paracharts: {
      style: { name: string; basedOn: BaseStyle };
      settings: Record<string, ConfigSetting>;
    };
  };
}

/** A style as a manifest snippet */
export function styleSnippet(style: StyleDefinition): StyleSnippet {
  return {
    extensions: {
      paracharts: {
        style: { name: style.name, basedOn: style.basis },
        settings: { ...style.settings },
      },
    },
  };
}

/**
 * A style from a manifest snippet (styleSnippet()'s shape), or from a whole
 * manifest, or from its extensions.paracharts alone, as a manifest's style
 * is read (readAuthorSettings()): unknown settings and values that aren't
 * strings, numbers, or booleans are dropped, and so are settings an
 * author's style can't set (hiding the focus ring, the style choice), and
 * per-chart settings (`isPerChart`: size, y-range, data columns), which
 * aren't a style's. Undefined if it holds no style: no style entry and no
 * settings.
 */
export function readStyleSnippet(
  input: unknown, isPerChart: (path: string) => boolean,
): StyleDefinition | undefined {
  if (!isObject(input)) return undefined;
  const extension = isObject(input.extensions) && isObject(input.extensions.paracharts)
    ? input.extensions.paracharts
    : isObject(input.paracharts) ? input.paracharts
    : input;
  const { style } = readAuthorSettings(extension, isPerChart);
  if (!style) return undefined;
  const settings = { ...style.settings } as Record<string, ConfigSetting>;
  delete settings['chart.styleBasis'];
  return { name: style.name, basis: style.basedOn, settings };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A value as CSS: a number or a boolean as it is; a string as it is where
// it's a single word, number, or color ("minimal", "1.5", "#336699"), else
// quoted, with whichever quote mark it doesn't hold, since the reader
// takes off one pair of quotes and nothing more (css_settings.ts)
function cssValue(value: ConfigSetting): string {
  if (typeof value !== 'string') return String(value);
  if (/^[\w#.%-]+$/.test(value)) return value;
  return value.includes('"') ? `'${value}'` : `"${value}"`;
}

/**
 * A style as CSS: a rule for the chart element (para-chart) setting each
 * of its settings as its custom property, its basis first
 * (--para-chart-style-basis) where it isn't Standard, under a comment
 * naming it. Settings CSS can't set (CSS_FORBIDDEN) are left out.
 */
export function styleCss(style: StyleDefinition): string {
  const lines = Object.entries(style.settings)
    .filter(([path]) => !CSS_FORBIDDEN.includes(path))
    .map(([path, value]) => `  ${cssPropertyName(path)}: ${cssValue(value)};`);
  if (style.basis !== 'standard') lines.unshift(`  ${cssPropertyName('chart.styleBasis')}: ${style.basis};`);
  const name = style.name ? `${style.name}, ` : '';
  // The name in a comment: a "*/" in it would end the comment early
  const comment = `/* ParaCharts chart style: ${name}based on ${BASE_STYLE_NAMES[style.basis]} */`
    .replace(/\*\/(?!$)/g, '* /');
  return `${comment}\npara-chart {\n${lines.join('\n')}\n}\n`;
}

/** A file name for a style's export: its name in lowercase words joined by hyphens */
export function styleFileName(style: StyleDefinition): string {
  const slug = style.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'chart-style'}.paracharts-style.json`;
}
