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

import { html, css, PropertyValues, TemplateResult, nothing } from 'lit';
import { property, state, queryAssignedElements, customElement } from 'lit/decorators.js';
import { createRef, ref } from 'lit/directives/ref.js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { Logger, getLogger } from '@fizz/logger';
import { type ChartType } from '@fizz/chartsignal-internal'
import { ParaComponent } from '../components';
import { ConfigSetting, SettingsInput } from '../config/config_types';
import { GlobalState } from '../state';
import { type ParaView } from '../paraview';
import { type ParaControlPanel, type ParaCaptionBox } from '../control_panel';
import { DataTable } from '../components/data_table';
import { load, LoadError, LoadErrorCode, type SourceKind } from '../loader/paraloader';
import { readCssSettings, readCssSeries, describeCssProblem } from '../state/css_settings';
import '../components/aria_live';
import { StyleManager, StyleManagerDeclarationValue } from './style_manager';
import { ParaAPI } from '../paraapi/paraapi';
import { offerDownloadedVoices } from '../speech/hosted/offer';
import {
  Scrollyteller,
  type ScrollytellerOptions,
} from '../scrollyteller/scrollyteller';
import '../paraview';
import '../components/data_table';
import '../control_panel';
import '../control_panel/caption';
// FONT UNIFICATION (Plan A): one font-stack table for chart and caption text
// (replaces CAPTION_FONT_STACKS from ../control_panel/caption)
import { fontStack, primaryFamily } from '../common/fonts';
// The chart's label gray, for the caption's sealed text color
import { axisLineColor } from '../view/axis_colors';
// Whether the Control Panel follows its default-open setting
import { followDefaultOpen } from '../control_panel/panel_open';
// The Tour Guide's spoken word's text color
import { wordHighlightTextColor } from '../control_panel/word_highlight';
import { defaultConfig } from '../config/config_defaults';
import { SlotLoader } from '../loader/slotloader';
import { TourBus } from './tour_bus';
// Atkinson Hyperlegible, the chart's default font, by the Braille Institute,
// under the SIL Open Font License, whose text is in
// lib/assets/Atkinson-Hyperlegible-LICENSE.txt
import hyperFont from '../assets/Atkinson-Hyperlegible-Regular-102a.woff2';
// Inter, Minimal mode's font: the variable font, Latin only (from Google
// Fonts' Inter, v21), under the SIL Open Font License, whose text is in
// lib/assets/Inter-LICENSE.txt
import interFont from '../assets/Inter-Latin-Variable.woff2';
// Indie Flower, the Sketchbook style's font, by Kimberly Geswein (from Google
// Fonts, compressed), under the SIL Open Font License, whose text is in
// lib/assets/Indie-Flower-LICENSE.txt
import indieFlowerFont from '../assets/Indie-Flower-Regular.woff2';
// The toggle's icons: the Fizz logo (info-icon.svg, despite its name) and
// the circle-i (info-icon-alt.svg)
import cpanelIcon from '../assets/info-icon.svg';
import cpanelIconAlt from '../assets/info-icon-alt.svg';
// The Control Panel's theme colors and toggle icon, by edition
import { themeColorValue, toggleIconValue, type ThemeColorKey } from './edition_theme';
import { type BrailleGrade, type BrailleTranslationProvider } from '../braille/braille_translation_provider';
import { BrailleTranslationService } from '../braille/braille_translation_service';
import { UserPreferenceManager } from '../state/preference_manager';

const NOTICE_COUNTS_CLEAR_TIMEOUT_MS = 1000;

