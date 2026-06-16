import { BaseState } from './base_state';
import { ParaState } from './parastate';
import { SettingsInput } from '../config/config_types';

import { SeriesAnalyzerConstructor, PairAnalyzerConstructor } from '@fizz/paramodel';

import { property } from '@lit-app/state';

import { Localization } from '@elemental/localization';
import { ChartType } from '@fizz/paramanifest';

export interface ParaStatePair {
  paraStates: [ParaState, ParaState];
  activeIndex: 0 | 1;
}

export class GlobalState extends BaseState {
  @property() currentIndex = -1;

  protected _paraStatePairs: ParaStatePair[] = [];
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
    const pair = this._paraStatePairs[this.currentIndex];
    return pair.paraStates[pair.activeIndex];
  }

  get paraStates(): Readonly<ParaStatePair> {
    return this._paraStatePairs[this.currentIndex];
  }

  get paraStatePairs(): readonly ParaStatePair[] {
    return this._paraStatePairs;
  }

  get l10n(): Localization {
    return this._l10n;
  }

  createParaStatePair(typeOverride?: ChartType, seriesOverride?: string[]) {
    const pair: ParaStatePair = {
      activeIndex: 0,
      paraStates: [
        new ParaState(
          this,
          this._inputSettings,
          this._seriesAnalyzerConstructor,
          this._pairAnalyzerConstructor,
          typeOverride,
          seriesOverride),
        new ParaState(
          this,
          this._inputSettings,
          this._seriesAnalyzerConstructor,
          this._pairAnalyzerConstructor,
          typeOverride,
          seriesOverride)
      ]
    };
    this._paraStatePairs.push(pair);
    this.currentIndex = this._paraStatePairs.length - 1;
  }

  enableParaState(index: 0 | 1) {
    this._paraStatePairs[this.currentIndex].activeIndex = index;
  }

}

