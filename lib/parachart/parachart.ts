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

import { ChartType } from '@fizz/paramanifest'
import { type Setting } from '../state/settings_types';
import { SettingsInput } from '../config/config_types';
import { SettingsManager } from '../state';
import '../paraview';
import '../components/data_table';
import '../control_panel';
import '../control_panel/caption';
import { type ParaView } from '../paraview';
import { type ParaControlPanel } from '../control_panel';
import { load, LoadError, LoadErrorCode, type SourceKind } from '../loader/paraloader';
import { GlobalState } from '../state';
import '../components/aria_live';
import { StyleManager, StyleManagerDeclarationValue } from './style_manager';
import { AvailableCommands, Commander } from './commander';
import { ParaAPI } from '../paraapi/paraapi';
import {
  Scrollyteller,
  type ScrollytellerOptions,
} from '../scrollyteller/scrollyteller';

import { html, css, PropertyValues, TemplateResult, nothing } from 'lit';
import { property, state, queryAssignedElements } from 'lit/decorators.js';
import { createRef, ref } from 'lit/directives/ref.js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { SlotLoader } from '../loader/slotloader';
import { PairAnalyzerConstructor, SeriesAnalyzerConstructor } from '@fizz/paramodel';
import { TourBus } from './tour_bus';

import brailleFont from '../assets/Braille36US.woff2';
import hyperFont from '../assets/Atkinson-Hyperlegible-Regular-102a.woff2';

// @ts-ignore
import cpanelIconAlt from '../assets/info-icon-alt.svg';
import { ParaBase } from './parabase';


// NOTE: We cannot use the `customElement` decorator here as that would clash with `ParaChartsAi`
/** @public */
export class ParaChart extends ParaBase {
  @property({ type: Boolean }) scalable = false;
  // `data` must be a URL, if set
  @property() data = '';
  @property({type: Object}) accessor config: SettingsInput = {};
  @property() type?: ChartType;
  @property({type: Boolean, attribute: false}) isControlPanelOpen = false;
  @property({type: Boolean, attribute: false}) isDataTableVisible = false;

  protected _paraViewRef = createRef<ParaView>();

  // protected _suppleteSettingsWith?: DeepReadonly<Settings>;
  protected _styleManager!: StyleManager;
  protected _commander!: Commander;
  protected _hasFocus = false;

  constructor(
    seriesAnalyzerConstructor?: SeriesAnalyzerConstructor,
    pairAnalyzerConstructor?: PairAnalyzerConstructor
  ) {
    super(seriesAnalyzerConstructor, pairAnalyzerConstructor);
  }

  protected _createGlobalStates(
    cssProps: SettingsInput,
    seriesAnalyzerConstructor?: SeriesAnalyzerConstructor,
    pairAnalyzerConstructor?: PairAnalyzerConstructor
  ) {
    const globalState = new GlobalState(
      // XXX config won't get set until connectedCallback()
      Object.assign(cssProps, this.config),
      // this._suppleteSettingsWith,
      seriesAnalyzerConstructor,
      pairAnalyzerConstructor
    );
    // Create 2 ParaStates: one for the main chart, one for the explainer
    globalState.createParaState();
    globalState.createParaState();
    this._globalStates = [globalState];
    // also creates the state controller
    this.globalState = globalState;
    this.globalState.registerCallbacks({
      onUpdate: () => {
        this._paraViewRef.value?.requestUpdate();
      },
      onNotice: (key, value) => {
        this.postNotice(key, value);
      },
      onSettingChange: (path, oldVal, newVal) => {
        this.settingDidChange(path, oldVal, newVal);
      }
    });
    for (let i = 0; i < 2; i++) {
      this.globalState.paraStates[i].registerCallbacks({
        onUpdate: () => {
          this._paraViewRef.value?.requestUpdate();
        },
        onRefreshParaView: () => {
          this._paraViewRef.value?.createDocumentView();
          this._paraViewRef.value?.requestUpdate();
        },
        onNotice: (key, value) => {
          this.postNotice(key, value);
        },
        onSettingChange: (path, oldVal, newVal) => {
          this.settingDidChange(path, oldVal, newVal);
        }
      });
    }
  }

  protected get _logName() {
    return 'ParaChart';
  }

  @queryAssignedElements({flatten: true})
  private _slotted!: HTMLElement[];

  get paraView() {
    return this._paraViewRef.value!;
  }

  get controlPanel() {
    return this._controlPanelRef.value!;
  }

  get ready() {
    return this._readyPromise;
  }

  get loaded() {
    return this._loaderPromise;
  }

  get slotted(){
    return this._slotted;
  }

