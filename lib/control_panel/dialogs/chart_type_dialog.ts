// CHART TYPE OPTIONS: the dialog opened by the Chart tab's options button,
// named for the chart type ("Line options"; "Chart options" for a type with
// no name in the locale), holding the options that belong to this chart's type
// alone: a pie's ring thickness and explode, a line's width and symbols, a
// scatter plot's trend line, a histogram's bins, and so on. They used to sit
// on the Chart tab itself, where each chart type added its own, so the tab
// changed shape from one chart type to the next.
//
// Each chart type inserts its own controls (BaseChartInfo._addSettingControls()
// and its overrides in lib/chart_types/), all with the parentView
// 'controlPanel.tabs.chart.chart'; this dialog shows that view, plus a way
// into Symbol Options: a gear beside "Show symbols" where a chart type has
// that checkbox (line charts), or a button where its points are always
// symbols (scatter). Bar, column, and waterfall charts have none, and then
// the Chart tab shows no button (ChartPanel).

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, DIALOG_SLIDER_OPTIONS, resetButton, settingWithGear, gearStyles } from '../../ui';
// Symbol Options, opened by the gear beside "Show symbols"
import { SymbolsDialog } from './symbols_dialog';
import { resetViews } from './dialog_reset';
// Pies and donuts: which slices are exploded
import { PastryChartInfo } from '../../chart_types/pastry_chart';
import { explodedSlices, withSlice } from '../../view/layers/data/chart_type/exploded_slices';
import { SettingsManager } from '../../state/settings_manager';
import type { ConfigGroup } from '../../config/config_types';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

/** The view every chart type's own controls are inserted into */
export const CHART_TYPE_VIEW = 'controlPanel.tabs.chart.chart';

// A chart type's settings for its labels (pies' and donuts'), a section of
// their own
const LABELS_VIEW = `${CHART_TYPE_VIEW}.labels`;

// The "Show symbols" checkbox, which gets a gear for Symbol Options
const SHOW_SYMBOLS = 'chart.isDrawSymbols';

// Chart types whose points are always symbols, with no "Show symbols"
// checkbox: a Symbol Options button instead of the gear
const ALWAYS_SYMBOL_TYPES: readonly string[] = ['scatter'];

/**
 * The text for this chart type's options: `key`'s "{type}" filled in with
 * the type's name ("line options"), or `fallbackKey`'s text ("chart
 * options") when the locale has no name for the type. With `title`, the
 * name's first letter is capitalized, for the dialog's title ("Line Options").
 */
export function chartTypeOptionsText(
  localize: (path: string) => string, type: string,
  key: string, fallbackKey: string, title = false,
): string {
  const name = localize(`cpanel.tabs.chart.chart_type_names.${type}`);
  if (typeof name !== 'string') return localize(fallbackKey);
  const shown = title ? name.charAt(0).toLocaleUpperCase() + name.slice(1) : name;
  return localize(key).replace('{type}', shown);
}

/**
 * The Chart Type Options dialog: this chart type's own options, with Reset
 * to defaults.
 * @public
 */
