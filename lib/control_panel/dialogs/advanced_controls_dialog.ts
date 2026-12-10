
import { ParaComponent } from '../../components';
// panelButtonStyles: the Export and Import buttons look like the panel's
import { dialogLayoutStyles, panelButtonStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';
import { Logger, getLogger } from '@fizz/logger';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { UserPreferenceManager } from '../../state/preference_manager';
// The chart's settings as a file, for debugging, compared against the defaults
import { chartSettingsFile } from '../../state/chart_settings_export';
import { defaultConfig } from '../../config/config_defaults';
// The type for the ref; the bare import registers the element
import { type ImportPreferencesDialog } from './import_preferences_dialog';
import './import_preferences_dialog';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * The Control Panel Settings dialog (the tab label style), opened by the
 * Controls tab's "Control Panel" button. The class and tag keep their
 * "advanced controls" names.
 * @public
 */
@customElement('para-advanced-control-settings-dialog')
export class AdvancedControlSettingsDialog extends ParaComponent {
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

  static styles = [dialogLayoutStyles, panelButtonStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    /* The theme color pickers, stacked in a framed group */
    #theme-colors {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
    }
    #theme-colors legend::first-letter {
      text-transform: capitalize;
    }
    /* Laid out like the colors group */
    /* A bordered column of hint, buttons and status, capped in width */
    #preferences, #chart-settings {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
      max-width: 28rem;
    }
    #preferences legend::first-letter,
    #preferences button::first-letter,
    #chart-settings legend::first-letter,
    #chart-settings button::first-letter {
      text-transform: capitalize;
    }
    #preferences .hint, #chart-settings .hint {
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
       import */
    .preference-status:empty {
      display: none;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    this._paraState.settingControls.insert('controlPanel.tabLabelStyle');
    // The three theme color pickers (shown in the Theme colors group)
    this._paraState.settingControls.insert('controlPanel.themeColor');
    this._paraState.settingControls.insert('controlPanel.themeColorLight');
    this._paraState.settingControls.insert('controlPanel.themeContrastColor');
    // The caption and exploration bar settings are in Advanced Caption
    // Settings (advanced_captions_dialog.ts), opened from the Captions dialog
  }

  // The dialog's settings groups, then Your preferences (export and
  // import), with the Import Preferences dialog beside it
  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.title')}
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), {tag: 'ok', text: this.btnText}]}
      >
        <div>
          ${this._paraState.settingControls.getContent('controlPanel.tabs.controls.dialog.tabLabels')}
        </div>
        <!-- Color pickers for the Control Panel's theme colors. At their
             defaults, the page's CSS applies (see parachart.ts). -->
        <fieldset id="theme-colors">
          <legend>${this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.theme_colors')}</legend>
          ${this._paraState.settingControls.getContent('controlPanel.tabs.controls.dialog.theme')}
        </fieldset>
        <!-- Save the user's preferences to a file, or replace them with one -->
        <fieldset id="preferences">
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
        <!-- Save the chart's current settings to a file, for debugging: a
             snapshot to send with a problem report, not for importing -->
        <fieldset id="chart-settings">
          <legend>${l10n.localize('cpanel.tabs.controls.advanced_dialog.chart_settings')}</legend>
          <p class="hint">${l10n.localize('cpanel.tabs.controls.advanced_dialog.chart_settings_hint')}</p>
          <button @click=${() => this._exportChartSettings()}>
            ${l10n.localize('cpanel.tabs.controls.advanced_dialog.export_chart_settings')}
          </button>
          <p role="status" class="preference-status">${this._chartSettingsStatus}</p>
        </fieldset>
      </fizz-dialog>
      <!-- Outside fizz-dialog: it's a dialog of its own, opened over this
           one by _importPreferences() -->
      <para-import-preferences-dialog
        ${ref(this._importDialogRef)}
        .globalState=${this._globalState}
      ></para-import-preferences-dialog>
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

  protected _resetToDefaults() {
    // Tab label style and the panel colors. Back at their defaults, the
    // colors follow the page's CSS again, and the saved colors are forgotten
    // (UserPreferenceManager).
    resetViews(this._paraState, ['controlPanel.tabs.controls.dialog.tabLabels',
      'controlPanel.tabs.controls.dialog.theme']);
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