import { svg, nothing } from "lit";
import { classMap } from "lit/directives/class-map.js";
import { ref } from "lit/directives/ref.js";
import { styleMap } from "lit/directives/style-map.js";
import { ViewContext } from "../view_context";
import { PathOptions, PathShape } from "./path";
import { fixed, Vec2 } from "../../common";

export interface ArrowOptions extends PathOptions {
    doubleArrowed?: boolean;
    arrowHeadScale?: number;
    endCap?: boolean;
}
export class ArrowShape extends PathShape {
    constructor(paraview: ViewContext, public options: ArrowOptions) {
        super(paraview, options);
    }


    defaultArrowheadLength = 15;
    defaultPointGap = 20;

    arrowPath(point1: Vec2, point2: Vec2): string {
        const angle = this.angle(point1, point2);
        const leftArrowAngle = angle + (4 * Math.PI / 5);
        const rightArrowAngle = angle - (4 * Math.PI / 5);
        const inverseAngle = angle + Math.PI;
        const cosIA = Math.cos(inverseAngle);
        const sinIA = Math.sin(inverseAngle);
        const cosRA = Math.cos(rightArrowAngle);
        const sinRA = Math.sin(rightArrowAngle);
        const cosLA = Math.cos(leftArrowAngle);
        const sinLA = Math.sin(leftArrowAngle);
        const leftArrowXPos = point2.x + (cosIA * this.defaultPointGap) + (cosLA * this.defaultArrowheadLength);
        const leftArrowYPos = point2.y - (sinIA * this.defaultPointGap) - (sinLA * this.defaultArrowheadLength);
        const rightArrowXPos = point2.x + (cosIA * this.defaultPointGap) + (cosRA * this.defaultArrowheadLength);
        const rightArrowYPos = point2.y - (sinIA * this.defaultPointGap) - (sinRA * this.defaultArrowheadLength);
        const arrowTipXPos = point2.x + (cosIA * this.defaultPointGap);
        const arrowTipYPos = point2.y - (sinIA * this.defaultPointGap);
        if (this.options.endCap) {
            const leftEndCapAngle = angle + (Math.PI / 2);
            const rightEndCapAngle = angle - (Math.PI / 2);
            const cosLEC = Math.cos(leftEndCapAngle);
            const sinLEC = Math.sin(leftEndCapAngle);
            const cosREC = Math.cos(rightEndCapAngle);
            const sinREC = Math.sin(rightEndCapAngle);
            const leftEndCapXPos = point2.x + (cosIA * this.defaultPointGap) + (cosLEC * this.defaultArrowheadLength);
            const leftEndCapYPos = point2.y - (sinIA * this.defaultPointGap) - (sinLEC * this.defaultArrowheadLength);
            const rightEndCapXPos = point2.x + (cosIA * this.defaultPointGap) + (cosREC * this.defaultArrowheadLength);
            const rightEndCapYPos = point2.y - (sinIA * this.defaultPointGap) - (sinREC * this.defaultArrowheadLength);
            return `M${leftArrowXPos},${leftArrowYPos}L${arrowTipXPos},${arrowTipYPos}L${leftEndCapXPos},${leftEndCapYPos}L${rightEndCapXPos},${rightEndCapYPos}L${arrowTipXPos},${arrowTipYPos}L${rightArrowXPos},${rightArrowYPos}`;
        }
        return `M${leftArrowXPos},${leftArrowYPos}L${arrowTipXPos},${arrowTipYPos}L${rightArrowXPos},${rightArrowYPos}`;
    }
    get firstArrowPath(): string {
        const relPoints = this._points.map(p => p.add(this._loc));
        return this.arrowPath(relPoints[0], relPoints[1])
    }

    get secondArrowPath(): string {
        const relPoints = this._points.map(p => p.add(this._loc));
        return this.arrowPath(relPoints[1], relPoints[0])
    }

    angle(point1: Vec2, point2: Vec2) {
        const slope = (point2.x - point1.x) !== 0
            ? (point1.y - point2.y) / (point2.x - point1.x)
            : point1.y < point2.y ? Infinity : -1 * Infinity;
        return point1.x < point2.x ? Math.atan(slope) : Math.atan(slope) + Math.PI;
    }

    protected get _pathD() {
        const angle = this.angle(this._points[0], this._points[1]);
        let inverseAngle = angle + Math.PI;
        if (!this.pathStored) {
            const relPoints = this._points.map(p => p.add(this._loc));
            let d = fixed`M${relPoints[0].x + (Math.cos(angle) * this.defaultPointGap)},${relPoints[0].y - (Math.sin(angle) * this.defaultPointGap)}`;
            relPoints.slice(1).forEach(p => {
                d += fixed`L${p.x + (Math.cos(inverseAngle) * this.defaultPointGap)},${p.y - (Math.sin(inverseAngle) * this.defaultPointGap)}`;
            });
            this.pathStored = d;
        }
        return this.pathStored;
    }

    render() {
        return svg`
        <g 
            ${this._ref ? ref(this._ref) : undefined}
            id=${this._id || nothing}
            style=${Object.keys(this._styleInfo).length ? styleMap(this._styleInfo) : nothing}
            class=${Object.keys(this._classInfo).length ? classMap(this._classInfo) : nothing}
            role=${this._role || nothing}
            clip-path=${this._options.isClip ? 'url(#clip-path)' : nothing}
            @pointerenter=${this.options.pointerEnter ?? nothing}
            @pointerleave=${this.options.pointerLeave ?? nothing}
            @pointermove=${this.options.pointerMove ?? nothing}
            @click=${this.options.click ?? nothing}
            >
          <path
            d=${this._pathD}
          ></path>
          <path
            d=${this.firstArrowPath}
          ></path>
          <path
            d=${this.options.doubleArrowed ? this.secondArrowPath : ''}
          ></path>
        </g>
        `;

    }
}