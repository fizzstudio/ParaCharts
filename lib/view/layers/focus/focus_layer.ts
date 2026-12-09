
import { PlotLayer } from '../layer';
import { FocusRing } from './focus_ring';

import { svg } from 'lit';
import { type ParaState } from '../../../state/parastate';

/**
 * Whether the focus box around the focused data point (or series) is drawn:
 * when something in the chart is focused, and the focus ring is on (or
 * low-vision mode is). ParaView also uses it, to hide the chart's own focus
 * ring in Minimal mode while this one shows.
 */
export function isFocusBoxShown(paraState: ParaState): boolean {
  return paraState.chartInfo.shouldDrawFocusRing
    && (paraState.config.ui.isLowVisionModeEnabled || paraState.config.ui.isFocusRingEnabled);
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