  get styleManager() {
    return this._styleManager;
  }

  get api() {
    return this._paraAPI;
  }

  get scrollyteller() {
    return this._scrollyteller;
  }

  get tourBus() {
    return this._tourBus;
  }

  get paraState() {
    return this._paraState;
  }

  get hasFocus() {
    return this._hasFocus;
  }

  clearAriaLive() {
    this.paraView.clearAriaLive;
  }

  showAriaLiveHistory() {
    this.paraView.showAriaLiveHistory();
  }

  async connectedCallback() {
    super.connectedCallback();
    if (this._styleManager) return;
    await this._globalState.init();
    this.isControlPanelOpen = this._paraState.config.controlPanel.isControlPanelDefaultOpen;
    this._injectFontFace('braille36', brailleFont);
    this._injectFontFace('Atkinson Hyperlegible', hyperFont);
    this._styleManager = new StyleManager();
    this.shadowRoot!.adoptedStyleSheets = [
      ...this.shadowRoot!.adoptedStyleSheets,
      this._styleManager.stylesheet
    ];
    const hostDeclarations: Record<string, StyleManagerDeclarationValue> = {
      '--background-color': 'white',
      '--fizz-theme-color': 'var(--paracharts-theme-color, navy)',
      '--fizz-theme-color-light': 'var(--paracharts-theme-color-light, hsl(210.5, 100%, 88%))',
      '--visited-color': () => this._paraState.colors.colorValue('visit'),
      '--visited-stroke-width': () =>
        this._paraViewRef.value?.documentView?.chartLayers.dataLayer.visitedStrokeWidth ?? 0,
      '--selected-color': 'var(--label-color)',
      '--chart-cursor': 'pointer',
      '--data-cursor': 'cell',
      '--caption-border': () => this._paraState.config.controlPanel.caption.hasBorder
        ? 'solid 2px var(--fizz-theme-color)'
        : 'none',
      '--caption-grid-template-columns': () =>
        this._paraState.config.controlPanel.isExplorationBarVisible
        && this._paraState.config.controlPanel.isCaptionVisible
        && this._paraState.config.controlPanel.caption.isExplorationBarBeside
          ? '2fr 1fr' //'auto auto'
          : '1fr',
      '--exploration-bar-display': () => this._paraState.config.controlPanel.isExplorationBarVisible
        ? 'flex'
        : 'none',
      '--chart-font-scale': () => this._paraState.config.chart.fontScale,
      '--chart-title-font-size': () => this._paraState.config.chart.title.fontSize,
      '--chart-subtitle-font-size': () => this._paraState.config.chart.subtitle.fontSize,
      '--horiz-axis-title-font-size': () => this._paraState.config.axis.horiz.title.fontSize,
      '--vert-axis-title-font-size': () => this._paraState.config.axis.vert.title.fontSize,
      '--horiz-axis-tick-label-font-size': () => this._paraState.config.axis.horiz.ticks.labels.fontSize,
      '--vert-axis-tick-label-font-size': () => this._paraState.config.axis.vert.ticks.labels.fontSize,
      '--direct-label-font-size': () => this._paraState.config.chart.directLabelFontSize,
      '--legend-label-font-size': () => this._paraState.config.legend.fontSize,
      '--bar-label-font-size': () => this._paraState.config.type.bar.labelFontSize,
      '--column-label-font-size': () => this._paraState.config.type.column.labelFontSize,
      '--waterfall-label-font-size': () => this._paraState.config.type.waterfall.labelFontSize,
      'display': 'block',
      'font-family': '"Trebuchet MS", Helvetica, sans-serif',
      'font-size': 'var(--chart-view-font-size, 1rem)'
    };
    if (this.tagName === 'PARA-CHART-AI') {
      hostDeclarations['--control-panel-icon'] =  `url(${cpanelIconAlt})`;
    }
    this._styleManager.set(':host', hostDeclarations);

    if (this._paraState.config.chart.isShowVisitedDatapointsOnly) {
      this._styleManager.set('.datapoint:not(.visited)', {
        'display': 'none'
      });
      this._styleManager.set('.leg-right', {
        'display': 'none'
      });
    }
    this._styleManager.update();
  }

  willUpdate(changedProperties: PropertyValues<this>) {
    // Don't load a manifest before the paraview has rendered
    if (changedProperties.has('manifest') && this.manifest !== '' && this._paraViewRef.value) {
      console.log(`manifest changed: ${this.manifest}`);
      this._loaderPromise = new Promise((resolve, reject) => {
        this._loaderResolver = resolve;
        this._loaderRejector = reject;
      });
      this.runLoader(this.manifest, this.manifestType);
      this.dispatchEvent(new CustomEvent('manifestchange', {bubbles: true, composed: true, cancelable: true}));
    }
    if (changedProperties.has('config')) {
      Object.entries(this.config).forEach(([path, value]) =>
        this._paraState.updateSettings(draft => {
          SettingsManager.set(path, value, draft);
        }));
    }
  }

