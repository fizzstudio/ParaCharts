import { SettingControl, settingControlHostStyles } from '.';

import { customElement } from 'lit/decorators.js';
import { html, css, nothing } from 'lit';

export interface CheckboxSettingControlOptions {
  instanceID?: string;
  /** Show the checkbox disabled, when another setting makes it irrelevant */
  disabled?: boolean;
  /** No visible label; the label names it by aria-label (where headings
   * around it show what it is, as in Text Options) */
  hideLabel?: boolean;
}

@customElement('para-checkbox-setting-control')
export class CheckboxSettingControl extends SettingControl<'checkbox'> {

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
      /* No browser-default start margin (4px in Chrome), so checkboxes line
         up with the controls above and below */
      input[type="checkbox"] {
        margin-inline-start: 0;
      }
    `
  ];

  protected updated(_changedProps: Map<string, unknown>) {
    if (!this.info) return;
    const id = `checkbox-${this.info.instanceID ?? ''}`;
    const input = this.renderRoot?.querySelector(`#${id}`) as HTMLInputElement | null;
    const desired = !!this.value;
    if (input && input.checked !== desired) {
      input.checked = desired;
    }
  }

  protected content() {
    const id = `checkbox-${this.info.instanceID ?? ''}`
    return html`
      <label>
        <input
          type="checkbox"
          id="${id}"
          aria-label=${this.info.options?.hideLabel ? this.label : nothing}
          aria-description=${this.description ?? nothing}
          .checked=${!!this._value}
          ?disabled=${this.info.options?.disabled}
          @change=${(e: Event) => {
            this._updateSetting(
              this.info.key, (e.target as HTMLInputElement).checked, this.info.instanceID);
          }}
        >
        ${this.info.options?.hideLabel ? '' : html`<span>${this.label}</span>`}
      </label>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-checkbox-setting-control': CheckboxSettingControl;
  }
}
