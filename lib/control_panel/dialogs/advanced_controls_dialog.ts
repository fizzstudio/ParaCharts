
import { ParaComponent } from '../../components';
import { dialogLayoutStyles, panelButtonStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';
import { Logger, getLogger } from '@fizz/logger';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { UserPreferenceManager } from '../../state/preference_manager';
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
  protected _importDialogRef = createRef<ImportPreferencesDialog>();
  @state() protected _preferenceStatus = '';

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
    #preferences {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.5rem;
      border: 1px solid color-mix(in srgb, currentColor 20%, transparent);
      border-radius: 0.3em;
      max-width: 28rem;
    }
    #preferences legend::first-letter,
    #preferences button::first-letter {
      text-transform: capitalize;
    }
    #preferences .hint {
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

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${this._globalState.l10n.localize('cpanel.tabs.controls.advanced_dialog.title')}
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), {tag: 'close', text: this.btnText}]}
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
      </fizz-dialog>
      <para-import-preferences-dialog
        ${ref(this._importDialogRef)}
        .globalState=${this._globalState}
      ></para-import-preferences-dialog>
    `;
  }

  // Download the saved preferences as paracharts-preferences.json
  protected _exportPreferences() {
    const file = UserPreferenceManager.exportPreferences();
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
    input.value = '';
    if (!chosen) return;
    let file: unknown;
    try {
      file = JSON.parse(await chosen.text());
    } catch {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_failed');
      return;
    }
    const preferences = this._paraState.preferences;
    const preview = preferences?.previewImport(file);
    if (!preferences || !preview?.ok) {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_failed');
      return;
    }
    if (!preview.changes.length) {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_unchanged');
      return;
    }
    const only = await this._importDialogRef.value!.confirm(preview.changes, preview.skipped);
    if (!only) {
      this._preferenceStatus = l10n.localize('cpanel.tabs.controls.advanced_dialog.import_cancelled');
      return;
    }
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
    await this._dialogRef.value!.show(() => this._dialogRef.value!.button('close')!.focus());
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'para-advanced-control-settings-dialog': AdvancedControlSettingsDialog;
  }

}