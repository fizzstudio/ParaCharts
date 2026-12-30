import { Logger, getLogger } from '@fizz/logger';
import { ParaState } from '../state';
import { keyIdFromEvent } from '../state/key_combo';

export class ParaViewController {
  protected log: Logger = getLogger("ParaViewController");
  constructor(protected _paraState: ParaState) {}
  handleKeyEvent(event: KeyboardEvent) {
    if (this._paraState.config.chart.isStatic) {
      return;
    }
    // Any key at all, even one that does nothing else
    this._paraState.chartInfo?.stopNames();
    // Digits and punctuation by their position, letters by the letter typed,
    // other keys by name (see key_combo.ts)
    const keyId = keyIdFromEvent(event);
    // No ID while an input method is composing text: let the key through
    if (!keyId) return;
    // The keyboard is the input in use now (for popup.activation 'all')
    this._paraState.setActiveInput('keyboard');
    // if (this._paraState.paraChart.command('key', [keyId])) {
    if (this._paraState.keymapManager.onKeydown(keyId)) {
      event.stopPropagation();
      event.preventDefault();
    }
  }

}