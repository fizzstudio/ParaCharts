
import { ParaComponent } from '../../components';
import { dialogLayoutStyles, resetButton } from '../../ui';
import { resetViews } from './dialog_reset';
import { Logger, getLogger } from '@fizz/logger';

import { Dialog } from '../../ui';
import '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * @public
 */
@customElement('para-animation-dialog')
export class AnimationDialog extends ParaComponent {

  protected _dialogRef = createRef<Dialog>();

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

    // isAnimationEnabled: boolean;
    // animateRevealTimeMs: number;
    // animationType: AnimationType;
    // animationOrigin: AnimationOrigin;
    // animationOriginValue: number;

    // this._paraState.settingControls.add({
    //   type: 'checkbox',
    //   key: 'animation.isAnimationEnabled',
    //   label: 'Animation enabled',
    //   parentView: 'controlPanel.tabs.controls.dialog.animation',
    // });
    this._paraState.settingControls.insert('animation.animationType');
    this._paraState.settingControls.insert('animation.animateRevealTimeMs');
    this._paraState.settingControls.insert('animation.animationOrigin');
    this._paraState.settingControls.insert('animation.animationOriginValue');
  }

  render() {
    return html`
      <!-- Titled "… Options", like every options dialog (they were "… Settings") -->
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="Animation Options"
        .buttons=${[resetButton(this._globalState.l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()), { tag: 'ok', text: this.btnText }]}
      >
        ${this._paraState.settingControls.getContent('controlPanel.tabs.controls.dialog.animation')}
      </fizz-dialog>
    `;
  }

  protected _resetToDefaults() {
    resetViews(this._paraState, ['controlPanel.tabs.controls.dialog.animation']);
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
    'para-animation-dialog': AnimationDialog;
  }

}