
import { ParaComponent } from '../../components';
// panelButtonStyles: the Export and Import buttons look like the panel's
// (No Reset button: the settings it reset, the Control Panel's look, moved
// to Control Panel Settings, control_panel_dialog.ts)
import { dialogLayoutStyles, panelButtonStyles } from '../../ui';
import { resetAll, previewResetAll, resetChosen } from './dialog_reset';
// Reading the Custom setting field's `path: value`
import { parseCustomSetting } from '../custom_setting';
import { SettingsManager } from '../../state/settings_manager';
import type { ConfigGroup } from '../../config/config_types';
import { Logger, getLogger } from '@fizz/logger';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css, nothing } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { UserPreferenceManager } from '../../state/preference_manager';
// The chart's settings as a file, for debugging, compared against the defaults
import { chartSettingsFile } from '../../state/chart_settings_export';
import { defaultConfig } from '../../config/config_defaults';
// What became of the settings from the page's CSS, for its section
import { cssSettingsReport, type CssSettingsReport } from '../../state/css_settings';
// The type for the ref; the bare import registers the element
import { type ImportPreferencesDialog } from './import_preferences_dialog';
import './import_preferences_dialog';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * The Preferences dialog (was Advanced Settings): the user's saved
 * preferences (export and import), Custom setting, Reset all, and a
 * snapshot of the chart's settings for problem reports, opened by
 * the Controls tab's "Preferences" button. The Control Panel's own look (tab
 * label style, plain tabs, panel colors) is in Control Panel Settings
 * (control_panel_dialog.ts). The class, tag and string keys keep their
 * "advanced controls" names.
 * @public
 */
