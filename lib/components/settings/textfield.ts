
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
  /** Shown but not usable, when the setting has no effect for now */
  disabled?: boolean;
}

/**
 * The nearest number a field allows to what's typed in it: between min and
 * max, and in whole steps if it gives a step. Null if what's typed isn't a
 * number, such as a blank field.
 */
export function allowedNumber(
  text: string, { min = -Infinity, max = Infinity, step }: { min?: number, max?: number, step?: number }
): number | null {
  const typed = parseFloat(text);
  if (Number.isNaN(typed)) return null;
  const stepped = step ? Math.round(typed / step) * step : typed;
  return Math.min(max, Math.max(min, stepped));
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

  // NUMBER FIELDS: what's typed on the way to a number often isn't one, or
  // isn't allowed: a blank, or the 2 of 200 when the minimum is 100. So while
  // the reader types, only allowed numbers change the setting, and nothing
  // else happens. When they finish (by leaving the field or pressing Enter),
  // the nearest allowed number is used, a blank goes back to the setting's
  // value, and one the validator rejects gets its message.
  protected _onNumberInput(input: HTMLInputElement) {
    const value = allowedNumber(input.value, this.info.options!);
    if (value === null || value !== parseFloat(input.value)
      || this.info.validator?.(value).err) return;
    this._setNumber(value);
  }

  protected _onNumberChange(input: HTMLInputElement) {
    const value = allowedNumber(input.value, this.info.options!);
    if (value !== null && value !== this._value && this._validateInput(value, input)) {
      this._setNumber(value);
    }
    input.value = String(this._value);
  }

  protected _setNumber(value: number) {
    this._value = value;
    this._updateSetting(this.info.key, value, this.info.instanceID);
  }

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
          min=${isNumber ? opts!.min ?? nothing : nothing}
          max=${isNumber ? opts!.max ?? nothing : nothing}
          step=${isNumber && opts?.step !== undefined ? opts.step : nothing}
          size=${isColor ? nothing : (opts?.size ?? '8')}
          class=${isColor ? nothing : 'sized'}
          ?disabled=${opts?.disabled}
          @input=${(e: Event) => {
            const input = e.target as HTMLInputElement;
            if (isNumber) {
              this._onNumberInput(input);
              return;
            }
            const value = input.value;
            if (this._validateInput(value, input)) {
              this._value = value;
              this._updateSetting(this.info.key, value, this.info.instanceID);
            } else {
              input.value = this._value!.toString();
            }
          }}
          @change=${(e: Event) => {
            if (isNumber) this._onNumberChange(e.target as HTMLInputElement);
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
