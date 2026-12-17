import { SettingControl, settingControlHostStyles } from '.';

import { Slider } from '../../ui';

import { customElement } from 'lit/decorators.js';
import { html, nothing, css } from 'lit';
import { ref, createRef } from 'lit/directives/ref.js';
import { styleMap } from 'lit/directives/style-map.js';
import { strToId } from '@fizz/chartsignal-internal';

export interface SliderSettingControlOptions {
  min?: number;
  max?: number;
  step?: number;
  lowBound?: number;
  highBound?: number;
  percent?: boolean;
  showValue?: boolean;
  compact?: boolean;
  width?: string;
  /** The track fills the control's width (with compact, in the settings dialogs) */
  fullWidth?: boolean;
  /** Shown but not usable, when the setting has no effect for now */
  disabled?: boolean;
  /** No visible label; the label names it by aria-label (where headings
   * around it show what it is, as in Text Options) */
  hideLabel?: boolean;
  /** A unit shown after the value, e.g. 'px' */
  unit?: string;
  instanceID?: string;
}

@customElement('para-slider-setting-control')
export class SliderSettingControl extends SettingControl<'slider'> {

  static styles = [
    settingControlHostStyles,
    css`
      fizz-slider {
        --first-letter-text-transform: capitalize;
      }
      /* fizz-slider sizes its track from --width, which inherits into its
         shadow DOM; display: block lets the slider fill this control. The
         container must stretch this control too (the dialogs do). */
      fizz-slider.full-width {
        display: block;
        --width: 100%;
      }
    `
  ];

  protected content() {
    const opts = this.info.options;
    const sliderRef = createRef<Slider>();
    const styles = opts?.width
      ? {
        '--width': opts.width
      }
      : {};
    return html`
      <fizz-slider
        ${ref(sliderRef)}
        style=${styleMap(styles)}
        class=${opts?.fullWidth ? 'full-width' : nothing}
        label=${this.label}
        key=${strToId(this.info.key)}
        value=${this._value}
        min=${opts?.min ?? nothing}
        max=${opts?.max ?? nothing}
        step=${opts?.step ?? nothing}
        lowbound=${opts?.lowBound ?? nothing}
        highbound=${opts?.highBound ?? nothing}
        unit=${opts?.unit ?? nothing}
        ?percent=${opts?.percent}
        ?showvalue=${opts?.showValue}
        ?compact=${opts?.compact}
        ?disabled=${opts?.disabled}
        ?hidelabel=${opts?.hideLabel}
        description=${this.description ?? nothing}
        @update=${(e: CustomEvent) => this._updateSetting(
          this.info.key, e.detail, this.info.instanceID)}
      ></fizz-slider>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-slider-setting-control': SliderSettingControl;
  }
}
