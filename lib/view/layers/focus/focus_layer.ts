
import { PlotLayer } from '../layer';
import { FocusRing } from './focus_ring';

import { svg } from 'lit';
import { type ParaState } from '../../../state/parastate';

/**
 * Whether the focus box around the focused data point (or series) is drawn:
 * when something in the chart is focused, and the focus ring is on (or
 * low-vision mode is).
 */
export function isFocusBoxShown(paraState: ParaState): boolean {
  return paraState.chartInfo.shouldDrawFocusRing
    && (paraState.config.ui.isLowVisionModeEnabled || paraState.config.ui.isFocusRingEnabled);
}

/**
 * Whether the reader's keyboard position is inside the chart: on a data
 * point, a chord, a series or a sequence, anything but the chart's top
 * level. There the visited highlight (the color change or the halo, and the
 * other series dimmed) already shows where focus is, so Minimal mode hides
 * its focus outline around the whole chart (ParaView's `focus-inside`
 * class). `cursorType` is the navigation cursor's type; none yet means the
 * top level.
 */
export function isFocusInsideChart(cursorType: string | undefined): boolean {
  return cursorType !== undefined && cursorType !== 'top';
}

export class FocusLayer extends PlotLayer {

  protected _createId() {
    return super._createId('focus');
  }

  content() {
    const leaf = this._parent.dataLayer.focusLeaf;
    const ring = isFocusBoxShown(this.paraview.paraState)
      ? new FocusRing(this.paraview, leaf)
      : null;
    return svg`
      ${ring?.render()}
    `;
  }
}