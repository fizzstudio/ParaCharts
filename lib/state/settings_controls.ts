
import { SettingsManager } from '.';
import { Logger, getLogger } from '@fizz/logger';
import {
  type SettingControlType,
  type SettingControl,
  type SettingControlValueType,
  type TextfieldSettingControlOptions,
  type DropdownSettingControlOptions,
  type CheckboxSettingControlOptions,
  type RadioSettingControlOptions,
  type SliderSettingControlOptions,
  type ButtonSettingControlOptions,
} from '../components/settings';
import { ParaState } from './parastate';

import { type TemplateResult, nothing } from 'lit';
import { html, literal } from 'lit/static-html.js';
import { property } from '@lit-app/state';
import { TrackedState } from './state_reads';
import { produce } from 'immer';
import { strToId } from '@fizz/chartsignal-internal';
import { ConfigSettingMetadata, configMetadata } from '../config/config_metadata';
import { ConfigSetting } from '../config/config_types';


export type SettingControlOptionsType<T extends SettingControlType> =
  T extends 'textfield' ? TextfieldSettingControlOptions :
  T extends 'dropdown' ? DropdownSettingControlOptions :
  T extends 'checkbox' ? CheckboxSettingControlOptions :
  T extends 'radio' ? RadioSettingControlOptions :
  T extends 'slider' ? SliderSettingControlOptions :
  T extends 'button' ? ButtonSettingControlOptions :
  never;

type Validator = (value: ConfigSetting) => SettingValidationResult;
type SettingValidationResult = { err?: string };

/**
 * Options supplied when creating a setting control.
 * @public
 */
export interface SettingControlOptions<T extends SettingControlType = SettingControlType> {
  /** Dotted path to the setting in the setting tree. */
  key: string;
  /** Label displayed for the control. */
  label: string;
  /** Control type. */
  type: T;
  /** Type-specific options. */
  options?: SettingControlOptionsType<T>;
  /** Optional initial control value (defaults to setting value). */
  value?: SettingControlValueType<T>;
  /** Optional function for validating input. */
  validator?: Validator;
  /** Whether control is initially hidden. */
  hidden?: boolean;
  /** Tag indicating where the setting control will be displayed. */
  parentView: string;
}

export type RefreshTarget = 'chart' | 'description';

/**
 * Info stored about a setting control.
 * @internal
 */
export interface SettingControlInfo<T extends SettingControlType = SettingControlType> {
  /** Dotted path to the setting in the setting tree. */
  key: string;
  /** Setting control element reference. */
  //settingControlRef: Ref<SettingControl<T>>;
  /**
   * Rendered DOM content for the control. `optionsOverride` changes options
   * for this one rendering, so a control shown in two places can differ.
   */
  render: (optionsOverride?: Record<string, unknown>) => TemplateResult;
  /** Tag indicating where the setting control will be displayed. */
  parentView: string;
  /** Type-specific options. */
  options?: SettingControlOptionsType<T>;
  /** Optional function for validating input. */
  validator?: Validator;
  refresh: RefreshTarget;
  instanceID?: string;
  /** The control type, so getContent() can apply options to one type only */
  controlType?: SettingControlType;
}

const inputTypeTags = {
  textfield: literal`para-textfield-setting-control`,
  dropdown: literal`para-dropdown-setting-control`,
  checkbox: literal`para-checkbox-setting-control`,
  radio: literal`para-radio-setting-control`,
  slider: literal`para-slider-setting-control`,
  button: literal`para-button-setting-control`,
  colorPicker: literal`para-color-picker-setting-control`
}

/**
 * Manages setting control information. A TrackedState, so renders can tell
 * whether they read it (state_reads.ts).
 */
export class SettingControlManager extends TrackedState {
  protected log: Logger = getLogger("SettingControlManager");

  @property() protected _settingControlInfo: { [key: string]: SettingControlInfo } = {};

  constructor(protected _paraState: ParaState) {
    super();
  }