/** @public */
@customElement('para-chart')
export class ParaChart extends ParaComponent {
  @property({ type: Boolean }) headless = false;
  @property({ type: Boolean }) scalable = false;
  @property() accessor manifest = '';
  @property() manifestType: SourceKind = 'url';
  /** Manifest update polling interval in seconds */
  @property({ type: Number }) pollInterval = 0;
  // `data` must be a URL, if set
  @property() data = '';
  @property({ type: Object }) accessor config: SettingsInput = {};
  // DOWNLOADED VOICES: where the page serves the voices' files, for pages
  // without script (with script, offerDownloadedVoices()). The site's
  // deployment, not a chart setting: no manifest, style, CSS, or preference
  // can carry it. Both set: offered to every chart on the page.
  /**
   * The `voices-models-url` attribute: where the page serves the downloaded
   * voices' model and pronunciation data. With `voices-runtime-url`, offers
   * the voices to every chart on the page. See the Downloaded Voices guide.
   */
  @property({ attribute: 'voices-models-url' }) voicesModelsUrl = '';
  /**
   * The `voices-runtime-url` attribute: where the page serves the voice
   * runtime (onnxruntime-web 1.31.1's files). Used with `voices-models-url`.
   */
  @property({ attribute: 'voices-runtime-url' }) voicesRuntimeUrl = '';
  /**
   * The `voices-allow-insecure-http` attribute: offer the downloaded voices
   * on a page served over plain HTTP too (allowInsecureHttp in
   * offerDownloadedVoices()). See the Downloaded Voices guide.
   */
  @property({ type: Boolean, attribute: 'voices-allow-insecure-http' }) voicesAllowInsecureHttp = false;
  @property() accessor forcecharttype: ChartType | undefined;
  @property() type?: ChartType;
  @property() accessor description: string | undefined;
  @property({ type: Boolean, attribute: false }) isControlPanelOpen = false;
  @property({ type: Boolean, attribute: false }) isDataTableVisible = false;

  readonly captionBox: ParaCaptionBox;
  protected _paraViewRef = createRef<ParaView>();
  protected _controlPanelRef = createRef<ParaControlPanel>();
  protected _dataTableRef = createRef<DataTable>();
  private _slotLoader = new SlotLoader();
  protected log: Logger = getLogger("ParaChart");

  // protected _suppleteSettingsWith?: DeepReadonly<Settings>;
  protected _readyPromise: Promise<void>;
  protected _loaderPromise: Promise<void> | null = null;
  protected _loaderResolver: (() => void) | null = null;
  protected _loaderRejector: ((error?: Error) => void) | null = null;
  protected _styleManager!: StyleManager;
  protected _paraAPI!: ParaAPI;
  // allow _scrollyteller to be cleared with undefined after destroy() ===
  protected _scrollyteller: Scrollyteller | undefined;
  protected _tourBus: TourBus;
  protected _hasFocus = false;
  private _brailleTranslation = new BrailleTranslationService();
  private _activeBrailleProvider?: BrailleTranslationProvider;
  private _pollTimer: ReturnType<typeof setInterval> | undefined;
  protected _noticeCounts: Map<string, number> = new Map();

  constructor() {
    super();
    // No settings yet: the page's `config` arrives with each load
    // (runLoader()), and its CSS is read once the chart is in the page
    // (_readCss(), from connectedCallback())
    const globalState = new GlobalState({});
    // Create 2 ParaStates: one for the main chart, one for the explainer
    globalState.createParaState();
    globalState.createParaState();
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
    // A new manifest builds the config again, silently: the panel follows
    // its default-open setting, if the reader hasn't moved the panel
    this._paraState.onConfigReset(() => this._followDefaultOpen());
    this.captionBox = document.createElement('para-caption-box');
    this.captionBox.globalState = this._globalState;
    this.captionBox.parachart = this;

    this._tourBus = new TourBus(this._globalState.paraState, this.captionBox);

    this._loaderPromise = new Promise((resolve, reject) => {
      this._loaderResolver = resolve;
      this._loaderRejector = reject;
    });
    this._readyPromise = new Promise((resolve) => {
      this.addEventListener('paraviewready', async () => {
        this._paraAPI = new ParaAPI(this);
        resolve();
        // It's now safe to load a manifest
        // In headless mode, loadManifest() handles loading via willUpdate, so skip here
        if (this.manifest && !this.headless) {
          this.runLoader(this.manifest, this.manifestType, true, undefined, true, this.config).then(() => {
            this.log.info('ParaCharts fully initialized');
            this._scrollyteller = new Scrollyteller(this);
          });
        } else if (this.getElementsByTagName("table")[0]) {
          this.log.info(`loading from slot`);
          const table = this.getElementsByTagName("table")[0];
          const manifest = this.getElementsByClassName("manifest")[0] as HTMLElement;
          this._paraState.dataState = 'pending';
          if (table) {
            const loadresult = await this._slotLoader.findManifest(
              [table, manifest],
              "some-manifest",
              this.description
            )
            this.log.info('loaded manifest')
            if (loadresult.result === 'success') {
              await this.paraState.setManifest(loadresult.manifest!);
              // The chart's type is known now: data-chart-type for CSS
              this._afterManifest();
              this._paraState.dataState = 'complete';
              this._controlPanelRef.value?.descriptionPanel.positionCaptionBox();
              this._dataTableRef.value?.init();
              this._paraAPI = new ParaAPI(this);
              this._loaderResolver!();
            } else {
              //this.log.error(loadresult.error);
              this._paraState.dataState = 'error';
              this._paraState.dispatchEvent(new CustomEvent('manifestError'));
            }
          }
        }
        else {
          this.log.info("No datatable in slot")
          this._paraState.dataState = 'error';
          this._paraState.dispatchEvent(new CustomEvent('manifestError'));
        }
      });
    });
  }

