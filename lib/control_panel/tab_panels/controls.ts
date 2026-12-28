//import { styles } from '../../styles';
import { ControlPanelTabPanel } from './tab_panel';
// AdvancedControlSettingsDialog is the Preferences dialog (its old name)
import { AdvancedControlSettingsDialog, ControlPanelSettingsDialog } from '../dialogs';
import { AnimationDialog } from '../dialogs';
// Dyslexia mode and its dialog are on the Chart tab (chart.ts), Custom
// language and its dialog on the Audio tab (audio.ts)
import { KeyboardControlsDialog } from '../dialogs';
import { settingWithGear, gearStyles } from '../../ui';
import { formatKeyId, splitKeyId } from '../../state/key_combo';

import {
  html, css, nothing,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';


/**
 * The Controls tab, in three columns: Fullscreen, and Animation with a
 * gear; the Control panel and
 * Preferences buttons (Control Panel Settings, and the Preferences dialog,
 * which was Advanced Settings); and the Keyboard controls and Help buttons.
 * The Fullscreen checkbox turns fullscreen on and off through
 * ParaView.settingDidChange().
 */
@customElement('para-controls-panel')
export class ControlsPanel extends ControlPanelTabPanel {
  // The Preferences dialog (AdvancedControlSettingsDialog, its old name)
  protected _advancedControlDialogRef = createRef<AdvancedControlSettingsDialog>();
  // Control Panel Settings: the panel's own look
  protected _controlPanelDialogRef = createRef<ControlPanelSettingsDialog>();
  protected _animationDialogRef = createRef<AnimationDialog>();
  protected _keyboardDialogRef = createRef<KeyboardControlsDialog>();

  static styles = [
    ...ControlPanelTabPanel.styles,
    gearStyles,
    css`
      #controls-tab button::first-letter {
        text-transform: capitalize;
      }
      /* As on the Audio and Chart tabs: left- and top-aligned columns of
         equal height, unwrapped, with a faint border between them */
      #controls-tab {
        padding: 0.75em;
        gap: 0.75rem;
        align-items: stretch;
      }
      #controls-tab > section {
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        gap: 0.5em;
        white-space: nowrap;
      }
      #controls-tab > section + section {
        border-inline-start: 1px solid color-mix(in srgb, currentColor 12%, transparent);
        padding-inline-start: 0.75rem;
      }
    `
  ];

  connectedCallback() {
    super.connectedCallback();
    this._paraState.settingControls.insert('ui.isFullscreenEnabled');
    this._paraState.settingControls.insert('animation.isAnimationEnabled');
    // The dialogs this tab renders (SettingControlContainer explains why
    // here; Advanced Settings and Keyboard Controls insert none)
    AnimationDialog.registerControls(this._paraState);
    ControlPanelSettingsDialog.registerControls(this._paraState);
  }

  // A string from the locale file, or undefined if there's none
  protected _lookup(path: string): string | undefined {
    try {
      // localize() returns whatever is at the path: undefined for a missing
      // key, or an object for a group of strings, hence the type check
      const text = this._globalState.l10n.localize(path);
      return typeof text === 'string' ? text : undefined;
    } catch {
      return undefined;
    }
  }

  // The keys the user has for an action (only those with these arguments,
  // if given), so the Help list shows their own keys, not the defaults
  protected _keysFor(action: string, args?: Record<string, unknown>): string[] {
    // Some actions take arguments: `move` a direction, `toggleTourGuide`
    // noSelfVoicing. Each named argument must match.
    return this._paraState.keymapManager.keysForAction(action)
      .filter(b => !args || Object.entries(args).every(([name, value]) => b.args?.[name] === value))
      .map(b => b.keyId);
  }

  // Keys as the Keyboard controls dialog shows them ("Shift+]"), each in
  // bold, with punctuation also named ("Shift+] (right bracket)"), since
  // screen readers often skip it
  protected _keyNames(keyIds: string[]) {
    const lookup = (name: string) => this._lookup(`keys.${name}`);
    const names = keyIds.map(id => {
      // Only the key itself, without modifiers, is checked for a spoken
      // name ('' for a lone modifier, such as Control for shutUp)
      const { key } = splitKeyId(id);
      // `undefined` keeps the platform default (Mac or not); `true` asks for
      // the spoken form. A key reads the same both ways unless it's
      // punctuation, so only punctuation gets the name in parentheses.
      const spoken = key ? formatKeyId(key, lookup, undefined, true) : '';
      const named = key && spoken !== formatKeyId(key, lookup) ? ` (${spoken})` : '';
      return html`<b>${formatKeyId(id, lookup)}</b>${named}`;
    });
    // "← or →", as the controls language writes a choice of things. The keys
    // are templates, so their places in the list are filled in by position.
    const list = new Intl.ListFormat(this._globalState.l10n.language, { type: 'disjunction' });
    return list.formatToParts(names.map((_, i) => String(i)))
      .map(({ type, value }) => type === 'element' ? names[Number(value)] : value);
  }

  // One item in the Help list, left out if the user has no key for it
  protected _helpItem(keyIds: string[], text: string) {
    return keyIds.length ? html`<li>${this._keyNames(keyIds)}: ${text}</li>` : nothing;
  }

  // The Help dialog's content. The keys are read from the user's key map
  // each time the dialog opens, so changes in Keyboard controls show here.
  // (C, "jump to chord landing", isn't listed: chord mode is switched off in
  // BaseChart.navToChordLanding.)
  protected _getHelp() {
    const keys = (action: string, args?: Record<string, unknown>) => this._keysFor(action, args);
    const item = (keyIds: string[], text: string) => this._helpItem(keyIds, text);
    const text = (name: string) => this._globalState.l10n.localize(`cpanel.tabs.controls.help_dialog.${name}`);
    // The sentence has the link in it, wherever its language puts it
    const [beforeLink, afterLink = ''] = text('documentation').split('{link}');
    return html`
      <p>${text('intro')}</p>
      <ul>
        <li>${text('navigate')}
          <ul>
            ${item([...keys('move', { direction: 'right' }), ...keys('move', { direction: 'left' })],
              text('points'))}
            ${item([...keys('move', { direction: 'up' }), ...keys('move', { direction: 'down' })],
              text('series'))}
          </ul>
        </li>
        ${item(keys('select'), text('select'))}
        ${item(keys('extendSelection'), text('extend_selection'))}
        ${item(keys('queryData'), text('query'))}
        ${item(keys('toggleSonificationMode'), text('sonification'))}
        ${item(keys('toggleVoicingMode'), text('self_voicing'))}
        ${item(keys('toggleLowVisionMode'), text('low_vision'))}
        ${item(keys('toggleDyslexiaMode'), text('dyslexia'))}
        ${item(keys('toggleTourGuide', { noSelfVoicing: false }),
          text('tour_guide'))}
        ${item(keys('toggleTourGuide', { noSelfVoicing: true }),
          text('tour_guide_silent'))}
        ${item(keys('openExplainer'),
          text('explainer'))}
        <li>${text('jump_keys')}
          <ul>
            ${item(keys('goMaximum'), text('series_maximum'))}
            ${item(keys('goTotalMaximum'), text('chart_maximum'))}
            ${item(keys('goMinimum'), text('series_minimum'))}
            ${item(keys('goTotalMinimum'), text('chart_minimum'))}
          </ul>
        </li>
        ${item(keys('shutUp'), text('stop_speaking'))}
        ${item(keys('openHelp'), text('open_help'))}
      </ul>

      <p>${text('more_features')}</p>

      <p>${beforeLink}<a href="https://fizzstudio.github.io/ParaCharts/" target="_blank">${text('documentation_link')}</a>${afterLink}</p>
    `;
  }

  showHelpDialog() {
    this.controlPanel.dialog.show(
      this._globalState.l10n.localize('cpanel.tabs.controls.help_dialog.title'), this._getHelp());
  }

  // The keyboard controls, where the user can also change them
  showKeyBindingsDialog() {
    this._keyboardDialogRef.value?.show();
  }

  // MINIMAL OPTIONS' SUMMARY: this tab's dialogs, by name, for its gears
  // (ParaControlPanel.openSettingsDialog); the promise settles when it closes
  hasDialog(id: string): boolean {
    return id === 'controlPanel';
  }

  showDialog(id: string): Promise<void> | undefined {
    return id === 'controlPanel' ? this._controlPanelDialogRef.value?.show() : undefined;
  }

  render() {
    return html`
      <!-- Three columns, like the Audio and Chart tabs: the checkboxes
           (Fullscreen, Animation); the buttons for the
           panel and the user's preferences; Keyboard controls and Help -->
      <div id="controls-tab" class="tab-content">
        <section id="settings">
          ${this._paraState.settingControls.info('ui.isFullscreenEnabled')?.render()}
          ${settingWithGear(
            this._paraState.settingControls.info('animation.isAnimationEnabled')?.render(),
            this._globalState.l10n.localize('cpanel.gear.animation'),
            () => this._animationDialogRef.value?.show())}
          ${this._paraState.settingControls.getContent('controlPanel.tabs.controls.animation',
            ['animation.isAnimationEnabled'])}
        </section>

        <!-- The Control Panel's own look, then the user's preferences
             (export and import, Custom setting, Reset all) -->
        <section id="panel-buttons">
          <button
            @click=${() => this._controlPanelDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.controls.control_panel')}
          </button>
          <button
            @click=${() => this._advancedControlDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.controls.preferences')}
          </button>
        </section>

        <section id="buttons">
          <button
            @click=${() => this.showKeyBindingsDialog()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.controls.keyboard_controls')}
          </button>
          <button
            @click=${() => this.showHelpDialog()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.controls.help')}
          </button>
        </section>
      </div>
      <para-animation-dialog
        ${ref(this._animationDialogRef)}
        id="animation-settings-dialog"
        .globalState=${this._globalState}
      >
      </para-animation-dialog>
      <div id="file-save-placeholder" style="display: none;">
      </div>
      <!-- Control Panel Settings, opened by the Control panel button -->
      <para-control-panel-settings-dialog
        ${ref(this._controlPanelDialogRef)}
        id="control-panel-settings-dialog"
        .globalState=${this._globalState}
      ></para-control-panel-settings-dialog>
      <!-- Preferences (was Advanced Settings; the element keeps that name).
           What it needs from the chart: a redraw after
           Custom setting and Reset all, and, for Reset all's list, the
           settings the modes set for now, which it leaves out
           (ParaView.modeHeldPaths) -->
      <para-advanced-control-settings-dialog
        ${ref(this._advancedControlDialogRef)}
        id="advanced-control-settings-dialog"
        .globalState=${this._globalState}
        .rebuildChart=${() => { this.controlPanel.paraChart.paraView.createDocumentView(); }}
        .modeHeldPaths=${() => this.controlPanel.paraChart.paraView.modeHeldPaths}
      ></para-advanced-control-settings-dialog>
      <para-keyboard-controls-dialog
        ${ref(this._keyboardDialogRef)}
        id="keyboard-controls-dialog"
        .globalState=${this._globalState}
      ></para-keyboard-controls-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-controls-panel': ControlsPanel;
  }
}