  static styles = [
    css`
      figure {
        display: inline flex;
        flex-direction: column;
        margin: 0;
        position: relative;
      }
      figure.scalable {
        width: 100%;
      }
    `
  ];

  protected _injectFontFace(family: string, url: string) {
    // @font-face rules don't work inside of shadow DOM stylesheets, so
    // we have to inject a rule into the document adopted stylesheets.
    // See https://github.com/mdn/interactive-examples/issues/887,
    // https://issues.chromium.org/issues/41085401
    let hasFontFace = false;
    outer: for (const sheet of document.adoptedStyleSheets) {
      for (const rule of sheet.cssRules) {
        if (rule instanceof CSSFontFaceRule && rule.style.getPropertyValue('font-family') === family) {
          hasFontFace = true;
          break outer;
        }
      }
    }
    if (!hasFontFace) {
      const fontFaceSheet = new CSSStyleSheet();
      fontFaceSheet.replaceSync(`@font-face {
        font-family: "${family}";
        src: url("${url}") format('woff2');
      }`);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, fontFaceSheet];
    }
  }

  settingDidChange(path: string, oldValue?: Setting, newValue?: Setting) {
    this.log.info('setting did change:', path, '=', newValue, `(was ${oldValue})`);
    // Update the style manager before the paraview so, e.g., any font scale
    // change can take effect ...
    this._styleManager.update();
    this._paraViewRef.value?.settingDidChange(path, oldValue, newValue);
    this.captionBox.settingDidChange(path, oldValue, newValue);
    // ... then update it again to pick up any changed values from the view tree
    this._styleManager.update();
    if (path.startsWith('description.')) {
      this._paraState.setCaption();
    }
  }

  postNotice(key: string, value: any) {
    super.postNotice(key, value);
    this.paraView.documentView?.noticePosted(key, value);
  }

  render(): TemplateResult {
    // We can't truly hide the para-chart, or labels don't get a proper size,
    // so we fall back on sr-only
    const classes = {
      'sr-only': this.headless,
      'scalable': this.scalable
    };
    const cpanelStyles = {
      'width': `${this._paraState.config.chart.width}px`
    };
    return this._globalState.l10n ? html`
      <figure
        class=${classMap(classes)}
        aria-hidden=${this.headless ? 'true' : 'false'}
      >
        <para-view
          ${ref(this._paraViewRef)}
          .paraChart=${this}
          .globalState=${this._globalState}
          colormode=${this._paraState?.config.color.colorVisionMode ?? nothing}
          ?scalable=${this.scalable}
          ?disableFocus=${this.headless}
          @focus=${() => {
            this._hasFocus = true;
          }}
          @blur=${() => {
            this._hasFocus = false;
          }}
        ></para-view>
        ${!(this.headless || this._paraState.config.chart.isStatic)
          ? html`
          <para-data-table
            .isVisible=${this.isDataTableVisible}
            .globalState=${this._globalState}
            style=${styleMap(cpanelStyles)}
            .paraChart=${this}
            @focus=${() => {
              this._hasFocus = true;
            }}
            @blur=${() => {
              this._hasFocus = false;
            }}
          ></para-data-table>
            <para-control-panel
              ${ref(this._controlPanelRef)}
              style=${styleMap(cpanelStyles)}
              .paraChart=${this}
              .globalState=${this._globalState}
              @focus=${() => {
                this._hasFocus = true;
              }}
              @blur=${() => {
                this._hasFocus = false;
              }}
            ></para-control-panel>`
          : ''
        }
      </figure>
    ` : html``;
  }

  /*
   *  Short Descriptions
   */

  waitForManifest(): Promise<void> {
    if (this.paraState.dataState === 'complete') {
      return Promise.resolve();
    }
    if (this.paraState.dataState === 'error') {
      return Promise.reject(new Error('Manifest failed to load'));
    }
    return new Promise((resolve, reject) => {
      this.paraState.addEventListener('manifestSet', () => resolve(), { once: true });
      this.paraState.addEventListener('manifestError', () => reject(new Error('Manifest failed to load')), { once: true });
    });
  }

  async shortDescription(): Promise<string> {
    await this.waitForManifest();
    return this.paraState.shortDescription().then((summary) => {
      return summary.text;
    });
  }
}