  @queryAssignedElements({ flatten: true })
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

  get slotted() {
    return this._slotted;
  }

  get styleManager() {
    return this._styleManager;
  }

  get api() {
    return this._paraAPI;
  }

  /** @internal */
  async registerBrailleTranslationProvider(provider: BrailleTranslationProvider): Promise<void> {
    await this._brailleTranslation.register(provider);
    const shouldRefresh = this._activeBrailleProvider !== provider && Boolean(this._paraState.data);
    this._activeBrailleProvider = provider;
    if (shouldRefresh) {
      this._paraState.refreshParaView();
    }
  }

  /** @internal */
  translateBraille(text: string, grade: BrailleGrade): string {
    return this._brailleTranslation.translate(text, grade);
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

  private _stopPolling(): void {
    if (this._pollTimer !== undefined) {
      clearInterval(this._pollTimer);
      this._pollTimer = undefined;
    }
  }

  private _startPolling(): void {
    if (
      this._pollTimer !== undefined
      || !this.isConnected
      || this.headless
      || !this.manifest
      || this.manifestType !== 'url'
      || !Number.isFinite(this.pollInterval)
      || this.pollInterval <= 0
      || this._paraState.dataState !== 'complete'
    ) {
      return;
    }

    this._pollTimer = setInterval(() => {
      void this.runLoader(this.manifest, this.manifestType, true, undefined, true, this.config);
    }, this.pollInterval * 1000);
  }

  // CSS SETTINGS (lib/state/css_settings.ts): chart settings set in the
  // page's CSS as custom properties (--para-chart-font-family), read from
  // the chart's computed style, so selectors, inheritance from containers,
  // media queries, inline style, and style sheets from other origins all
  // work as CSS does. They go to both ParaStates (the chart and the
  // explainer) as the lowest of the author's layers, under the manifest's
  // settings (ParaState.setCssSettings()). Ignored values are warned about
  // in the console, naming the property. Series colors and symbols
  // (--para-series-N-color, --para-series-N-symbol) aren't settings: the
  // palette is added to each ParaState's palettes and chosen through the
  // CSS settings (color.colorPalette), so a manifest or the reader can
  // still choose another; the symbols replace the series symbols. Read in
  // connectedCallback(), again when the page's load event fires, and again
  // once a chart's data has loaded (_afterManifest()); a re-read that finds
  // nothing changed does nothing.
  private _cssSeries = '';
  private _cssWarned = new Set<string>();

  private _readCss() {
    if (!this.isConnected) return;
    const style = getComputedStyle(this);
    const getValue = (property: string) => style.getPropertyValue(property);
    const { settings, problems } = readCssSettings(getValue);
    const { palette, symbols, problems: symbolProblems } = readCssSeries(getValue);
    const series = JSON.stringify({ palette, symbols });
    const isNewSeries = series !== this._cssSeries;
    this._cssSeries = series;
    // Warned once, not again on each re-read
    const ignored = [...problems, ...symbolProblems];
    const warnings = ignored.map(describeCssProblem);
    for (const warning of warnings) {
      if (!this._cssWarned.has(warning)) this.log.warn(warning);
    }
    this._cssWarned = new Set(warnings);
    if (palette) settings['color.colorPalette'] ??= palette.key;
    for (const paraState of this._globalState.paraStates) {
      // Added, or replaced if a re-read found it changed. A copy for each
      // ParaState, since addPalette() adds the visit color to it.
      if (isNewSeries && palette) paraState.colors.addPalette(structuredClone(palette));
      if (isNewSeries && symbols) paraState.symbols.types = symbols;
      paraState.setCssSettings(settings, ignored);
    }
  }

  // After a manifest loads: the chart's type, as data-chart-type, so the
  // page's CSS can style each type (para-chart[data-chart-type="line"]);
  // the type is known only now, so the CSS is read again. (A
  // data- attribute, so as not to fight a `type` the page sets itself.)
  private _afterManifest() {
    const type = this._paraState.type;
    if (type && this.dataset.chartType !== type) {
      this.dataset.chartType = type;
      this._readCss();
    }
  }

  connectedCallback() {
    super.connectedCallback();
    this._startPolling();
    if (this._styleManager) {
      // Put back on the page: the rest was set up the first time, but the
      // saved preferences stopped with disconnectedCallback()
      this._startPreferences();
      return;
    }
    // The page's CSS settings, first, so the settings read below include
    // them; again once the page has loaded, in case a style sheet was late
    this._readCss();
    if (document.readyState !== 'complete') {
      window.addEventListener('load', () => this._readCss(), { once: true });
    }
    this._globalState.init();
    // Open or closed as the setting says; followed again whenever the
    // config may have changed (_followDefaultOpen())
    this._followDefaultOpen();
    this._injectFontFace('Atkinson Hyperlegible', hyperFont);
    // A variable font, so its weight range is declared: otherwise the browser
    // takes the file for weight 400 only, and chart.fontWeight 300 isn't light
    this._injectFontFace('Inter', interFont, '100 900');
    // Its letters are small for its size, so it's drawn larger: at 120%, its
    // capitals are about as tall as Atkinson Hyperlegible's
    this._injectFontFace('Indie Flower', indieFlowerFont, undefined, '120%');
    this._styleManager = new StyleManager();
    this.shadowRoot!.adoptedStyleSheets = [
      ...this.shadowRoot!.adoptedStyleSheets,
      this._styleManager.stylesheet
    ];
    // THE CHART'S OWN CSS VARIABLES. Everything below except the last three
    // declarations is set on the chart's <figure>, inside the shadow root,
    // not on the host, so the page's CSS can't reach them: the only way in
    // is the settings, each with its own derived custom property (--para-
    // and the setting's path, css_settings.ts). That's also why they need no
    // prefix. (There were page hooks here, --paracharts-*, and internal
    // --fizz-* and --para-* names; replaced 2026-12-17.)
    //
    // CAPTION TYPOGRAPHY AND HIGHLIGHT COLORS (Text Options): the setting's
    // value, or at its default, the built-in default for the property.
    const captionConfig = () => this._paraState.config.controlPanel.caption;
    const captionDefaults = defaultConfig.controlPanel.caption;
    const captionVar = <K extends keyof typeof captionDefaults>(
      key: K, cssDefault: string,
      format: (value: (typeof captionDefaults)[K]) => string = value => `${value}`
    ) => () => {
      const value = captionConfig()[key];
      return value === captionDefaults[key] ? cssDefault : format(value);
    };
    // The Control Panel's theme colors (controlPanel.themeColor,
    // themeColorLight, themeContrastColor), by edition (edition_theme.ts):
    // Fizz-branded, the free edition's colors unless the reader chose their
    // own; otherwise the setting.
    const themeVar = (key: ThemeColorKey) => () => themeColorValue({
      key,
      isFizzBranded: this._paraState.config.chart.isFizzBranded,
      value: this._paraState.config.controlPanel[key],
      isReaders: this._paraState.isReadersSetting(`controlPanel.${key}`),
    });
    // Each font's own value, from its setting
    const chartFontOwn = () => fontStack(this._paraState.config.chart.fontFamily);
    const captionFontOwn = captionVar('fontFamily', fontStack(captionDefaults.fontFamily), fontStack);
    // TEXT OPTIONS: a caption text property that can be "same as chart":
    // the chart's value while linked, else its own
    const captionLinkedVar = (isSame: () => boolean, own: () => string, chartValue: () => string) =>
      () => isSame() ? chartValue() : own();
    const chartDeclarations: Record<string, StyleManagerDeclarationValue> = {
      '--background-color': 'white',
      '--theme-color': themeVar('themeColor'),
      '--theme-color-light': themeVar('themeColorLight'),
      '--theme-contrast-color': themeVar('themeContrastColor'),
      // The Control Panel toggle's icon, by edition (edition_theme.ts): the
      // Fizz logo when Fizz-branded, which the page can't change; else the
      // page's --control-panel-icon, or the circle-i (control_panel.ts)
      '--toggle-icon': () => toggleIconValue(this._paraState.config.chart.isFizzBranded,
        cpanelIcon, cpanelIconAlt),
      // The Control Panel's gear buttons (lib/ui/gear.ts): the theme color.
      //
      // TEMPORARILY DISABLED: a dark-mode variant, the light theme color. It
      // works, but it assumes a dark Control Panel, and the panel has no dark
      // mode yet (its background stays white), so in dark mode it drew a
      // light gear on a light panel. Restore it with the panel's dark mode:
      //
      // '--gear-color': () => this._paraState.config.color.isDarkModeEnabled
      //   ? 'var(--theme-color-light)' : 'var(--theme-color)',
      '--gear-color': 'var(--theme-color)',
      // The closed Control Panel's toggle (control_panel.ts), which sits on
      // the chart: the theme color, or in dark mode the light theme color,
      // so it shows against the dark background
      '--toggle-color': () => this._paraState.config.color.isDarkModeEnabled
        ? 'var(--theme-color-light)'
        : 'var(--theme-color)',
      '--visited-color': () => this._paraState.colors.colorValue('visit'),
      '--visited-stroke-width': () =>
        this._paraViewRef.value?.documentView?.chartLayers.dataLayer.visitedStrokeWidth ?? 0,
      '--selected-color': 'var(--label-color)',
      '--chart-cursor': 'pointer',
      '--data-cursor': 'cell',
      // THE SEAL: the chart's text color, for the sealed chart (ParaView)
      // and caption area (caption.ts), and the caption area's background:
      // the label gray for the chart's theme and contrast, as in
      // ParaView._rootStyle(), and the chart's background, so the caption
      // reads as part of the chart and follows its dark mode, whatever the
      // page's colors (unless chart.isPageStyled)
      '--chart-text-color': () => {
        const { isDarkModeEnabled, contrastLevel } = this._paraState.config.color;
        return axisLineColor(isDarkModeEnabled, contrastLevel);
      },
      '--caption-background': () => this._paraState.config.color.backgroundColor || '#ffffff',
      '--caption-border': () => this._paraState.config.controlPanel.caption.hasBorder
        ? 'solid 2px var(--theme-color)'
        : 'none',
      // The caption box's columns (--caption-grid-template-columns) were set
      // here; the caption box now lays itself out from the exploration bar's
      // position (caption.ts). With the bar beside it, the caption's share of
      // the width (Captions & Descriptions Options), kept to 25-75%
      '--caption-share': () =>
        `${Math.min(75, Math.max(25, this._paraState.config.controlPanel.caption.captionShare))}%`,
      '--exploration-bar-display': () => this._paraState.config.controlPanel.isExplorationBarVisible
        ? 'flex'
        : 'none',
      '--chart-width': () => `${this._paraState.config.chart.width}px`,
      '--chart-height': () => `${this._paraState.config.chart.height}px`,
      // FONT UNIFICATION (Plan A): chart text family as a custom property,
      // consumed by `svg.canvas` in ParaView's static styles (it used to be an
      // inline style from ParaView._rootStyle()), from its setting
      '--chart-font-family': chartFontOwn,
      // The chart's own text sizes (in pt) are for a 16px base; its text
      // size base (chart.fontSize, px) scales them all, and low-vision mode
      // multiplies that by its own scale (ui.lowVisionFontScale)
      '--chart-font-scale': () => {
        const { chart, ui } = this._paraState.config;
        return chart.fontSize / 16 * (ui.isLowVisionModeEnabled ? ui.lowVisionFontScale : 1);
      },
      // TEXT OPTIONS: the chart's weight (also set inline on the chart's svg,
      // ParaView._rootStyle()) and spacing, which the caption can follow
      '--chart-font-weight': () => this._paraState.config.chart.fontWeight,
      '--chart-letter-spacing': () => `${this._paraState.config.chart.letterSpacing}em`,
      '--chart-word-spacing': () => `${this._paraState.config.chart.wordSpacing}em`,
      '--chart-title-font-size': () => this._paraState.config.chart.title.fontSize,
      '--chart-subtitle-font-size': () => this._paraState.config.chart.subtitle.fontSize,
      '--horiz-axis-title-font-size': () => this._paraState.config.axis.horiz.title.fontSize,
      '--vert-axis-title-font-size': () => this._paraState.config.axis.vert.title.fontSize,
      '--horiz-axis-tick-label-font-size': () => this._paraState.config.axis.horiz.ticks.labels.fontSize,
      '--vert-axis-tick-label-font-size': () => this._paraState.config.axis.vert.ticks.labels.fontSize,
      '--direct-label-font-size': () => this._paraState.config.chart.directLabelFontSize,
      // Leader lines from direct labels (.label-leader): their setting, or 6
      // in low-vision mode
      '--leader-line-width': () => this._paraState.config.ui.isLowVisionModeEnabled
        ? 6 : this._paraState.config.type.line.leaderLineWidth,
      // POPUPS: the text's size (popup.fontSize), and the opacity of the
      // background fill (popup.opacity; the other fills put it in their
      // color)
      '--popup-font-size': () => this._paraState.config.popup.fontSize,
      '--popup-opacity': () => this._paraState.config.popup.opacity,
      '--legend-label-font-size': () => this._paraState.config.legend.fontSize,
      '--bar-label-font-size': () => this._paraState.config.type.bar.labelFontSize,
      '--column-label-font-size': () => this._paraState.config.type.column.labelFontSize,
      '--waterfall-label-font-size': () => this._paraState.config.type.waterfall.labelFontSize,
      // CAPTION: consumed by ParaCaptionBox styles (caption.ts)
      // FONT UNIFICATION (Plan A): stacks now come from lib/common/fonts.ts
      // TEXT OPTIONS: "same as chart" (controlPanel.caption.is*SameAsChart)
      // gives the caption the chart's value; the caption's own is kept
      '--caption-font-family': captionLinkedVar(() => captionConfig().isFontSameAsChart,
        captionFontOwn, () => 'var(--chart-font-family)'),
      '--caption-font-size': captionLinkedVar(() => captionConfig().isSizeSameAsChart,
        captionVar('fontSize', '1em', value => `${value}px`),
        () => `${this._paraState.config.chart.fontSize}px`),
      '--caption-font-weight': captionLinkedVar(() => captionConfig().isWeightSameAsChart,
        captionVar('fontWeight', 'normal'), () => 'var(--chart-font-weight)'),
      '--caption-letter-spacing': captionLinkedVar(() => captionConfig().isLetterSpacingSameAsChart,
        captionVar('letterSpacing', 'normal', value => `${value}em`),
        () => 'var(--chart-letter-spacing)'),
      '--caption-word-spacing': captionLinkedVar(() => captionConfig().isWordSpacingSameAsChart,
        captionVar('wordSpacing', 'normal', value => `${value}em`),
        () => 'var(--chart-word-spacing)'),
      '--caption-line-height': captionLinkedVar(() => captionConfig().isLineHeightSameAsChart,
        captionVar('lineHeight', 'normal'),
        () => `${this._paraState.config.chart.lineHeight}`),
      '--caption-phrase-highlight-color': captionVar('phraseHighlightColor',
        'var(--theme-color-light)'),
      '--caption-word-highlight-color': captionVar('wordHighlightColor',
        'var(--theme-color)'),
      // The spoken word's text, readable on its background (word_highlight.ts)
      '--caption-word-highlight-text-color': () =>
        wordHighlightTextColor(captionConfig().wordHighlightColor, themeVar('themeColor')()),
    };
    if (this.tagName === 'PARA-CHART-AI') {
      chartDeclarations['--control-panel-icon'] = `url(${cpanelIconAlt})`;
    }
    // On the <figure> (see above); the host gets only how it lays out and
    // its base font
    this._styleManager.set('figure', chartDeclarations);
    this._styleManager.set(':host', {
      'display': 'block',
      'font-family': '"Trebuchet MS", Helvetica, sans-serif',
      'font-size': '1rem',
    });

    if (this._paraState.config.chart.isShowVisitedDatapointsOnly) {
      this._styleManager.set('.datapoint:not(.visited)', {
        'display': 'none'
      });
      this._styleManager.set('.leg-right', {
        'display': 'none'
      });
    }
    this._styleManager.update();
    // The reader's saved preferences, applied here, before the chart's
    // first render (see _startPreferences()). After the style manager,
    // which the setting changes they announce use; before the fonts below,
    // so the fonts loaded are the reader's (Dyslexia mode's, their caption
    // font), not the defaults they replace.
    this._startPreferences();
    // Ensure webfonts are actually loaded before initial measurements.
    // Use a small timeout as a safety cap so we don't hang forever.
    if (document.fonts && document.fonts.load) {
      // FONT UNIFICATION (Plan A): load the primary family of each stack
      // (e.g. "Comic Sans MS" for "Comic Sans"), and the caption family too,
      // not only the chart family
      const family = primaryFamily(this._paraState.config.chart.fontFamily);
      const captionFamily = primaryFamily(this._paraState.config.controlPanel.caption.fontFamily);
      const loads = [
        // representative sizes so glyph metrics are available
        document.fonts.load(`16px "${family}"`).catch(() => { }),
        document.fonts.load(`16px "${captionFamily}"`).catch(() => { }),
        document.fonts.load('16px "Atkinson Hyperlegible"').catch(() => { }),
        document.fonts.load('16px "Inter"').catch(() => { }),
        document.fonts.load('36pt "Braille36 US"').catch(() => { })
      ];
      const timeout = new Promise(resolve => setTimeout(resolve, 500));
      Promise.race([Promise.all(loads), timeout]).then(() => {
        // Trigger a remeasure/re-render once fonts are ready (or timeout).
        this._paraViewRef.value?.requestUpdate();
      }).catch(() => { /* ignore */ });
    }
  }

  disconnectedCallback(): void {
    this._stopPolling();
    // Off the page: the saved preferences stop following the system (dark
    // mode, reduced motion, and so on) and the settings; started again if
    // the chart comes back (connectedCallback())
    this._preferenceManager?.destroy();
    this._preferenceManager = undefined;
    this._paraState.preferences = null;
    super.disconnectedCallback();
  }

  // SAVED PREFERENCES, BEFORE THE FIRST RENDER. The reader's saved
  // preferences (UserPreferenceManager) are applied here, from
  // connectedCallback(), so the chart's first render already uses them.
  //
  // They used to be started by <para-view>, in its connectedCallback().
  // But <para-view> is created and attached by this chart's own first
  // render, after Lit has marked this chart updated, and applying the
  // preferences changes the chart's config (and its contrast warnings),
  // which this chart listens to. So every chart rendered twice: first with
  // the defaults, then again with the reader's preferences, and Lit warned
  // "Element para-chart scheduled an update ... after an update completed".
  // It happened even with nothing saved, since working out the preferences
  // (_resolve(): the system's dark mode, contrast, and so on) writes the
  // config too. (src/tests/unit/parachart/single_render.test.ts)
  //
  // The manager is the chart's state's (paraState.preferences, which init()
  // sets), and <para-view> uses it from there.
  //
  // Both are private, not protected: ParaChart is exported, so protected
  // members become part of the public API (etc/paracharts.api.md), and
  // UserPreferenceManager isn't exported. Nothing subclasses ParaChart.
  private _preferenceManager?: UserPreferenceManager;

  private _startPreferences() {
    if (this._preferenceManager) return;
    this._preferenceManager = new UserPreferenceManager(this._paraState);
    this._preferenceManager.init();
  }

  willUpdate(changedProperties: PropertyValues<this>) {
    // DOWNLOADED VOICES: offered from the attributes, for the whole page. The
    // same locations again change nothing (offer.ts); attributes never
    // withdraw an offer. Not in headless mode, which doesn't speak.
    if ((changedProperties.has('voicesModelsUrl') || changedProperties.has('voicesRuntimeUrl')
        || changedProperties.has('voicesAllowInsecureHttp'))
      && this.voicesModelsUrl && this.voicesRuntimeUrl && !this.headless) {
      offerDownloadedVoices({ modelsUrl: this.voicesModelsUrl, runtimeUrl: this.voicesRuntimeUrl,
        allowInsecureHttp: this.voicesAllowInsecureHttp });
    }
    // The caption box is its own element, moved in and out of the Control
    // Panel, so it doesn't redraw with this one: tell it the panel opened or
    // closed (it shows the exploration bar, empty, only while it's open)
    if (changedProperties.has('isControlPanelOpen')) {
      this.captionBox?.requestUpdate();
    }
    const pollingChanged = changedProperties.has('manifest')
      || changedProperties.has('manifestType')
      || changedProperties.has('pollInterval');
    if (pollingChanged) {
      this._stopPolling();
    }
    // Don't load a manifest before the paraview has rendered
    if (changedProperties.has('manifest') && this.manifest !== '' && this._paraViewRef.value) {
      // console.log(`manifest changed: ${this.manifest}`);
      this._loaderPromise = new Promise((resolve, reject) => {
        this._loaderResolver = resolve;
        this._loaderRejector = reject;
      });
      this.runLoader(this.manifest, this.manifestType, true, undefined, true, this.config);
      this.dispatchEvent(new CustomEvent('manifestchange', { bubbles: true, composed: true, cancelable: true }));
    }
    // The page's settings: the author's, so they rebuild the config's
    // page layer, and are never saved as the reader's preferences
    if (changedProperties.has('config')) {
      this._paraState.setPageSettings(this.config);
      // Silent before a chart has loaded, so no settingDidChange: the
      // panel follows its default-open setting here
      this._followDefaultOpen();
    }
    if (pollingChanged) {
      this._startPolling();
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

  // `weight`: the font-weight descriptor, for a variable font's range
  // ('100 900'); left out, the face is the normal weight. `sizeAdjust`: how
  // large to draw it at any font size, for one that looks small or large
  // beside the others. (Safari before 17 ignores it.)
  protected _injectFontFace(family: string, url: string, weight?: string, sizeAdjust?: string) {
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
        src: url("${url}") format('woff2');${weight ? `
        font-weight: ${weight};` : ''}${sizeAdjust ? `
        size-adjust: ${sizeAdjust};` : ''}
      }`);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, fontFaceSheet];
    }
  }

  async runLoader(
    manifestInput: string,
    manifestType: SourceKind,
    forceType = true,
    description?: string,
    resetSettings = true,
    inputSettings?: SettingsInput,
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
      await this._paraState.setManifest(manifest, data, resetSettings, inputSettings);
      // The chart's type may have changed: data-chart-type for CSS
      this._afterManifest();
      this._paraState.dataState = 'complete';
      // NB: cpanel doesn't exist in headless mode
      this._controlPanelRef.value?.descriptionPanel.positionCaptionBox();
      this._dataTableRef.value?.init();
      // this._paraAPI = new ParaAPI(this);
      await this._tourBus.sendContextPayload();
      this._loaderResolver!();
    } catch (error) {
      this.log.error(error instanceof Error ? error.message : String(error));
      this._paraState.dataState = 'error';
      this._paraState.dispatchEvent(new CustomEvent('manifestError'));
      this._loaderRejector!(error instanceof Error ? error : new LoadError(LoadErrorCode.UNKNOWN, String(error)));
      this._paraViewRef.value?.rejectJimReady();
    }

    if (this.api) {
      // this should be called after chart is rendered, as final step
      this.enableScrollytelling();
    }
    this._startPolling();
  }

  // The Control Panel open or closed as controlPanel.isControlPanelDefaultOpen
  // says, whenever the setting arrives or changes, unless the reader has
  // opened or closed the panel themselves (panel_open.ts). The setting can
  // come after the chart connects: the page's config property, a manifest's
  // settings, CSS read late.
  protected _appliedDefaultOpen?: boolean;

  protected _followDefaultOpen() {
    const next = followDefaultOpen(
      { open: this.isControlPanelOpen, applied: this._appliedDefaultOpen },
      this._paraState.config.controlPanel.isControlPanelDefaultOpen);
    this._appliedDefaultOpen = next.applied;
    if (next.open !== this.isControlPanelOpen) this.isControlPanelOpen = next.open;
  }

  settingDidChange(path: string, oldValue?: ConfigSetting, newValue?: ConfigSetting) {
    this.log.info('setting did change:', path, '=', newValue, `(was ${oldValue})`);
    if (path === 'controlPanel.isControlPanelDefaultOpen') this._followDefaultOpen();
    // Update the style manager before the paraview so, e.g., any font scale
    // change can take effect ...
    this._styleManager.update();
    this._paraViewRef.value?.settingDidChange(path, oldValue, newValue);
    if (this.paraState.chartInfo) {
      this.postNotice(path, newValue);
    }
    this.captionBox.settingDidChange(path, oldValue, newValue);
    // ... then update it again to pick up any changed values from the view tree
    this._styleManager.update();
    if (path.startsWith('description.')) {
      this._paraState.setCaption();
    }
  }

  postNotice(key: string, value: any) {
    if (!this.paraView) {
      return;
    }
    this._noticeCounts.set(key, (this._noticeCounts.get(key) ?? 0) + 1);
    setTimeout(() => {
      this._noticeCounts.clear();
    }, NOTICE_COUNTS_CLEAR_TIMEOUT_MS);
    const noticeCount = this._noticeCounts.get(key)!;
    this.paraView.noticePosted(key, value, noticeCount);
    this.paraView.documentView?.noticePosted(key, value, noticeCount);
    this._globalState.paraState.chartInfo.noticePosted(key, value, noticeCount);
    this._controlPanelRef.value?.noticePosted(key, value, noticeCount);
    this.captionBox.noticePosted(key, value, noticeCount);
    this.dispatchEvent(
      new CustomEvent('paranotice', { detail: { key, value }, bubbles: true, composed: true }));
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
            ${ref(this._dataTableRef)}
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
  // Scrollytelling functionality
  */


  /**
   * Enable scrollytelling with the given options
   * This should be called after charts and scrolly DOM are rendered.
   */
  enableScrollytelling(
    options: ScrollytellerOptions = {}
  ): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    if (this._paraState.config.scrollytelling.isScrollytellingEnabled) {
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

declare global {
  interface HTMLElementTagNameMap {
    'para-chart': ParaChart;
  }
}
