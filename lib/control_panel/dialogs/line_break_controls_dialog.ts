
import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetSettings } from './dialog_reset';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';



/**
 * @public
 */
@customElement('para-line-break-controls-dialog')
export class LineBreakControlsDialog extends SettingControlContainer {

    protected _dialogRef = createRef<ui.Dialog>();

    /**
     * Close button text.
     */
    @property() btnText = 'OK';

    static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
  `];

    connectedCallback() {
        super.connectedCallback();
    }

    render() {
        return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="Line break controls"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'cancel', text: this.btnText }]}
      >
       <div>
          <button
            @click=${() => {
                this._paraState.addUserLineBreaks()
            }
            }
          >
            ${this._globalState.l10n.localize('cpanel.tabs.annotations.add_line_breaks')}
          </button>
        </div>
         <div>
          <button
            @click=${() => {
                this._paraState.clearUserLineBreaks()
                this._paraState.clearUserTrendLines()
            }
            }
          >
            ${this._globalState.l10n.localize('cpanel.tabs.annotations.remove_line_breaks')}
          </button>
        </div>
         <div>
          <button
            @click=${() => {
                this._paraState.updateConfig(draft => {
                    draft.controlPanel.isMDRAnnotationsVisible = !this._paraState.config.controlPanel.isMDRAnnotationsVisible;
                });
                this._paraState.showMDRAnnotations()
            }
            }
          >
            ${this._globalState.l10n.localize('cpanel.tabs.annotations.show_annotations')}
          </button>
        </div>
      </fizz-dialog>
    `;
    }

    protected _resetToDefaults() {
      // This dialog holds actions, not settings: reset removes the added line
      // breaks and trend lines (as its own remove button does) and restores
      // the annotation visibility default
      this._paraState.clearUserLineBreaks();
      this._paraState.clearUserTrendLines();
      resetSettings(this._paraState, ['controlPanel.isMDRAnnotationsVisible']);
      // KNOWN ISSUE: on a line chart this removes the trend annotations (the
      // default is off). On any other chart type, showMDRAnnotations() flips
      // the setting, as if undoing a toggle, so Reset leaves it on. Fixed
      // later in this stack.
      this._paraState.showMDRAnnotations();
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
        'para-line-break-controls-dialog': LineBreakControlsDialog;
    }

}