@customElement('para-chart-type-settings-dialog')
export class ChartTypeSettingsDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();
  protected _symbolsDialogRef = createRef<SymbolsDialog>();

  // The controls of the dialog this one renders, Symbol Options, registered
  // by whatever renders this one, before it renders (SettingControlContainer
  // explains why). This dialog's own controls are the chart type's,
  // inserted by the chart type itself (lib/chart_types/).
  static registerControls(paraState: ParaState) {
    SymbolsDialog.registerControls(paraState);
  }

  static styles = [dialogLayoutStyles, gearStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* The Symbol Options button (scatter charts), capitalized like the
       controls' labels */
    button::first-letter,
    legend::first-letter {
      text-transform: capitalize;
    }
    fieldset {
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
    }
    /* The slices to explode: scrolls if there are many */
    .slices {
      list-style: none;
      margin: 0;
      padding: 0.2rem;
      max-height: 10rem;
      overflow-y: auto;
      align-self: stretch;
    }
    fieldset > para-slider-setting-control {
      align-self: stretch;
    }
  `];

  render() {
    const l10n = this._globalState.l10n;
    // "Show symbols", when this chart type inserted it into this view
    const symbols = this._paraState.settingControls.info(SHOW_SYMBOLS);
    const hasSymbols = symbols?.parentView === CHART_TYPE_VIEW;
    const labels = this._paraState.settingControls.getContent(LABELS_VIEW, [], { slider: DIALOG_SLIDER_OPTIONS });
    const alwaysSymbols = ALWAYS_SYMBOL_TYPES.includes(this._paraState.type);
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        .closeLabel=${this._closeText}
        heading=${chartTypeOptionsText(path => l10n.localize(path), this._paraState.type,
          'cpanel.tabs.chart.chart_type_dialog.title_for',
          'cpanel.tabs.chart.chart_type_dialog.title', true)}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this._okText },
        ]}
      >
        <!-- This chart type's options, but "Show symbols" (chart types that
             draw symbols, such as line charts, insert it): that comes last,
             with a gear for Symbol Options -->
        ${this._paraState.settingControls.getContent(CHART_TYPE_VIEW, [SHOW_SYMBOLS, ...this._explodePaths])}
        ${this._renderExplode()}
        ${labels.length
          ? html`
            <fieldset>
              <legend>${l10n.localize('cpanel.tabs.chart.pastry_labels')}</legend>
              ${labels}
            </fieldset>`
          : ''}
        ${hasSymbols
          // "Symbols", without "show": beside its gear it reads as a
          // switch, like the Chart tab's Popups, Crosshair and Legend
          ? settingWithGear(symbols!.render({ labelKey: 'cpanel.tabs.chart.symbols' }),
              l10n.localize('cpanel.gear.symbols'),
              () => this._symbolsDialogRef.value?.show())
          : ''}
        ${alwaysSymbols
          ? html`
            <button @click=${() => this._symbolsDialogRef.value?.show()}>
              ${l10n.localize('cpanel.gear.symbols')}
            </button>`
          : ''}
      </fizz-dialog>
      <!-- Outside fizz-dialog: a dialog of its own, opened over this one -->
      <para-symbols-dialog
        ${ref(this._symbolsDialogRef)}
        .globalState=${this._globalState}
      ></para-symbols-dialog>
    `;
  }

  // The settings in the exploded slices' section, on a pie or donut
  protected get _explodePaths(): string[] {
    const info = this._paraState.chartInfo;
    return info instanceof PastryChartInfo ? [info.explodePath, `${info.explodePath}Distance`] : [];
  }

  // EXPLODED SLICES: a checkbox for each slice, by its name, and how far
  // they move out. Built by hand, since the setting is one string of slice
  // numbers (exploded_slices.ts).
  protected _renderExplode() {
    const info = this._paraState.chartInfo;
    if (!(info instanceof PastryChartInfo)) return '';
    const [path, distance] = this._explodePaths;
    const setting = SettingsManager.get(path, this._paraState.config as unknown as ConfigGroup) as string;
    const exploded = explodedSlices(setting);
    return html`
      <fieldset>
        <legend>${this._globalState.l10n.localize('cpanel.tabs.chart.pastry_explode')}</legend>
        <ul class="slices">
          ${info.sliceNames.map((name, i) => html`
            <li>
              <label>
                <input type="checkbox" .checked=${exploded.includes(i)}
                  @change=${(e: Event) => this._explode(path, i, (e.target as HTMLInputElement).checked)}>
                ${name}
              </label>
            </li>`)}
        </ul>
        ${this._paraState.settingControls.info(distance)?.render(DIALOG_SLIDER_OPTIONS)}
      </fieldset>
    `;
  }

  // One slice checked or unchecked
  protected _explode(path: string, slice: number, isExploded: boolean) {
    this._paraState.updateConfig(draft => {
      const config = draft as unknown as ConfigGroup;
      SettingsManager.set(path, withSlice(SettingsManager.get(path, config) as string, slice, isExploded), config);
    });
  }

  // This chart type's options back to its defaults (resetViews() uses the
  // chart type's own defaults where it has them)
  protected _resetToDefaults() {
    resetViews(this._paraState, [CHART_TYPE_VIEW, LABELS_VIEW]);
  }

  /**
   * Show the dialog
   */
  /** Whether this chart type draws symbols, so Symbol Options applies */
  get hasSymbols(): boolean {
    return this._paraState.settingControls.info(SHOW_SYMBOLS)?.parentView === CHART_TYPE_VIEW
      || ALWAYS_SYMBOL_TYPES.includes(this._paraState.type);
  }

  /** Open Symbol Options on its own (from the Chart Style dialog) */
  showSymbolsDialog() {
    return this._symbolsDialogRef.value?.show();
  }

  async show() {
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-chart-type-settings-dialog': ChartTypeSettingsDialog;
  }
}
