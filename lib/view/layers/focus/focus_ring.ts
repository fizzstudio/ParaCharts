import { type ViewContext } from '../../view_context';
import { View, Container } from '../../base_view';
import { RectShape } from '../../shape/rect';

import { type TemplateResult, svg } from 'lit';

const strokeWidthOuter = 4;
const strokeWidthInner = 2;

export class FocusRing extends Container(View) {

  constructor(paraview: ViewContext, focusView: View) {
    super(paraview);
    const gap = paraview.paraState.config.ui.focusRingGap;
    // The halo and inner line colors are settings, set with pickers in the
    // Low Vision dialog. One halo color for every ring.
    const haloColor = paraview.paraState.config.ui.focusRingHaloColor;
    const innerColor = paraview.paraState.config.ui.focusRingInnerColor;
    let shape = focusView.focusRingShape();
    if (shape) {
      // `shape` may have been the child of a previous focus ring
      shape.remove();
      shape.stroke = haloColor;
      shape.strokeWidth = strokeWidthOuter;
      shape.fill = 'none';
      this.append(shape);
      const inner = shape.clone();
      inner.stroke = innerColor;
      inner.strokeWidth = strokeWidthInner;
      inner.fill = 'none';
      this.append(inner);
    } else {
      const bbox = focusView.focusRingBbox() ?? focusView.outerBbox;
      const x = bbox.left - strokeWidthOuter/2 - gap;
      const y = bbox.top - strokeWidthOuter/2 - gap;
      const width = bbox.width + strokeWidthOuter + gap*2;
      const height = bbox.height + strokeWidthOuter + gap*2;
      this.append(new RectShape(paraview, {
        x,
        y,
        width,
        height,
        stroke: haloColor,
        strokeWidth: strokeWidthOuter,
        fill: 'none'
      }));
      this.append(new RectShape(paraview, {
        x,
        y,
        width,
        height,
        stroke: innerColor,
        strokeWidth: strokeWidthInner,
        fill: 'none'
      }));
    }
  }

}