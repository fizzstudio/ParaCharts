// MINIMAL OPTIONS: the dialog opened by the gear beside "Minimal mode" on
// the Chart tab. A summary of the values Minimal mode applies (its own
// ui.minimal.* settings), grouped by the options dialog that has the
// settings they set (minimal_summary.ts): Symbol Options, Popup Options, and
// so on. Each group has a gear that opens that dialog over this one, with
// the controls Minimal mode sets outlined (ParaControlPanel.
// openSettingsDialog). While Minimal mode is on, a change made there is
// saved as the mode's own value (ParaView._writeBackToMinimal), so the
// gears work only then; the Minimal mode checkbox is at the top. A gear is
// also off where the chart has no such dialog (axes on a pie chart, line
// widths on anything but line charts).
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, since
// its gears switch tabs to open other tabs' dialogs over it.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton, gearIcon, panelButtonStyles } from '../../ui';
import { resetSettings } from './dialog_reset';
import { MINIMAL_GROUPS, minimalHighlights, formatSettingValue, type MinimalGroup,
  type SettingDisplayMeta } from '../../state/minimal_summary';
import { configMetadata } from '../../config/config_metadata';
import { gridlineSummary } from '../gridline_choice';
import type { ConfigGroup, ConfigSetting } from '../../config/config_types';
import { SettingsManager } from '../../state/settings_manager';
import type { ParaControlPanel } from '../control_panel';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// Minimal mode's own settings' metadata, for their labels and how their
// values show
const MINIMAL_META = (configMetadata['ui.minimal'] as unknown as {
  settings: Record<string, SettingDisplayMeta & { label?: string }>;
}).settings;

/**
 * The Minimal Options dialog: the Minimal mode checkbox, then Minimal mode's
 * values grouped by options dialog, each with a gear, and Reset to defaults.
 * @public
 */
@customElement('para-minimal-dialog')
export class MinimalDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /** The Control Panel, which opens the options dialogs */
  @property({ attribute: false }) controlPanel?: ParaControlPanel;

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, panelButtonStyles, css`
    fizz-dialog {
      --item-gap: 0.5rem;
    }
    p {
      margin: 0;
    }
    /* One column of disclosures, a faint line under each, closed at
       first. Wide enough that names and values rarely wrap. */
    .groups {
      align-self: stretch;
      min-width: 28rem;
      display: flex;
      flex-direction: column;
    }
    .group {
      border-block-end: 1px solid color-mix(in srgb, currentColor 15%, transparent);
      padding-block: 0.3rem;
    }
    .group summary {
      cursor: pointer;
      font-weight: bold;
    }
    /* Inside, indented under the title: each setting's name and value in
       two aligned columns, then the button for its dialog */
    .group-body {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.4rem;
      margin: 0.3rem 0 0.2rem 1.2rem;
    }
    dl {
      display: grid;
      grid-template-columns: max-content auto;
      gap: 0.1rem 1rem;
      margin: 0;
      line-height: 1.3;
    }
    dt::first-letter {
      text-transform: capitalize;
    }
    dd {
      margin: 0;
      font-weight: bold;
    }
    /* "Open Spacing Options", with the gear icon before it */
    button.open-dialog {
      display: inline-flex;
      align-items: center;
      gap: 0.35em;
    }
    button.open-dialog svg {
      width: 1.1em;
      height: 1.1em;
      color: var(--para-gear-color, var(--fizz-theme-color, navy));
    }
    button.open-dialog:disabled {
      opacity: 0.5;
      cursor: default;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // Minimal mode's checkbox, at the top (also on the Chart tab)
    this._paraState.settingControls.insert('ui.isMinimalModeEnabled');
  }

  // One of Minimal mode's values, as its control would show it. The
  // gridline widths ('0 2': at rest, on hover) as Axes and Grid Options
  // shows them: hidden, on hover, or always, with the width.
  protected _value(own: string): string {
    const l10n = this._globalState.l10n;
    const value = SettingsManager.get(`ui.minimal.${own}`,
      this._paraState.config as unknown as ConfigGroup) as ConfigSetting;
    if (own === 'horizGridlineWidth' || own === 'vertGridlineWidth') {
      const axes = (k: string) => l10n.localize(`cpanel.tabs.chart.axes_dialog.${k}`);
      return gridlineSummary(String(value),
        { hidden: axes('hidden'), hover: axes('on_hover'), always: axes('always') });
    }
    return formatSettingValue(MINIMAL_META[own], value,
      l10n.localize('cpanel.tabs.chart.minimal_dialog.on'),
      l10n.localize('cpanel.tabs.chart.minimal_dialog.off'));
  }

  protected _renderGroup(group: MinimalGroup, isModeOn: boolean) {
    const l10n = this._globalState.l10n;
    const title = l10n.localize(group.title);
    const canOpen = isModeOn && !!this.controlPanel?.hasSettingsDialog(group.dialog);
    // A disclosure named for the dialog: its settings' names and values,
    // then a button that opens the dialog. The button is inside, not in the
    // summary: the summary is itself a button, and a button inside one
    // doesn't work well with screen readers.
    return html`
      <details class="group">
        <summary>${title}</summary>
        <div class="group-body">
          <dl>
            ${group.own.map(own => html`
              <dt>${l10n.localize(MINIMAL_META[own]?.label ?? own)}</dt>
              <dd>${this._value(own)}</dd>
            `)}
          </dl>
          <!-- Opens the dialog with these settings' controls highlighted -->
          <button class="open-dialog" ?disabled=${!canOpen}
            @click=${() => this.controlPanel?.openSettingsDialog(group.dialog, minimalHighlights(group.own))}
          >${gearIcon}<span>${l10n.localize('cpanel.tabs.chart.minimal_dialog.open')} ${title}</span></button>
        </div>
      </details>
    `;
  }

  render() {
    const l10n = this._globalState.l10n;
    const isModeOn = this._paraState.config.ui.isMinimalModeEnabled;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.minimal_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        ${this._paraState.settingControls.info('ui.isMinimalModeEnabled')?.render()}
        <p>${l10n.localize(isModeOn
          ? 'cpanel.tabs.chart.minimal_dialog.intro'
          : 'cpanel.tabs.chart.minimal_dialog.intro_off')}</p>
        <div class="groups">
          ${MINIMAL_GROUPS.map(group => this._renderGroup(group, isModeOn))}
        </div>
      </fizz-dialog>
    `;
  }

  // Every one of Minimal mode's values back to its default;
  // UserPreferenceManager forgets the saved values
  protected _resetToDefaults() {
    resetSettings(this._paraState, MINIMAL_GROUPS.flatMap(g => g.own.map(own => `ui.minimal.${own}`)));
  }

  /**
   * Show the dialog
   */
  async show() {
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-minimal-dialog': MinimalDialog;
  }
}
