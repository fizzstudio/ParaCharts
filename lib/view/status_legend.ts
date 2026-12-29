// THE LEGEND'S KEY TO ESTIMATED AND PROJECTED VALUES (common/point_status.ts):
// a second group in the chart's legend (legend.ts), after its series. It has
// only the statuses that the chart's values have. Ordinary values aren't in
// it, as they aren't in descriptions.
//
// A swatch is a small bar, or a short piece of a line, drawn as the chart
// draws them (sketch/uncertain_bar.ts and uncertain_line.ts), so it matches in
// every style and mode. The series' swatches are too small to show hatching or
// dashes.

import { nothing, svg } from 'lit';
import { classMap } from 'lit/directives/class-map.js';
import type { UncertainStatus } from '../common/point_status';
import { fixed } from '../common/utils';
import type { CardinalDirection } from '../config/config_types';
import { View } from './base_view';
import type { LegendItemsWithPosition } from './legend';
import { sketchHalfLine, sketchHatch, sketchRect } from './sketch/sketch';
import { renderSketch } from './sketch/sketch_paths';
import { uncertainBar } from './sketch/uncertain_bar';
import { uncertainLine } from './sketch/uncertain_line';
import type { ViewContext } from './view_context';

// In pixels. Not much bigger than the series' swatches, but enough to show
// hatching and a few dashes.
const BAR = { width: 22, height: 14 };
const LINE = { width: 36, height: 14 };
// Low vision mode's outlines are heavier, and its text is bigger
const LOW_VISION_SCALE = 1.4;
// Thicker lines, as in low vision mode, are drawn this wide, in pixels, and the
// swatch is longer, so that it has room for a few dashes
const MOST_LINE_WIDTH = 8;
const LENGTH_PER_WIDTH = 8;
const TACTILE_SCALE = 3;

export type StatusSwatchKind = 'bar' | 'line';

export interface StatusLegendItem {
  status: UncertainStatus;
  label: string;
  /** What the chart shows its values as */
  kind: StatusSwatchKind;
  /** The color of the chart's only series. Left out if there are several colors, since a status applies to them all. */
  colorIndex?: number;
}

/** A chart's legends with its statuses in the first, or in one of their own if it has none */
export function withStatuses(legends: LegendItemsWithPosition[], statuses: StatusLegendItem[], position: CardinalDirection): LegendItemsWithPosition[] {
  if (!statuses.length) return legends;
  const [first = { items: [], position }, ...others] = legends;
  return [{ ...first, statuses }, ...others];
}

/**
 * Where the statuses' top goes when the series' items are next to their data:
 * below them all, or above if there's no room.
 */
export function clearOfItems(items: { top: number; bottom: number }, height: number, room: number, gap: number): number {
  const [below, above] = [items.bottom + gap, items.top - gap - height];
  return below + height > room && above >= 0 ? above : below;
}

export class StatusSwatch extends View {

  constructor(paraview: ViewContext, protected _item: StatusLegendItem) {
    super(paraview);
    const { width, height } = _item.kind === 'bar' ? BAR
      : { ...LINE, width: Math.max(LINE.width, this._lineWidth * LENGTH_PER_WIDTH) };
    const scale = this._config.chart.isTactileEnabled ? TACTILE_SCALE
      : this._config.ui.isLowVisionModeEnabled && _item.kind === 'bar' ? LOW_VISION_SCALE : 1;
    this.setSize(width * scale, height * scale);
  }

  protected get _config() {
    return this.paraview.paraState.config;
  }

  protected get _lineWidth(): number {
    const { lineWidth, lowVisionLineWidth } = this._config.type.line;
    return Math.min(MOST_LINE_WIDTH, this._config.ui.isLowVisionModeEnabled ? lowVisionLineWidth : lineWidth);
  }

  protected get _seriesColor(): number | undefined {
    const { colorIndex } = this._item;
    return colorIndex === undefined ? undefined : colorIndex % this.paraview.paraState.colors.numSeriesColors;
  }

  // The same as Bar's (bar_plot_view.ts), whose classes and CSS it shares
  protected _bar() {
    const { status } = this._item;
    const { colors } = this.paraview.paraState;
    const { isPattern } = colors.palette;
    const { style, outline, edgeUnder, isRuled } = uncertainBar(this._config, status);
    const classes = {
      bar: true,
      uncertain: true,
      dashed: outline === 'dashed',
      dotted: outline === 'dotted' || (status === 'projected' && !!isPattern),
      ruled: isRuled,
      'bold-outline': this._config.ui.isLowVisionModeEnabled,
    };
    const rect = (fill: string) => svg`<rect width=${this.width} height=${this.height} fill=${fill}></rect>`;
    const color = this._seriesColor;
    if (isPattern) {
      return { classes, content: svg`${rect('white')}${color === undefined ? '' : rect(colors.patternFill(color))}` };
    }
    const place = { x: 0, y: 0, width: this.width, height: this.height };
    const hatchColor = isRuled ? 0 : color;
    return { classes, content: svg`<g class="sketch">${isRuled ? rect('none') : ''}${renderSketch({
      hatch: sketchHatch(place, style, status, hatchColor, true),
      outline: sketchRect(place, style, status, { side: 'top', under: edgeUnder }),
    }, false)}</g>` };
  }

  // In two halves, as the line between two points is (line_plot_view.ts)
  protected _line() {
    const y = this.height / 2;
    const [start, middle, end] = [0, this.width / 2, this.width].map(x => ({ x, y }));
    const halves = ([['first', start, middle], ['second', middle, end]] as const).map(([half, from, to]) => {
      const { style, stroke } = uncertainLine(this._config, this._lineWidth, to.x - from.x, this._item.status, half);
      return svg`
        <path
          fill="none"
          d=${style ? sketchHalfLine(from, to, half, style, this._item.status) : fixed`M${from.x},${from.y}L${to.x},${to.y}`}
          stroke-width=${stroke.width ?? this._lineWidth}
          stroke-dasharray=${stroke.dashes?.map(size => fixed`${size}`).join(' ') ?? nothing}
          stroke-dashoffset=${stroke.dashOffset === undefined ? nothing : fixed`${stroke.dashOffset}`}
          stroke-linecap="round"
        ></path>`;
    });
    return { classes: {}, content: halves };
  }

  render() {
    const { classes, content } = this._item.kind === 'bar' ? this._bar() : this._line();
    const color = this._seriesColor;
    return svg`
      <g
        class=${classMap({ 'status-swatch': true, ...classes, ...color === undefined ? {} : { [`series-${color}`]: true } })}
        transform=${fixed`translate(${this._x},${this._y})`}
      >${content}</g>
    `;
  }

}