@customElement('para-advanced-control-settings-dialog')
export class AdvancedControlSettingsDialog extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Controls tab): it shows config, the setting
  // controls, and its own properties and state (the import's status and
  // preview); preferences are read when importing or exporting.
  static rendersOnStateReads = true;

  private log: Logger = getLogger("AdvancedControlSettingsDialog");
  protected _dialogRef = createRef<Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  // The hidden file picker for Import, and the message announced after an
  // export or import
  protected _importInputRef = createRef<HTMLInputElement>();
  // The confirmation dialog, which lists the changes an import would make
  protected _importDialogRef = createRef<ImportPreferencesDialog>();
  // Shown in a role="status" paragraph, so screen readers announce it; empty
  // hides the paragraph
  @state() protected _preferenceStatus = '';
  // The same, for the chart settings export
  @state() protected _chartSettingsStatus = '';

  /**
   * Redraws the chart, set by the Controls tab. Custom setting and Reset
   * all call it, since many settings (the axes, for one) only take effect
   * when the chart is drawn again.
   */
  @property({ attribute: false }) rebuildChart?: () => void;

  /**
   * The settings the modes hold for now (ParaView.modeHeldPaths), set by
   * the Controls tab; Reset all's list leaves them out
   */
  @property({ attribute: false }) modeHeldPaths?: () => string[];

  // RESET ALL: its confirmation dialog, the Import Preferences dialog with
  // Reset all's strings
  protected _resetDialogRef = createRef<ImportPreferencesDialog>();

  // CUSTOM SETTING: what's typed in the field, and the message after Apply
  // (announced, like _preferenceStatus)
  @state() protected _customText = '';
  @state() protected _customStatus = '';
  // RESET ALL: the message after it
  @state() protected _resetStatus = '';
  // Every setting changed with Custom setting, so Reset all can put each
  // back, including those no control shows
  protected _customPaths = new Set<string>();

  static styles = [dialogLayoutStyles, panelButtonStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* A bordered column of hint, buttons and status, capped in width: Your
       preferences, Custom setting, Reset all and Chart settings */
    .panel-group {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
      max-width: 28rem;
    }
    .panel-group legend::first-letter,
    .panel-group button::first-letter {
      text-transform: capitalize;
    }
    .panel-group .hint {
      margin: 0;
      font-size: 0.9em;
    }
    .preference-buttons {
      display: flex;
      gap: 0.5rem;
    }
    .preference-status {
      margin: 0;
    }
    /* No gap left by an empty status line before the first export or
       import (or Apply, or Reset all) */
    .preference-status:empty {
      display: none;
    }
    /* The Custom setting field and its Apply button on one line, the field
       taking the room; setting paths read better in a fixed-width face */
    .custom-row {
      display: flex;
      gap: 0.5rem;
      align-self: stretch;
    }
    .custom-row input {
      flex: 1;
      min-width: 0;
      font-family: ui-monospace, Menlo, Consolas, monospace;
    }
    /* Settings from CSS: one setting per line, its property and value in a
       fixed-width face, what became of it after them */
    .css-list {
      margin: 0;
      padding-inline-start: 1.2em;
      font-size: 0.9em;
    }
    .css-list code {
      font-family: ui-monospace, Menlo, Consolas, monospace;
      overflow-wrap: anywhere;
    }
    .css-heading {
      margin: 0;
      font-size: 0.9em;
      font-weight: bold;
    }
    .css-heading::first-letter {
      text-transform: capitalize;
    }
  `];

  // No settings controls of its own to insert: the Control Panel's look is
  // in Control Panel Settings, and the caption and exploration bar settings
  // in Captions & Descriptions Options (caption_dialog.ts)

  // Your preferences (export and import), Custom setting and Reset all,
  // with the Import Preferences dialog beside them
  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.title')}
        .buttons=${[
          // OK only: the Reset button reset the Control Panel's look, now in
          // Control Panel Settings
          {tag: 'ok', text: this.btnText}]}
      >
        <!-- Save the user's preferences to a file, or replace them with one -->
        <fieldset id="preferences" class="panel-group">
          <legend>${l10n.localize('cpanel.tabs.controls.advanced_dialog.preferences')}</legend>
          <p class="hint">${l10n.localize('cpanel.tabs.controls.advanced_dialog.preferences_hint')}</p>
          <div class="preference-buttons">
            <button @click=${() => this._exportPreferences()}>
              ${l10n.localize('cpanel.tabs.controls.advanced_dialog.export_preferences')}
            </button>
            <!-- Opens the hidden file picker below; the import starts when a
                 file is chosen -->
            <button @click=${() => this._importInputRef.value?.click()}>
              ${l10n.localize('cpanel.tabs.controls.advanced_dialog.import_preferences')}
            </button>
            <input
              ${ref(this._importInputRef)}
              type="file"
              accept=".json,application/json"
              hidden
              @change=${(e: Event) => this._importPreferences(e.target as HTMLInputElement)}
            >
          </div>
          <p role="status" class="preference-status">${this._preferenceStatus}</p>
        </fieldset>
        <!-- Any setting by its path, for this session only. A form, so
             Enter in the field applies too.
             TODO: type-ahead: after "axis." offer horiz and vert, and so on
             down to the setting; after the colon offer its values (true and
             false, a radio's or dropdown's options). configMetadata has the
             groups, settings, types and control options. See
             _ignore/ai/claude/minimal-mode-plan.md. -->
        <fieldset id="custom-setting" class="panel-group">
          <legend>${l10n.localize('cpanel.tabs.controls.advanced_dialog.custom_setting')}</legend>
          <p class="hint" id="custom-setting-hint">${l10n.localize('cpanel.tabs.controls.advanced_dialog.custom_setting_hint')}</p>
          <form class="custom-row" @submit=${(e: Event) => { e.preventDefault(); this._applyCustomSetting(); }}>
            <input
              id="custom-setting-input"
              type="text"
              spellcheck="false"
              autocomplete="off"
              aria-label=${l10n.localize('cpanel.tabs.controls.advanced_dialog.custom_setting')}
              aria-describedby="custom-setting-hint"
              placeholder="axis.vert.line.isDrawAxisLine: false"
              .value=${this._customText}
              @input=${(e: Event) => { this._customText = (e.target as HTMLInputElement).value; }}
            >
            <button type="submit">${l10n.localize('cpanel.tabs.controls.advanced_dialog.apply')}</button>
          </form>
          <p role="status" class="preference-status">${this._customStatus}</p>
        </fieldset>
        <!-- Settings back to their defaults, chosen in a confirmation
             dialog that lists them all -->
        <fieldset id="reset-all" class="panel-group">
          <legend>${l10n.localize('cpanel.tabs.controls.advanced_dialog.reset_all')}</legend>
          <p class="hint">${l10n.localize('cpanel.tabs.controls.advanced_dialog.reset_all_hint')}</p>
          <button @click=${() => this._resetAll()}>
            ${l10n.localize('cpanel.tabs.controls.advanced_dialog.reset_all')}
          </button>
          <p role="status" class="preference-status">${this._resetStatus}</p>
        </fieldset>
        <!-- Save the chart's current settings to a file, for debugging: a
             snapshot to send with a problem report, not for importing -->
        <fieldset id="chart-settings" class="panel-group">
          <legend>${l10n.localize('cpanel.tabs.controls.advanced_dialog.chart_settings')}</legend>
          <p class="hint">${l10n.localize('cpanel.tabs.controls.advanced_dialog.chart_settings_hint')}</p>
          <button @click=${() => this._exportChartSettings()}>
            ${l10n.localize('cpanel.tabs.controls.advanced_dialog.export_chart_settings')}
          </button>
          <p role="status" class="preference-status">${this._chartSettingsStatus}</p>
        </fieldset>
        ${this._renderCssSettings()}
      </fizz-dialog>
      <!-- Outside fizz-dialog: it's a dialog of its own, opened over this
           one by _importPreferences() -->
      <para-import-preferences-dialog
        ${ref(this._importDialogRef)}
        .globalState=${this._globalState}
      ></para-import-preferences-dialog>
      <!-- The same dialog, confirming Reset all: opened by _resetAll() -->
      <para-import-preferences-dialog
        ${ref(this._resetDialogRef)}
        .globalState=${this._globalState}
        stringsKey="reset_dialog"
      ></para-import-preferences-dialog>
    `;
  }

  // SETTINGS FROM CSS: what the page's style sheets set for this chart
  // (css_settings.ts), for the page's author, who can't see console
  // warnings: each setting with what became of it (used, beaten by the
  // chart's own settings, or changed since), then the ones ignored and why.
  // Left out when the page's CSS sets nothing. It updates when the CSS is
  // read again: cssProblems is reactive, and a change of settings announces
  // the config changes, which redraw the Control Panel.
  protected _renderCssSettings() {
    const state = this._paraState;
    const report: CssSettingsReport = cssSettingsReport(state.cssSettings, state.cssProblems,
      state.authoredConfig as unknown as ConfigGroup, state.config as unknown as ConfigGroup);
    if (!report.settings.length && !report.ignored.length) return nothing;
    const l10n = this._globalState.l10n;
    const key = (name: string) => l10n.localize(`cpanel.tabs.controls.advanced_dialog.${name}`);
    return html`
      <fieldset id="css-settings" class="panel-group">
        <legend>${key('css_settings')}</legend>
        <p class="hint">${key('css_settings_hint')}</p>
        ${report.settings.length ? html`
          <ul class="css-list">
            ${report.settings.map(row => html`
              <li>
                <code>${row.property}: ${String(row.value)}</code>${row.status === 'used'
                  ? nothing : html`: ${key(`css_status_${row.status}`)}`}
              </li>
            `)}
          </ul>
        ` : nothing}
        ${report.ignored.length ? html`
          <p class="css-heading" id="css-ignored">${key('css_ignored')}</p>
          <ul class="css-list" aria-labelledby="css-ignored">
            ${report.ignored.map(problem => html`
              <li><code>${problem.property}: ${problem.value}</code>: ${key(`css_reason_${problem.reason}`)}</li>
            `)}
          </ul>
        ` : nothing}
      </fieldset>
    `;
  }

  // Download the saved preferences as paracharts-preferences.json
  protected _exportPreferences() {
    this._downloadJson(UserPreferenceManager.exportPreferences(), 'paracharts-preferences.json');
    this._preferenceStatus = this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.exported');
  }

  // Download the chart's current settings as paracharts-chart-settings.json:
  // its type and title, the settings that differ from ParaCharts' defaults,
  // and every setting (chart_settings_export.ts)
  protected _exportChartSettings() {
    const file = chartSettingsFile(this._paraState.config, defaultConfig, {
      type: this._paraState.type,
      title: this._paraState.title ?? '',
    });
    this._downloadJson(file, 'paracharts-chart-settings.json');
    this._chartSettingsStatus = this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.chart_settings_exported');
  }

  // Download `data` as a JSON file named `name`, through a temporary object
  // URL and an unattached link. The URL is revoked right after click(),
  // which starts the download first. (Shared by both exports; it was inside
  // _exportPreferences().)
  protected _downloadJson(data: unknown, name: string) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }

  // Import the chosen file's preferences. A file that isn't valid JSON or
  // isn't a preferences file is reported as such. Otherwise the Import
  // Preferences dialog lists what would change, so the user can confirm and
  // choose which changes to take; nothing changes if they cancel. An error
  // while applying is reported (and logged) separately.
  protected async _importPreferences(input: HTMLInputElement) {
    const l10n = this._globalState.l10n;
    const chosen = input.files?.[0];
    // Clear the picker, so choosing the same file again still fires change
    input.value = '';
    // The picker was dismissed without a file
    if (!chosen) return;
    let file: unknown;
    try {
      file = JSON.parse(await chosen.text());
    } catch {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_failed');
      return;
    }
    // Valid JSON, but maybe not preferences: the preview checks it without
    // changing anything. preferences is null only before ParaView connects.
    const preferences = this._paraState.preferences;
    const preview = preferences?.previewImport(file);
    if (!preferences || !preview?.ok) {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_failed');
      return;
    }
    // Every recognized preference matches what's saved now
    if (!preview.changes.length) {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_unchanged');
      return;
    }
    // The keys of the changes the user kept checked, or null for Cancel.
    // The dialog's Import button is disabled when none are checked.
    const only = await this._importDialogRef.value!.confirm(preview.changes, preview.skipped);
    if (!only) {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_cancelled');
      return;
    }
    // Apply only the chosen changes. Errors thrown while applying (a
    // setting observer failing, say) get their own message, unlike a file
    // that isn't recognized.
    try {
      const result = preferences.importPreferences(file, { only });
      if (!result?.ok) {
        this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_failed');
      } else {
        // Say how many were skipped, if any
        this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.imported')
          + (result.skipped
            ? ' ' + l10n.localize('cpanel.tabs.controls.advanced_dialog.import_skipped')
              .replace('{count}', String(result.skipped))
            : '');
      }
    } catch (error) {
      console.error('Importing preferences failed', error);
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_error');
    }
  }

  // Set the setting typed in the Custom setting field, without saving it
  // (Reset all puts it back), then redraw the chart so it shows. A field
  // that can't be read says why, and changes nothing.
  protected _applyCustomSetting() {
    const l10n = this._globalState.l10n;
    const result = parseCustomSetting(this._customText, this._paraState.config as unknown as ConfigGroup);
    if (!result.ok) {
      this._customStatus = l10n.localize(`cpanel.tabs.controls.advanced_dialog.custom_setting_${result.error}`);
      return;
    }
    const change = () => this._paraState.updateConfig(draft => {
      SettingsManager.set(result.path, result.value, draft as unknown as ConfigGroup);
    });
    // preferences is null only before ParaView connects
    if (this._paraState.preferences) {
      this._paraState.preferences.withoutSaving(change);
    } else {
      change();
    }
    this._customPaths.add(result.path);
    this.rebuildChart?.();
    this._customStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.custom_setting_applied')
      .replace('{path}', result.path).replace('{value}', String(result.value));
  }

  // List everything not at its default (previewResetAll() in
  // dialog_reset.ts), the Custom setting changes included, in the
  // confirmation dialog, all checked. Nothing changes on Cancel. With
  // everything still checked, it's the clean slate (resetAll()); otherwise
  // only the checked ones are reset (resetChosen()). Then the chart redraws.
  protected async _resetAll() {
    const key = (k: string) => this._globalState.l10n.localize(`cpanel.tabs.controls.advanced_dialog.${k}`);
    // The settings the modes set now (fullscreen, Dyslexia, low vision):
    // their current values aren't the reader's, so they're not listed
    const exclude = this.modeHeldPaths?.() ?? [];
    const changes = previewResetAll(this._paraState, [...this._customPaths], exclude);
    if (!changes.length) {
      this._resetStatus = key('reset_all_nothing');
      return;
    }
    const chosen = await this._resetDialogRef.value!.confirm(changes, 0);
    if (!chosen) {
      this._resetStatus = key('reset_all_cancelled');
      return;
    }
    if (chosen.length === changes.length) {
      resetAll(this._paraState, [...this._customPaths]);
      this._customPaths.clear();
    } else {
      // A mode chosen brings its own values with it: ParaState works them
      // out when it turns on (its overlays)
      resetChosen(this._paraState, chosen);
      for (const path of chosen) this._customPaths.delete(path);
    }
    this._customStatus = '';
    this.rebuildChart?.();
    this._resetStatus = key(chosen.length === changes.length ? 'reset_all_done' : 'reset_some_done');
  }

  /**
   * Show the dialog
   */
  async show() {
    // Focus starts on the close button (×), as in every fizz-dialog
    await this._dialogRef.value!.show();
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'para-advanced-control-settings-dialog': AdvancedControlSettingsDialog;
  }

}