  insert<T extends SettingControlType>(
    key: string,
    controlOptions?: SettingControlOptionsType<T>,
    valueTransformer?: (value: any) => any,
    validator?: Validator
  ) {
    const parts = key.split('.');
    const path = parts.slice(0, -1).join('.');
    const groupMetadata = configMetadata[path];
    if (!groupMetadata) throw new Error(`no such config group '${path}'`);
    const metadata = groupMetadata.settings[parts.at(-1)!] as ConfigSettingMetadata<T> | undefined;
    if (!metadata) throw new Error(`no such config setting '${key}'`);
    const instanceID = controlOptions?.instanceID;
    this._settingControlInfo = produce(this._settingControlInfo, draft => {
      const controlInfo: Partial<SettingControlInfo<T>> = {};
      const tag = inputTypeTags[metadata.control!];
      // controlInfo.isConfig = true;
      controlInfo.key = key;
      controlInfo.parentView = metadata.parentView;
      controlInfo.instanceID = instanceID;
      controlInfo.controlType = metadata.control;
      // controlInfo.options = metadata.controlOptions ?? controlOptions;
      if (metadata.controlOptions) {
        // We can't mutate metadata.controlOptions, so we make a new object that we can
        controlInfo.options = Object.assign({}, metadata.controlOptions) as unknown as SettingControlOptionsType<T>;
        if (controlOptions) {
          Object.assign(controlInfo.options, controlOptions);
        }
      } else if (controlOptions) {
        controlInfo.options = controlOptions;
      }
      controlInfo.validator = validator;
      controlInfo.refresh = metadata.refresh;
      controlInfo.render = (optionsOverride?: Record<string, unknown>) => {
        // use instance-aware getter
        // optionsOverride.valueKey shows another setting's value in one place
        // (e.g. Text Options' caption cells show the chart's while "same as
        // chart"; they're disabled then, so they never write it)
        let value = SettingsManager.getForInstance(
          (optionsOverride?.valueKey as string | undefined) ?? key, this._paraState.config, instanceID);
        if (valueTransformer) value = valueTransformer(value);
        // include instanceID in element id to avoid collisions
        const idSuffix = instanceID ? `.${instanceID}` : '';
        // A copy of the info with the overridden options; the shared info
        // itself is left alone
        const info = optionsOverride
          ? { ...controlInfo, options: { ...controlInfo.options, ...optionsOverride } }
          : controlInfo;
        return html`
          <${tag}
            .value=${value}
            .label=${this._paraState.globalState.l10n.localize(
              // optionsOverride.labelKey shows a different label in one place
              // (e.g. "Captions" on the Audio tab for
              // controlPanel.isCaptionVisible, "Caption visible" elsewhere)
              (optionsOverride?.labelKey as string | undefined) ?? metadata.label!)}
            .info=${info}
            .globalState=${this._paraState.globalState}
            ?hidden=${metadata.hidden}
            aria-description=${
              // "Set by the chart style" while its dialog is opened from the
              // Chart Style dialog, where the style sets it
              // (ParaState.styleSetDescription()). The control passes it on to
              // its focusable element, for screen readers, and the attribute
              // draws the highlight (dialogLayoutStyles)
              this._paraState.styleSetDescription(key) ?? nothing}
            id="setting-${strToId(key + idSuffix)}"
          ></${tag}>
      `;
      };
      draft[key + (instanceID ? `::${instanceID}` : '')] = controlInfo as SettingControlInfo;
    });
  }

  info(key: string) {
    return this._settingControlInfo[key];
  }

  /**
   * The controls shown in these views, including per-instance ones (each
   * legend's, each marker region's), so a dialog's Reset to defaults can
   * reset exactly what it shows.
   */
  infosForViews(parentViews: string[]): SettingControlInfo[] {
    return Object.values(this._settingControlInfo)
      .filter(settingInfo => parentViews.includes(settingInfo.parentView));
  }

  /**
   * Every control the Control Panel has, in every tab and dialog, including
   * per-instance ones, for the Advanced Settings dialog's Reset all
   */
  allInfos(): SettingControlInfo[] {
    return Object.values(this._settingControlInfo);
  }

  // value<T extends Setting>(key: string) {
  //   const controlInfo = this.info(key);
  //   if (!controlInfo) {
  //     throw new Error(`no setting control info for key '${key}'`);
  //   }
  //   return controlInfo.settingControlRef.value!.value as T;
  // }

  // setVisible(key: string, visible: boolean) {
  //   const controlInfo = this.info(key);
  //   if (!controlInfo) {
  //     throw new Error(`no setting control info for key '${key}'`);
  //   }
  //   if (visible) {
  //     controlInfo.settingControlRef.value!.removeAttribute('hidden');
  //   } else {
  //     controlInfo.settingControlRef.value!.setAttribute('hidden', 'hidden');
  //   }
  // }

  /**
   * The rendered controls of a view. `except` leaves out keys the caller
   * renders separately. `overridesByType` gives option overrides for this
   * rendering by control type, e.g. `{ slider: { compact: true } }`.
   */
  getContent(
    parentView: string,
    except: string[] = [],
    overridesByType: Partial<Record<SettingControlType, Record<string, unknown>>> = {}
  ): TemplateResult[] {
    const results = Object.values(this._settingControlInfo)
      .filter(settingInfo => settingInfo.parentView === parentView
        && !except.includes(settingInfo.key))
      .map(settingInfo => settingInfo.render(
        settingInfo.controlType ? overridesByType[settingInfo.controlType] : undefined));
    return results;
  }

  /**
   * Update the control (if any) for a setting with a new value.
   * @returns Setting keys.
   */
  // update(key: string, value: Setting | undefined) {
  //   const controlInfo = this._settingControlInfo[key];
  //   if (controlInfo) {
  //     const control = controlInfo.settingControlRef.value!;
  //     if (control) {
  //       control.value = value;
  //     }
  //   } else {
  //     this.log.info(`no setting control for key '${key}'`);
  //   }
  // }

  // updateOptions(key: string, options: SettingControlOptionsType<any>) {
  //   const controlInfo = this._settingControlInfo[key];
  //   if (controlInfo) {
  //     const control = controlInfo.settingControlRef.value!;
  //     if (control) {
  //       if (!controlInfo.options) {
  //         controlInfo.options = {};
  //       }
  //       for (const prop in options) {
  //         const key = prop as keyof typeof options;
  //         controlInfo.options[key] = options[key];
  //       }
  //       control.requestUpdate();
  //     }
  //   } else {
  //     this.log.info(`no setting control for key '${key}'`);
  //   }
  // }

}
