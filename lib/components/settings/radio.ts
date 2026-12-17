import { SettingControl, settingControlHostStyles } from '.';

import { ButtonDescriptor } from '../../ui';

import { customElement } from 'lit/decorators.js';
import { html, css, nothing } from 'lit';

export interface RadioSettingControlOptions {
  buttons: { [key: string]: ButtonDescriptor };
  layout?: 'horiz' | 'compress' | 'vert';
  wrap?: boolean;
  instanceID?: string;
}

@customElement('para-radio-setting-control')
export class RadioSettingControl extends SettingControl<'radio'> {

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
    const opts = this.info.options;
    return html`
      <fizz-radiogroup
        .buttons=${opts!.buttons}
        selected=${this._value}
        layout=${opts!.layout ?? nothing}
        ?wrap=${opts!.wrap}
        description=${this.description ?? nothing}
        @select=${(e: CustomEvent) => this._updateSetting(
          this.info.key, e.detail, this.info.instanceID)}
      >
        <span slot="legend">${this.label}</span>
      </fizz-radiogroup>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-radio-setting-control': RadioSettingControl;
  }
}
