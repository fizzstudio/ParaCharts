
import { ParaComponent } from '../../components';
// panelButtonStyles: the Export and Import buttons look like the panel's
import { dialogLayoutStyles, panelButtonStyles, resetButton } from '../../ui';
import { resetViews, resetAll, previewResetAll, resetChosen, withModeDefaults } from './dialog_reset';
// Reading the Custom setting field's `path: value`
import { parseCustomSetting } from '../custom_setting';
import { SettingsManager } from '../../state/settings_manager';
import type { ConfigGroup } from '../../config/config_types';
import { Logger, getLogger } from '@fizz/logger';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { UserPreferenceManager } from '../../state/preference_manager';
// The type for the ref; the bare import registers the element
import { type ImportPreferencesDialog } from './import_preferences_dialog';
import { type RadioSettingControlOptions } from '../../components/settings/radio';
import './import_preferences_dialog';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * The Advanced Settings dialog (the tab label style, panel colors, saved
 * preferences, Custom setting and Reset all), opened by the Controls tab's
 * "Advanced" button. The class and tag keep their "advanced controls" names.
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

  /**
   * Each mode's own starting values (ParaView.modeDefaults), by the setting
   * that turns it on, set by the Controls tab. Reset all doesn't list them,
   * and resets them along with their mode.
   */
  @property({ attribute: false }) modeDefaults?: () => Record<string, string[]>;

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
    /* Tab label style and the panel colors side by side, so the dialog
       doesn't need to scroll; stacked when there's no room. A wrapping flex
       row, not a grid: the dialog sizes each item to its content
       (dialogLayoutStyles), which left an auto-fit grid one column wide. */
    .top-row {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      align-items: flex-start;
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
    /* A bordered column of hint, buttons and status, capped in width: Your
       preferences, Custom setting and Reset all */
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
  `];

  connectedCallback() {
    super.connectedCallback();
    // A vertical list, beside the panel colors (the setting's own layout is
    // horizontal). Only the layout is given: insert() lays these options
    // over the setting's own, so its buttons are kept; the cast is because
    // the type asks for the buttons too.
    this._paraState.settingControls.insert('controlPanel.tabLabelStyle',
      { layout: 'vert' } as RadioSettingControlOptions);
    // Plain tabs, under the tab label style
    this._paraState.settingControls.insert('controlPanel.isPlainTabs');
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
        <div class="top-row">
          <div>
            ${this._paraState.settingControls.getContent('controlPanel.tabs.controls.dialog.tabLabels')}
          </div>
          <!-- Color pickers for the Control Panel's theme colors. At their
               defaults, the page's CSS applies (see parachart.ts). -->
          <fieldset id="theme-colors">
            <legend>${this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.theme_colors')}</legend>
            ${this._paraState.settingControls.getContent('controlPanel.tabs.controls.dialog.theme')}
          </fieldset>
        </div>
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

  // Download the saved preferences as paracharts-preferences.json
  protected _exportPreferences() {
    const file = UserPreferenceManager.exportPreferences();
    // Download through a temporary object URL and an unattached link. The
    // URL is revoked right after click(), which starts the download first.
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'paracharts-preferences.json';
    link.click();
    URL.revokeObjectURL(url);
    this._preferenceStatus = this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.exported');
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
    const modeDefaults = this.modeDefaults?.() ?? {};
    const exclude = [...(this.modeHeldPaths?.() ?? []), ...Object.values(modeDefaults).flat()];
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
      // A mode chosen brings its own starting values with it
      resetChosen(this._paraState, withModeDefaults(chosen, modeDefaults));
      for (const path of chosen) this._customPaths.delete(path);
    }
    this._customStatus = '';
    this.rebuildChart?.();
    this._resetStatus = key(chosen.length === changes.length ? 'reset_all_done' : 'reset_some_done');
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