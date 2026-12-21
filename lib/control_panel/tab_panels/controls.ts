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
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-20: it shows the setting controls, l10n (which changes
  // with config), and keys (keymapManager, which reads keymapVersion).
  static rendersOnStateReads = true;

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
    return keyIds.map((id, i) => {
      // Only the key itself, without modifiers, is checked for a spoken
      // name ('' for a lone modifier, such as Control for shutUp)
      const { key } = splitKeyId(id);
      // `undefined` keeps the platform default (Mac or not); `true` asks for
      // the spoken form. A key reads the same both ways unless it's
      // punctuation, so only punctuation gets the name in parentheses.
      const spoken = key ? formatKeyId(key, lookup, undefined, true) : '';
      const named = key && spoken !== formatKeyId(key, lookup) ? ` (${spoken})` : '';
      // KNOWN ISSUE: " or " is English only, as is the Help text itself
      return html`${i ? ' or ' : ''}<b>${formatKeyId(id, lookup)}</b>${named}`;
    });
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
    return html`
      <p>ParaCharts is an accessible data visualization app with multimodal features for different disabilities. You can explore it using the mouse, touchscreen, or keyboard.</p>
      <ul>
        <li>Navigate using the arrow keys:
          <ul>
            ${item([...keys('move', { direction: 'right' }), ...keys('move', { direction: 'left' })],
              'move to the next or previous data point in this series')}
            ${item([...keys('move', { direction: 'up' }), ...keys('move', { direction: 'down' })],
              'move to the previous or next data series')}
          </ul>
        </li>
        ${item(keys('select'), 'select current data point')}
        ${item(keys('extendSelection'), 'add current data point to selection')}
        ${item(keys('queryData'), 'get more information about this data point or series, and compare selected data points')}
        ${item(keys('toggleSonificationMode'), 'toggle sonification on or off')}
        ${item(keys('toggleVoicingMode'), 'toggle self-voicing on or off')}
        ${item(keys('toggleLowVisionMode'), 'low vision mode')}
        ${item(keys('toggleDyslexiaMode'), 'dyslexia mode')}
        ${item(keys('toggleTourGuide', { noSelfVoicing: false }),
          'start or stop the Tour Guide, which highlights each part of the chart as its description is read aloud')}
        ${item(keys('toggleTourGuide', { noSelfVoicing: true }),
          'start or stop the Tour Guide without self-voicing, for use with a screen reader')}
        ${item(keys('openExplainer'),
          'open or close the chart explainer: learn how to read this chart type')}
        <li>High/low jump keys:
          <ul>
            ${item(keys('goMaximum'), 'jump to the highest data point in this series')}
            ${item(keys('goTotalMaximum'), 'jump to the highest data point in the chart')}
            ${item(keys('goMinimum'), 'jump to the lowest data point in this series')}
            ${item(keys('goTotalMinimum'), 'jump to the lowest data point in the chart')}
          </ul>
        </li>
        ${item(keys('shutUp'), 'stop speaking')}
        ${item(keys('openHelp'), 'open this Help dialog')}
      </ul>

      <p>Explore the collapsible Control Panel to find many more accessibility features, including options for color blindness, dark mode with fine-grained contrast, self-voicing, SparkBraille tactile support, and more.</p>

      <p>For more details, visit the <a href="https://fizzstudio.github.io/ParaCharts/" target="_blank">ParaCharts Documentation</a>.</p>
    `;
  }

  showHelpDialog() {
    this.controlPanel.dialog.show('Help', this._getHelp());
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
