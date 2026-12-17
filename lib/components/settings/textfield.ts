
import { SettingControl, settingControlHostStyles } from '.';

import { customElement } from 'lit/decorators.js';
import { html, css, nothing } from 'lit';

export interface TextfieldSettingControlOptions {
  inputType: 'number' | 'text' | 'color';
  min?: number;
  max?: number;
  /** The number input's step (default 1) */
  step?: number;
  size?: number;
  instanceID?: string;
  /** The label above the input (default: before it) */
  stacked?: boolean;
  /**
   * The input's accessible name, when the visible label is a short form of
   * it (e.g. "Top" for "top padding"). It should contain the visible label,
   * so speech users can say what they see.
   */
  ariaLabel?: string;
}

@customElement('para-textfield-setting-control')
export class TextfieldSettingControl extends SettingControl<'textfield'> {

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
      /* A text or number input's width: capped at 60px unless a page sets
         --textfield-max-width, and set by --textfield-width (default: from
         its size attribute). A class, not an inline style, so a component
         using these controls can size them (the Chart tab's size and y-axis
         fields) */
      input.sized {
        width: var(--textfield-width, auto);
        max-width: var(--textfield-max-width, 60px);
      }
      /* The stacked option: the label centered above its input */
      label.stacked {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        gap: 0.15rem;
      }
    `
  ];

  protected content() {
    const opts = this.info.options;
    const isNumber = opts?.inputType === 'number';
    const isColor = opts?.inputType === 'color';
    return html`
      <label class=${opts?.stacked ? 'stacked' : nothing}>
        <span>${this.label}</span>
        <input
          aria-label=${opts?.ariaLabel ?? nothing}
          aria-description=${this.description ?? nothing}
          type=${opts?.inputType ?? 'text'}
          .value=${this._value as string}
          min=${isNumber ? opts!.min : nothing}
          max=${isNumber ? opts!.max : nothing}
          step=${isNumber && opts?.step !== undefined ? opts.step : nothing}
          size=${isColor ? nothing : (opts?.size ?? '8')}
          class=${isColor ? nothing : 'sized'}
          @input=${(e: Event) => {
            const input = e.target as HTMLInputElement;
            const value = isNumber ? parseFloat(input.value) : input.value;
            if (this._validateInput(value, input)) {
              this._value = value;
              this._updateSetting(this.info.key, value, this.info.instanceID);
            } else {
              input.value = this._value!.toString();
            }
          }}
        />
      </label>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-textfield-setting-control': TextfieldSettingControl;
  }
}
