import { SettingControl } from '.';

import { customElement } from 'lit/decorators.js';
import { html, css } from 'lit';

import { Dropdown } from '../../ui';
import '../../ui';

export interface DropdownSettingControlOptions {
  /** Visible dropdown options; used as setting values if `values` not given. */
  options: string[];
  /** Optional setting values. */
  values?: Array<string | number>;
  instanceID?: string;
  /** Show the dropdown disabled, when another setting overrides it */
  disabled?: boolean;
  /** No visible label; the label names it by aria-label (where headings
   * around it show what it is, as in Text Options) */
  hideLabel?: boolean;
}

@customElement('para-dropdown-setting-control')
export class DropdownSettingControl extends SettingControl<'dropdown'> {

  private values!: Array<string | number>;

  static styles = [
    //styles,
    css`
      fizz-dropdown {
        --first-letter-text-transform: capitalize;
      }
    `
  ];

  connectedCallback() {
    super.connectedCallback();
    this.values = this.info.options!.values ?? this.info.options!.options;
  }

  protected content() {
    return html`
      <fizz-dropdown
        label=${this.label}
        .options=${this.info.options!.options}
        selected=${this.values.indexOf(this._value)}
        ?disabled=${this.info.options?.disabled}
        ?hidelabel=${this.info.options?.hideLabel}
        @select=${(e: CustomEvent) => {
          const idx = (e.target as Dropdown).selectedIndex;
          this._updateSetting(this.info.key, this.values[idx], this.info.instanceID);
        }}
      ></fizz-dropdown>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-dropdown-setting-control': DropdownSettingControl;
  }
}
