/* ParaCharts: Accessible Charts
Copyright (C) 2025 Fizz Studio

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.*/

import { ParaComponent } from '../components';
import { ParaCaptionBox } from '../control_panel/caption';
import { GlobalState, ParaState, SettingsInput } from '../state';
import { CustomPropertyLoader } from '../state/custom_property_loader';
import { TourBus } from './tour_bus';
import { ParaAPI } from '../common_exports';
import { load, LoadError, LoadErrorCode, type SourceKind } from '../loader/paraloader';
import { ParaControlPanel } from '../control_panel';
import { Scrollyteller, ScrollytellerOptions } from '../scrollyteller/scrollyteller';
import { SlotLoader } from '../loader/slotloader';

import { getLogger, Logger } from '@fizz/logger';
import { type SeriesAnalyzerConstructor, type PairAnalyzerConstructor } from '@fizz/paramodel';
import { ChartType } from '@fizz/paramanifest';

import { property } from 'lit/decorators.js';
import { createRef } from 'lit/directives/ref.js';

export abstract class ParaBase extends ParaComponent {
  @property() accessor manifest = '';
  @property() manifestType: SourceKind = 'url';
    /** Manifest update polling interval in seconds */
  @property({ type: Number }) pollInterval = 0;
  @property({ type: Boolean }) headless = false;
  @property() accessor forcecharttype: ChartType | undefined;
  @property() accessor description: string | undefined;

  readonly captionBox: ParaCaptionBox;

  protected _globalStates!: GlobalState[];
  protected _tourBus: TourBus;
  protected _loaderPromise: Promise<void> | null = null;
  protected _loaderResolver: (() => void) | null = null;
  protected _loaderRejector: ((error?: Error) => void) | null = null;
  protected _log!: Logger;
  protected _readyPromise: Promise<void>;
  protected _paraAPI!: ParaAPI;
  protected _controlPanelRef = createRef<ParaControlPanel>();
  // allow _scrollyteller to be cleared with undefined after destroy() ===
  protected _scrollyteller: Scrollyteller | undefined;
  protected _slotLoader = new SlotLoader();

  constructor(
    seriesAnalyzerConstructor?: SeriesAnalyzerConstructor,
    pairAnalyzerConstructor?: PairAnalyzerConstructor
  ) {
    super();
    const customPropLoader = new CustomPropertyLoader();
    const cssProps = customPropLoader.processProperties();
    this._createGlobalStates(cssProps, seriesAnalyzerConstructor, pairAnalyzerConstructor);

    this.captionBox = document.createElement('para-caption-box');
    this.captionBox.globalState = this._globalState;
    this.captionBox.paraBase = this;

    this._tourBus = new TourBus(this._globalState.paraState, this.captionBox);

    customPropLoader.paraState = this._paraState;
    customPropLoader.registerColors();
    customPropLoader.registerSymbols();

    this._loaderPromise = new Promise((resolve, reject) => {
      this._loaderResolver = resolve;
      this._loaderRejector = reject;
    });
    this._log = getLogger(this._logName);
    this._readyPromise = new Promise((resolve) => {
      this.addEventListener('paraviewready', async () => {
        this._paraAPI = new ParaAPI(this);
        resolve();
        // It's now safe to load a manifest
        // In headless mode, loadManifest() handles loading via willUpdate, so skip here
        if (this.manifest && !this.headless) {
          this.runLoader(this.manifest, this.manifestType).then(() => {
            this._log.info('ParaCharts fully initialized');
            if (this.pollInterval && this.manifestType === 'url') {
              setInterval(() => {
                this.runLoader(this.manifest, this.manifestType);
              }, this.pollInterval*1000);
            }
            this._scrollyteller = new Scrollyteller(this);
          });
        } else if (this.getElementsByTagName('table')[0]) {
          this._log.info('loading from slot');
          const table = this.getElementsByTagName('table')[0];
          const manifest = this.getElementsByClassName('manifest')[0] as HTMLElement;
          this._paraState.dataState = 'pending';
          const loadresult = await this._slotLoader.findManifest(
            [table, manifest],
            'some-manifest',
            this.description
          )
          this._log.info('loaded manifest')
          if (loadresult.result === 'success') {
            await this._paraState.setManifest(loadresult.manifest!);
            this._paraState.dataState = 'complete';
            this._controlPanelRef.value?.descriptionPanel.positionCaptionBox();
            this._paraAPI = new ParaAPI(this);
            this._loaderResolver!();
          } else {
            //this.log.error(loadresult.error);
            this._paraState.dataState = 'error';
            this._paraState.dispatchEvent(new CustomEvent('manifestError'));
          }
        } else {
          this._log.info('No datatable in slot')
          this._paraState.dataState = 'error';
          this._paraState.dispatchEvent(new CustomEvent('manifestError'));
        }
      });
    });
  }

