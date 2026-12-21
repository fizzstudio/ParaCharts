import { Logger, getLogger } from '@fizz/logger';
import { ParaComponent } from '../../components';
import { type SettingControlInfo, SettingsManager } from '../../state';
//import { styles } from '../styles';

import '../../ui';

import { html, css, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ConfigSetting } from '../../config/config_types';


export type SettingControlType = 'textfield' | 'dropdown' | 'checkbox' | 'radio' | 'slider' | 'button' | 'colorPicker';

export type SettingControlValueType<T extends SettingControlType> =
  T extends 'textfield' ? string | number :
  T extends 'dropdown' ? string | number :
  T extends 'checkbox' ? boolean :
  T extends 'radio' ? string :
  T extends 'slider' ? number :
  T extends 'button' ? boolean :
  T extends 'colorPicker' ? string :
  never;

/**
 * Whether a setting control's info is different in content, for its Lit
 * property's hasChanged. A container that shows a control with options of
 * its own (a label, disabled, choices) passes a new info object on every
 * render (SettingControlManager: info.render(optionsOverride)), even when
 * nothing in it changed; comparing objects would re-render the control
 * each time its container renders. So plain objects and arrays are
 * compared by content, anything else (strings, functions) by identity.
 * Pure, so it's unit-tested.
 */
export function settingInfoChanged(value: unknown, old: unknown): boolean {
  return !sameContent(value, old);
}

function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => sameContent(item, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length
      && keys.every(key => Object.hasOwn(b, key) && sameContent(a[key], b[key]));
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Every setting control's own element (the host) as a block. A control
 * renders a block (its div.setting) inside its host, and an inline host is
 * split around a block into empty pieces before and after it; a background
 * or shadow on the host, such as the Chart Style highlight
 * (dialogLayoutStyles), was drawn on those pieces, as thin slivers beside
 * checkboxes and above and below text fields. As a block, the host wraps
 * its control. Layout doesn't change, since the block inside already took
 * a line of its own. A hidden control stays hidden: without the second
 * rule, this one would beat the browser's own rule for [hidden]. Each
 * control lists it first in its styles.
 */
export const settingControlHostStyles = css`
  :host {
    display: block;
  }
  :host([hidden]) {
    display: none;
  }
`;

export abstract class SettingControl<T extends SettingControlType> extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // A setting control reads no state: its container's render passes it
  // everything it shows (value, label, info, hidden), so it renders when
  // one of those changes, not on every state change.
  static rendersOnStateReads = true;

  private log: Logger = getLogger("SettingControl");
  @state() label!: string;

  @state()
  set value(value: SettingControlValueType<T>) {
    this._value = value;
  }

  get value() {
    return this._value;
  }

  @property({ type: Boolean }) hidden = false;

  /**
   * Its accessible description, from its aria-description attribute, which
   * the setting controls set while the chart style sets this setting
   * (settings_controls.ts): passed on to the focusable element inside, since
   * one on this element isn't read with the control. The same attribute
   * draws the highlight (dialogLayoutStyles), so the two always agree.
   */
  @property({ attribute: 'aria-description' }) description?: string;

  // A Lit property (it was a plain field), so a container passing new info
  // renders the control again. Found 2026-12-20: Text Options passes
  // { disabled: true } in the info while a caption row is "same as chart",
  // and the slider didn't grey out. It used to look right only because
  // every state change re-rendered every control anyway; with
  // rendersOnStateReads, nothing else re-renders it. Compared by content
  // (settingInfoChanged()), since containers pass a new copy each render.
  @property({ attribute: false, hasChanged: settingInfoChanged }) info!: SettingControlInfo<T>;

  protected _value!: SettingControlValueType<T>;

  static styles = [
    //styles,
    css`
    `
  ];

  protected _updateSetting(key: string, value: SettingControlValueType<SettingControlType>, instanceID?: string) {
    const inst = instanceID ?? this.info?.instanceID;
    this._paraState.updateConfig(draft => SettingsManager.set(key, value, draft), false, inst);
    if (this.info.refresh === 'chart') {
      this._paraState.refreshParaView();
    } else if (this.info.refresh === 'description') {
      this._paraState.setCaption();
    }
  }

  protected _validateInput(value: ConfigSetting, control: EventTarget) {
    //this.log.info('validating', controlInfo.key, value);
    if (this.info.validator) {
      const result = this.info.validator(value);
      if (result.err) {
        control.dispatchEvent(
          new CustomEvent(
            'invalidvalue', { bubbles: true, composed: true, detail: result.err }));
        return false;
      }
    }
    return true;
  }

  protected abstract content(): TemplateResult;

  protected render() {
    return html`
      <div
        class="setting"
      >
        ${this.content()}
      </div>
    `;
  }

}
