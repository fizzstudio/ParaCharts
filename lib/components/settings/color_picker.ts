import { SettingControl, settingControlHostStyles } from '.';

import { customElement } from 'lit/decorators.js';
import { html, css, nothing } from 'lit';

export interface ColorPickerSettingControlOptions {
  instanceID?: string;
}

@customElement('para-color-picker-setting-control')
export class ColorPickerSettingControl extends SettingControl<'colorPicker'> {

  static styles = [
    settingControlHostStyles,
    css`
      span {
        display: inline-block;
      }
      /* ::first-letter only applies to block containers */
      span::first-letter {
        text-transform: uppercase;
      }
    `
  ];

  protected content() {
    return html`
      <label>
        <input
          type="color"
          aria-description=${this.description ?? nothing}
          id="color-${this.info.instanceID ?? ''}"
          .value=${this.value}
          @change=${(e: Event) => {
            this._updateSetting(
              this.info.key, (e.target as HTMLInputElement).value, this.info.instanceID);
          }}
        >
        <span>${this.label}</span>
      </label>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-color-picker-setting-control': ColorPickerSettingControl;
  }
}
