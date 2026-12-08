
import { SettingControlContainer } from '../setting_control_container';
import { panelButtonStyles } from '../button_styles';
import { type ParaControlPanel } from '..';

import { css } from 'lit';

export abstract class ControlPanelTabPanel extends SettingControlContainer {

  protected _controlPanel!: ParaControlPanel;

  get controlPanel() {
    return this._controlPanel;
  }

  set controlPanel(controlPanel: ParaControlPanel) {
    this._controlPanel = controlPanel;
    // also creates the state controller
    this.globalState = controlPanel.globalState;
  }

  static styles = [
    // The shared button style comes first, so each tab's own styles, added
    // after these, can override it
    panelButtonStyles,
    css`
      .tab-content {
        display: flex;
        flex-direction: row;
        gap: 1rem;
        /* Columns start at the top. Tabs that stretch their columns to equal
           height (Audio, Chart, Controls) override this. */
        align-items: flex-start;
        justify-content: space-between;
        padding: 0.2rem;
      }

      .tab-content.stacked {
        flex-direction: column;
        gap: 0.1rem;
        align-items: flex-start;
        justify-content: space-between;
        padding: 0.5rem 0.2rem;
      }
    `
  ];

}

