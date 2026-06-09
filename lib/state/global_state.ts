import { BaseState } from './base_state';
import { ParaState } from './parastate';
import { SettingsInput } from '../config/config_types';

import { SeriesAnalyzerConstructor, PairAnalyzerConstructor } from '@fizz/paramodel';

import { property } from '@lit-app/state';

import { Localization } from '@elemental/localization';

export interface ParaStatePair {
  paraStates: [ParaState, ParaState];
  activeIndex: 0 | 1;
}

export class GlobalState extends BaseState {
  protected _paraStatePairs: ParaStatePair[] = [];
  protected _currentIndex = -1;
  //@property() protected _currentParaState!: ParaState;
  protected _l10n!: Localization;

  constructor(
    protected _inputSettings: SettingsInput,
    // suppleteSettingsWith?: DeepReadonly<Settings>,
    protected _seriesAnalyzerConstructor?: SeriesAnalyzerConstructor,
    protected _pairAnalyzerConstructor?: PairAnalyzerConstructor
  ) {
    super();
    // this._createSettings(_inputSettings);
    // this._getUrlAnnotations();
  }

  async init() {
    this._l10n = await Localization.make(navigator.languages, {defaultLocale: 'en', path: '/lib/assets/locales'});
  }

  get paraState(): ParaState {
    return this._currentParaState;
  }

  get paraStates(): readonly ParaState[] {
    return this._paraStates;
  }

  get l10n(): Localization {
    return this._l10n;
  }

  createParaState() {
    this._paraStates.push(
      new ParaState(
        this,
        this._inputSettings,
        this._seriesAnalyzerConstructor,
        this._pairAnalyzerConstructor));
    this._currentParaState = this._paraStates.at(-1)!;
  }

  enableParaState(paraState: ParaState) {
    this._currentParaState = paraState;
  }

}

