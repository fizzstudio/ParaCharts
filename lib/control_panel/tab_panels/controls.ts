//import { styles } from '../../styles';
import { ControlPanelTabPanel } from './tab_panel';
import { AdvancedControlSettingsDialog } from '../dialogs';
import { AnimationDialog } from '../dialogs';
import { LanguageDialog, DyslexiaDialog } from '../dialogs';
import { settingWithGear, gearStyles } from '../../ui';
import { actionMap } from '../../state/action_map';

import {
  html, css,
} from 'lit';
import { customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';


/**
 * The Controls tab, in three columns: Fullscreen, and Animation with a gear;
 * Custom language with a gear (a placeholder); and the Keyboard controls,
 * Help and Control Panel Settings buttons. The Fullscreen checkbox turns
 * fullscreen on and off through ParaView.settingDidChange().
 */
@customElement('para-controls-panel')
export class ControlsPanel extends ControlPanelTabPanel {
  protected _advancedControlDialogRef = createRef<AdvancedControlSettingsDialog>();
  protected _animationDialogRef = createRef<AnimationDialog>();
  protected _languageDialogRef = createRef<LanguageDialog>();
  protected _dyslexiaDialogRef = createRef<DyslexiaDialog>();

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
    this._paraState.settingControls.insert('ui.isDyslexiaModeEnabled');
    // Custom language: a placeholder for now, with no effect yet
    this._paraState.settingControls.insert('ui.isCustomLanguageEnabled');
  }

  protected _getHelp() {
    // TODO: update help dialog with user-defined key map
    return html`
      <p>ParaCharts is an accessible data visualization app with multimodal features for different disabilities. You can explore it using the mouse, touchscreen, or keyboard.</p>
      <ul>
        <li>Navigate using the arrow keys:
          <ul>
            <li><b>Right or left arrow keys</b>: move to the next or previous data point in this series</li>
            <li><b>Up or down arrow keys</b>: move to the previous or next data series</li>
          </ul>
        </li>
        <li><b>Enter key</b>: select current data point</li>
        <li><b>Shift + Enter key</b>: add current data point to selection</li>
        <li><b>Q key</b>: get more information about this data point or series, and compare selected data points</li>
        <li><b>S key</b>: toggle sonification on or off</li>
        <li><b>V key</b>: toggle self-voicing on or off</li>
        <li><b>L key</b>: low vision mode</li>
        <li><b>P key</b>: dyslexia mode</li>
        <li><b>C key</b>: chord mode</li>
        <li>High/low jump keys:
          <ul>
            <li><b>] (right bracket) key</b>: jump to the highest data point in this series</li>
            <li><b>Shift + ] (right bracket) key</b>: jump to the highest data point in the chart</li>
            <li><b>[ (left bracket) key</b>: jump to the lowest data point in this series</li>
            <li><b>Shift + [ (left bracket) key</b>: jump to the lowest data point in the chart</li>
          </ul>
        </li>
        <li><b>Escape key</b> or <b>Control key</b>: stop speaking</li>
        <li><b>H key</b>: open this Help dialog</li>
      </ul>

      <p>Explore the collapsible Control Panel to find many more accessibility features, including options for color blindness, dark mode with fine-grained contrast, self-voicing, SparkBraille tactile support, and more.</p>

      <p>For more details, visit the <a href="https://fizzstudio.github.io/ParaCharts/" target="_blank">ParaCharts Documentation</a>.</p>
    `;
  }

  showHelpDialog() {
    this.controlPanel.dialog.show('Help', this._getHelp());
  }

  protected _getKeyTable() {
    return html`
      <table>
        <tbody>
          ${Object.entries(actionMap).map(([action, info]) => html`
              <tr>
                <th scope="row">${info.label}</th>
                <td>${info.hotkeys}</td>
                <td><button disable>edit</button></td>
              </tr>
            `)
          }
        </tbody>
      </table>
    `;
  }

  render() {
    return html`
      <!-- Three columns, like the Audio and Chart tabs: checkboxes for
           Fullscreen and Animation; Dyslexia mode and Custom language; the
           button-only items -->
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

        <section id="reading">
          <!-- Dyslexia mode (also the P key) with a gear for Dyslexia
               Settings. ParaView applies or restores the mode's settings. -->
          ${settingWithGear(
            this._paraState.settingControls.info('ui.isDyslexiaModeEnabled')?.render(),
            this._globalState.l10n.localize('cpanel.gear.dyslexia'),
            () => this._dyslexiaDialogRef.value?.show())}
          ${settingWithGear(
            this._paraState.settingControls.info('ui.isCustomLanguageEnabled')?.render(),
            this._globalState.l10n.localize('cpanel.gear.language'),
            () => this._languageDialogRef.value?.show())}
        </section>

        <section id="buttons">
          <button
            @click=${() => this.controlPanel.dialog.show('Key Bindings', this._getKeyTable())}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.controls.keyboard_controls')}
          </button>
          <button
            @click=${() => this.showHelpDialog()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.controls.help')}
          </button>
          <button
            @click=${() => this._advancedControlDialogRef.value?.show()}
          >
            ${this._globalState.l10n.localize('cpanel.tabs.controls.advanced_controls')}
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
      <para-advanced-control-settings-dialog
        ${ref(this._advancedControlDialogRef)}
        id="advanced-control-settings-dialog"
        .globalState=${this._globalState}
      ></para-advanced-control-settings-dialog>
      <para-language-dialog
        ${ref(this._languageDialogRef)}
        id="language-dialog"
        .globalState=${this._globalState}
      ></para-language-dialog>
      <para-dyslexia-dialog
        ${ref(this._dyslexiaDialogRef)}
        id="dyslexia-dialog"
        .globalState=${this._globalState}
      ></para-dyslexia-dialog>
    `;
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'para-controls-panel': ControlsPanel;
  }
}
