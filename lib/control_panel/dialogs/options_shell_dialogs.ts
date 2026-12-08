// OPTIONS SHELL DIALOGS: empty dialogs, ready for settings later:
// - Language Settings, opened by the gear beside the Controls tab's Custom
//   language checkbox;
// - Tour Guide Options, opened by the gear beside the Audio tab's Tour Guide
//   checkbox (hosted by the Control Panel, like the other caption dialogs).
// Each says "No options yet."

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles } from '../../ui';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

/**
 * A dialog with a title and, for now, no options. It extends
 * SettingControlContainer, like the other settings dialogs, so generated
 * setting controls can be added later without changing the base class.
 */
abstract class OptionsShellDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  /** Localization key of the dialog title */
  protected abstract readonly _titleKey: string;

  // The shared dialog layout, so content added later matches
  static styles = [dialogLayoutStyles, css`
    fizz-dialog {
      --item-gap: 1rem;
    }
    p {
      margin: 0;
    }
  `];

  render() {
    const l10n = this._globalState.l10n;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize(this._titleKey)}
        .buttons=${[{ tag: 'cancel', text: this.btnText }]}
      >
        <p>${l10n.localize('cpanel.dialogs.no_options')}</p>
      </fizz-dialog>
    `;
  }

  /**
   * Show the dialog
   */
  async show() {
    await this._dialogRef.value!.show();
  }
}

/**
 * @public
 */
@customElement('para-language-dialog')
export class LanguageDialog extends OptionsShellDialog {
  protected readonly _titleKey = 'cpanel.tabs.controls.language_dialog.title';
}

/**
 * @public
 */
@customElement('para-guide-options-dialog')
export class GuideOptionsDialog extends OptionsShellDialog {
  protected readonly _titleKey = 'cpanel.tabs.audio.guide_dialog.title';
}

declare global {
  interface HTMLElementTagNameMap {
    'para-language-dialog': LanguageDialog;
    'para-guide-options-dialog': GuideOptionsDialog;
  }
}
