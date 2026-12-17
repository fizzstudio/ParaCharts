import { html, css, type TemplateResult } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { type Ref, ref, createRef } from 'lit/directives/ref.js';
import { type Dialog } from '../ui';
import { ParaComponent } from '../components';
import '../ui';

export interface DialogReturn {
  result: string;
  text: string;
}

export interface DialogOptions {
}


/**
 * Simple dialog that displays a message and a single
 * button to close the dialog.
 * @public
 */
@customElement('para-dialog')
export class ParaDialog extends ParaComponent {

  /**
   * Title text.
   */
  @property() title = '';

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  /**
   * Generic dialog.
   */
  @property({type: Array}) contentArray: string[] = [];

  /**
   * Content text.
   */
  @state() protected _content!: TemplateResult;

  protected _options: DialogOptions = {};


  protected _dialogRef: Ref<Dialog> = createRef();

  static styles = css`
    .contentArray {
      align-self: stretch;
    }

    button {
      margin: 0.2rem;
      background-color: var(--theme-color);
      color: var(--theme-contrast-color);
      border: thin solid var(--theme-color);
      border-radius: 0.2em;
      padding: 0.2em;
    }


    pre {
      height: 60vh;
      width: 80vw;
      padding: 1rem;
      overflow-y:
      scroll; background-color:
      black; color: white;
    }

    table {
      border-collapse: collapse;
      margin: 0 2rem;
    }

    th, td {
      border-bottom: 1px solid hsl(0, 0%, 75%);
      padding: 0.35em 2.5em;
      text-align: left;
    }

    tbody th {
      font-weight: normal;
      padding-left: 0;
    }

    td:last-of-type {
      padding-right: 0;
    }
  `;

  render() {
    const buttons = [{tag: 'ok', text: this.btnText}];
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading="${this.title}"
        .buttons=${buttons}
      >
        ${this._content}
      </fizz-dialog>
    `;
  }

  /**
   * Show the dialog
   * @param contentArray - status bar display contentArray.
   */
  // async show(title: string, contentArray: string[]) {
  async show(title: string, content: TemplateResult = html``, options?: DialogOptions): Promise<DialogReturn | void> {
    this.title = title;
    this._content = content;
    if (options) {
      this._options = options;
    }
    // Focus starts on the close button (×), as in every fizz-dialog (see
    // Dialog.show() in lib/ui/dialog.ts)
    await this._dialogRef.value!.show();
  }
}

declare global {

  interface HTMLElementTagNameMap {
    'para-dialog': ParaDialog;
  }

}