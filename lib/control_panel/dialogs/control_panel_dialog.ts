
import { ParaComponent } from '../../components';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { type RadioSettingControlOptions } from '../../components/settings/radio';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

// The two groups of settings this dialog shows, by their views in the
// config (lib/config/controlPanel/index.json), for display and for Reset
const TAB_LABELS_VIEW = 'controlPanel.tabs.controls.dialog.tabLabels';
const THEME_VIEW = 'controlPanel.tabs.controls.dialog.theme';

/**
 * The Control Panel Settings dialog: how the Control Panel itself looks (the
 * tab label style, plain tabs, and the panel's colors), opened by the
 * Controls tab's "Control panel" button. Split out of the Advanced Settings
 * dialog, which is now Preferences (advanced_controls_dialog.ts). The
 * settings' strings and views keep their Advanced Settings names
 * (`advanced_dialog.*`, `controlPanel.tabs.controls.dialog.*`).
 * @public
 */
@customElement('para-control-panel-settings-dialog')
export class ControlPanelSettingsDialog extends ParaComponent {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20 (Controls tab): it shows the setting controls only.
  static rendersOnStateReads = true;

  protected _dialogRef = createRef<Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  static styles = [dialogLayoutStyles, css`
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
    /* Plain tabs set a little apart from the tab label style above it */
    .plain-tabs {
      margin-top: 0.75rem;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // A vertical list, beside the panel colors (the setting's own layout is
    // horizontal). Only the layout is given: insert() lays these options
    // over the setting's own, so its buttons are kept; the cast is because
    // the type asks for the buttons too.
    paraState.settingControls.insert('controlPanel.tabLabelStyle',
      { layout: 'vert' } as RadioSettingControlOptions);
    // Plain tabs, under the tab label style
    paraState.settingControls.insert('controlPanel.isPlainTabs');
    // Fizz Studio branding (the free edition's look; edition_theme.ts), under
    // plain tabs. For now: until the edition is known some other way
    paraState.settingControls.insert('chart.isFizzBranded');
    // The three theme color pickers (shown in the Theme colors group)
    paraState.settingControls.insert('controlPanel.themeColor');
    paraState.settingControls.insert('controlPanel.themeColorLight');
    paraState.settingControls.insert('controlPanel.themeContrastColor');
  }

  // The tab label settings beside the panel colors, with Reset and OK
  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.controls.control_panel_dialog.title')}
        .buttons=${[resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), {tag: 'ok', text: this.btnText}]}
      >
        <div class="top-row">
          <!-- The tab label style, then Plain tabs on its own, so it can be
               spaced from the radio buttons -->
          <div>
            ${this._paraState.settingControls.getContent(TAB_LABELS_VIEW, ['controlPanel.isPlainTabs'])}
            <div class="plain-tabs">
              ${this._paraState.settingControls.info('controlPanel.isPlainTabs')?.render()}
            </div>
            <!-- Fizz Studio branding, for now (chart.isFizzBranded) -->
            <div class="plain-tabs">
              ${this._paraState.settingControls.info('chart.isFizzBranded')?.render()}
            </div>
          </div>
          <!-- Color pickers for the Control Panel's theme colors. At their
               defaults, the page's CSS applies (see parachart.ts). -->
          <fieldset id="theme-colors">
            <legend>${l10n.localize('cpanel.tabs.controls.advanced_dialog.theme_colors')}</legend>
            ${this._paraState.settingControls.getContent(THEME_VIEW)}
          </fieldset>
        </div>
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    // Tab label style, plain tabs and the panel colors. Back at their
    // defaults, the colors follow the page's CSS again, and the saved colors
    // are forgotten (UserPreferenceManager).
    resetViews(this._paraState, [TAB_LABELS_VIEW, THEME_VIEW]);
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
    'para-control-panel-settings-dialog': ControlPanelSettingsDialog;
  }

}
