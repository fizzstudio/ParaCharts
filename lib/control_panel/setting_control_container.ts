import { StateController } from '@lit-app/state';
import { Logger, getLogger } from '@fizz/logger';
import { ParaComponent } from '../components';
import '../components';

/**
 * A tab or dialog that shows setting controls.
 *
 * SETTING CONTROLS ARE REGISTERED BEFORE ANYTHING RENDERS. A control exists
 * once something calls `settingControls.insert('<key>')`. Each insert()
 * tells every container to render again (they all listen, below), because a
 * tab can show controls its dialogs insert. So inserts must not happen while
 * a container is rendering: Lit would render it a second time, and warn
 * ("scheduled an update after an update completed").
 *
 * A tab inserts its own controls in its connectedCallback(), which runs
 * before it renders. Its dialogs connect only as the tab renders, so a
 * dialog doesn't insert its own controls there. It gives them in a
 * `static registerControls(paraState)`, and the tab (or the dialog, or the
 * Control Panel) that renders it calls that in its own connectedCallback().
 * A dialog that renders another dialog calls that one's from its own
 * registerControls().
 */
export abstract class SettingControlContainer extends ParaComponent {
  private log: Logger = getLogger("SettingControlContainer");
  protected _controlsState?: StateController;

  connectedCallback() {
    super.connectedCallback();
    // Once: a controller stays with its element and listens again each time
    // the element connects, so a second one would make it render twice per
    // change
    // (through _stateController(), so a container that renders only on
    // state reads renders only if it read the controls: state_reads.ts)
    this._controlsState ??= this._stateController(this._paraState.settingControls);
  }

}