  protected abstract _createGlobalStates(
    cssProps: SettingsInput,
    seriesAnalyzerConstructor?: SeriesAnalyzerConstructor,
    pairAnalyzerConstructor?: PairAnalyzerConstructor
  ): void;

  protected get _logName(): string {
    return 'LOGNAME';
  }

  get paraState(): ParaState {
    return this._paraState;
  }

  async runLoader(
    manifestInput: string,
    manifestType: SourceKind,
    forceType = true,
    description?: string,
    resetSettings = true,
  ): Promise<void> {
    this._paraState.dataState = 'pending';
    try {
      const { manifest, data } = await load(
        manifestType,
        manifestInput,
        forceType ? this.forcecharttype : undefined,
        description ?? this.description
      );
      if (forceType) {
        this._paraState.clearVisited();
        this._paraState.clearSelected();
        this._paraState.clearAllHighlights();
        this._paraState.clearPopups();
      }
      await this._paraState.setManifest(manifest, data, resetSettings);
      this._paraState.dataState = 'complete';
      // NB: cpanel doesn't exist in headless mode
      this._controlPanelRef.value?.descriptionPanel.positionCaptionBox();
      // this._paraAPI = new ParaAPI(this);
      await this._tourBus.sendContextPayload();
      this._loaderResolver!();
    } catch (error) {
      this._log.error(error instanceof Error ? error.message : String(error));
      this._paraState.dataState = 'error';
      this._paraState.dispatchEvent(new CustomEvent('manifestError'));
      this._loaderRejector!(error instanceof Error ? error : new LoadError(LoadErrorCode.UNKNOWN, String(error)));
      this._paraViewRef.value?.rejectJimReady();
    }

    if (this._paraAPI) {
      // this should be called after chart is rendered, as final step
      this._enableScrollytelling();
    }
  }

  /**
   * Enable scrollytelling with the given options
   * This should be called after charts and scrolly DOM are rendered.
   */
  protected _enableScrollytelling(
    options: ScrollytellerOptions = {}
  ): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    if (this._paraState.settings.scrollytelling.isScrollytellingEnabled) {
      this._scrollyteller?.destroy();
      this._scrollyteller = new Scrollyteller(this, options);
      this._scrollyteller.init();
    }
  }

  /**
   * Should be called when layout changes (e.g., resize, data updates)
   * so scrollyteller can recompute offsets, heights, and observer geometry.
   */
  resizeScrollytelling(): void {
    this._scrollyteller?.resize();
  }

  /**
   * Disable scrollytelling and clean up observers.
   */
  disableScrollytelling(): void {
    this._scrollyteller?.destroy();
    this._scrollyteller = undefined;
  }

  postNotice(key: string, value: any) {
    this._globalState.paraState.chartInfo.noticePosted(key, value);
    this.captionBox.noticePosted(key, value);
    this.dispatchEvent(
      new CustomEvent('paranotice', {detail: {key, value}, bubbles: true, composed: true}));
  }

}