// MINIMAL OPTIONS: the dialog opened by the gear beside "Minimal mode" on
// the Chart tab. A summary of the values Minimal mode applies (its own
// ui.minimal.* settings), grouped by the options dialog that has the
// settings they set (minimal_summary.ts): Symbol Options, Popup Options, and
// so on. Each group has a gear that opens that dialog over this one, with
// the controls Minimal mode sets outlined (ParaControlPanel.
// openSettingsDialog). While Minimal mode is on, a change made there is
// saved as the mode's own value (ParaView._writeBackToMinimal), so the
// gears work only then; the Minimal mode checkbox is at the top. A gear is
// also off where the chart has no such dialog (axes on a pie chart, line
// widths on anything but line charts).
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, since
// its gears switch tabs to open other tabs' dialogs over it.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton, gearIcon, panelButtonStyles } from '../../ui';
import { resetSettings } from './dialog_reset';
import { MINIMAL_GROUPS, minimalHighlights, formatSettingValue, type MinimalGroup,
  type SettingDisplayMeta } from '../../state/minimal_summary';
import { configMetadata } from '../../config/config_metadata';
import { gridlineSummary } from '../gridline_choice';
import type { ConfigGroup, ConfigSetting } from '../../config/config_types';
import { SettingsManager } from '../../state/settings_manager';
import type { ParaControlPanel } from '../control_panel';

import * as ui from '../../ui';

import { html, css } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// Minimal mode's own settings' metadata, for their labels and how their
// values show
const MINIMAL_META = (configMetadata['ui.minimal'] as unknown as {
  settings: Record<string, SettingDisplayMeta & { label?: string }>;
}).settings;

/**
 * The Minimal Options dialog: the Minimal mode checkbox, then Minimal mode's
 * values grouped by options dialog, each with a gear, and Reset to defaults.
 * @public
 */
@customElement('para-minimal-dialog')
export class MinimalDialog extends SettingControlContainer {

  protected _dialogRef = createRef<ui.Dialog>();

  /** The Control Panel, which opens the options dialogs */
  @property({ attribute: false }) controlPanel?: ParaControlPanel;

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  // EXPERIMENT: which view shows: side by side, or the list of
  // disclosures (the List view checkbox at the top right); and the group
  // chosen side by side. Kept only while the page is open.
  @state() protected _isListView = false;
  // The list view's open groups, by index, so Expand all and Collapse all
  // can open and close them, and the button knows which it is
  @state() protected _openGroups = new Set<number>();
  @state() protected _selectedGroup = 0;

  static styles = [dialogLayoutStyles, panelButtonStyles, css`
    fizz-dialog {
      --item-gap: 0.5rem;
    }
    /* The intro wraps to the width the rest of the dialog takes, rather
       than widening it: contained, it adds no width of its own */
    p {
      margin: 0;
      align-self: stretch;
      contain: inline-size;
    }
    /* Minimal mode's checkbox on the left, the view toggle on the right */
    .top-row {
      align-self: stretch;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
    }
    .view-toggle {
      display: flex;
      align-items: center;
      gap: 0.3em;
      cursor: pointer;
    }
    .view-toggle input {
      margin-inline-start: 0;
    }
    .view-toggle span {
      display: inline-block;
    }
    .view-toggle span::first-letter {
      text-transform: capitalize;
    }
    /* SIDE BY SIDE: the groups' names in a column, a faint line, then the
       chosen group's content. The chosen name has the panel's selection
       highlight. As narrow as the content allows: every group's content
       is in the panel, stacked in one grid cell, the chosen one visible, so
       the panel is the size of the widest and tallest, and the dialog
       doesn't change size between groups. */
    .side-by-side {
      align-self: stretch;
      display: grid;
      grid-template-columns: max-content max-content;
      gap: 1rem;
    }
    .group-panel {
      display: grid;
    }
    .group-panel > .group-body {
      grid-area: 1 / 1;
    }
    .group-panel > .group-body.unchosen {
      visibility: hidden;
    }
    [role="tablist"] {
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      border-inline-end: 1px solid color-mix(in srgb, currentColor 15%, transparent);
      padding-inline-end: 0.5rem;
    }
    /* Plain text, not the panel's button style (panelButtonStyles) */
    button.group-tab {
      font: inherit;
      color: inherit;
      text-align: start;
      background: none;
      border: none;
      box-shadow: none;
      min-width: 0;
      border-radius: 0.25em;
      padding: 0.2em 0.5em;
      cursor: pointer;
    }
    button.group-tab:hover {
      color: var(--fizz-theme-color, navy);
    }
    button.group-tab[aria-selected="true"] {
      background: var(--fizz-theme-color-light, hsl(210.5, 100%, 88%));
      font-weight: bold;
    }
    button.group-tab:focus-visible {
      outline: 2px solid var(--fizz-theme-color, navy);
      outline-offset: 1px;
    }
    /* The content, without the list view's indent */
    .group-panel .group-body {
      margin: 0.2rem 0 0;
    }
    /* One column of disclosures, a faint line under each, closed at
       first. Wide enough that names and values rarely wrap. */
    .groups {
      align-self: stretch;
      min-width: 28rem;
      display: flex;
      flex-direction: column;
    }
    .group {
      border-block-end: 1px solid color-mix(in srgb, currentColor 15%, transparent);
      padding-block: 0.3rem;
    }
    .group summary {
      cursor: pointer;
      font-weight: bold;
    }
    /* Inside, indented under the title: each setting's name and value in
       two aligned columns, then the button for its dialog */
    .group-body {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.4rem;
      margin: 0.3rem 0 0.2rem 1.2rem;
    }
    dl {
      display: grid;
      grid-template-columns: max-content auto;
      gap: 0.1rem 1rem;
      margin: 0;
      line-height: 1.3;
    }
    dt::first-letter {
      text-transform: capitalize;
    }
    dd {
      margin: 0;
      font-weight: bold;
    }
    /* "Open Spacing Options", with the gear icon before it */
    button.open-dialog {
      display: inline-flex;
      align-items: center;
      gap: 0.35em;
    }
    button.open-dialog svg {
      width: 1.1em;
      height: 1.1em;
      color: var(--para-gear-color, var(--fizz-theme-color, navy));
    }
    button.open-dialog:disabled {
      opacity: 0.5;
      cursor: default;
    }
  `];

  connectedCallback() {
    super.connectedCallback();
    // Minimal mode's checkbox, at the top (also on the Chart tab)
    this._paraState.settingControls.insert('ui.isMinimalModeEnabled');
  }

  // One of Minimal mode's values, as its control would show it. The
  // gridline widths ('0 2': at rest, on hover) as Axes and Grid Options
  // shows them: hidden, on hover, or always, with the width.
  protected _value(own: string): string {
    const l10n = this._globalState.l10n;
    const value = SettingsManager.get(`ui.minimal.${own}`,
      this._paraState.config as unknown as ConfigGroup) as ConfigSetting;
    if (own === 'horizGridlineWidth' || own === 'vertGridlineWidth') {
      const axes = (k: string) => l10n.localize(`cpanel.tabs.chart.axes_dialog.${k}`);
      return gridlineSummary(String(value),
        { hidden: axes('hidden'), hover: axes('on_hover'), always: axes('always') });
    }
    return formatSettingValue(MINIMAL_META[own], value,
      l10n.localize('cpanel.tabs.chart.minimal_dialog.on'),
      l10n.localize('cpanel.tabs.chart.minimal_dialog.off'));
  }

  // A group's content: its settings' names and values, then a button that
  // opens its dialog with their controls highlighted. Shared by both views.
  // `unchosen`: side by side, a group not showing, which still takes its
  // room (see .group-panel) but is hidden, and inert, so it's out of the
  // tab order and the accessibility tree.
  protected _renderGroupBody(group: MinimalGroup, isModeOn: boolean, unchosen = false) {
    const l10n = this._globalState.l10n;
    const title = l10n.localize(group.title);
    const canOpen = isModeOn && !!this.controlPanel?.hasSettingsDialog(group.dialog);
    return html`
      <div class="group-body ${unchosen ? 'unchosen' : ''}" ?inert=${unchosen}>
        <dl>
          ${group.own.map(own => html`
            <dt>${l10n.localize(MINIMAL_META[own]?.label ?? own)}</dt>
            <dd>${this._value(own)}</dd>
          `)}
        </dl>
        <button class="open-dialog" ?disabled=${!canOpen}
          @click=${() => this.controlPanel?.openSettingsDialog(group.dialog, minimalHighlights(group.own))}
        >${gearIcon}<span>${l10n.localize('cpanel.tabs.chart.minimal_dialog.open')} ${title}</span></button>
      </div>
    `;
  }

  // THE LIST VIEW: a disclosure per group, named for its dialog, opening
  // below its name. The open button is inside, not in the summary: the
  // summary is itself a button, and a button inside one doesn't work well
  // with screen readers.
  // Expand all opens every group; once they're all open, it's Collapse all.
  protected _renderList(isModeOn: boolean) {
    const l10n = this._globalState.l10n;
    const allOpen = this._openGroups.size === MINIMAL_GROUPS.length;
    return html`
      <button class="expand-all" @click=${() => {
        this._openGroups = allOpen ? new Set() : new Set(MINIMAL_GROUPS.map((_, i) => i));
      }}>${l10n.localize(`cpanel.tabs.chart.minimal_dialog.${allOpen ? 'collapse_all' : 'expand_all'}`)}</button>
      <div class="groups">
        ${MINIMAL_GROUPS.map((group, i) => html`
          <details class="group" .open=${this._openGroups.has(i)}
            @toggle=${(e: Event) => this._setGroupOpen(i, (e.target as HTMLDetailsElement).open)}>
            <summary>${l10n.localize(group.name)}</summary>
            ${this._renderGroupBody(group, isModeOn)}
          </details>
        `)}
      </div>
    `;
  }

  // A group opened or closed, by the reader or by Expand all
  protected _setGroupOpen(i: number, open: boolean) {
    if (this._openGroups.has(i) === open) return;
    const groups = new Set(this._openGroups);
    if (open) groups.add(i); else groups.delete(i);
    this._openGroups = groups;
  }

  // THE SIDE-BY-SIDE VIEW (list-detail): the groups' names in a column, and
  // one area beside it showing the chosen group. Vertical tabs to assistive
  // technology (the ARIA tabs pattern): one tab stop, the arrow keys, Home
  // and End move between groups and show each at once.
  protected _renderSideBySide(isModeOn: boolean) {
    const l10n = this._globalState.l10n;
    return html`
      <div class="side-by-side">
        <div role="tablist" aria-orientation="vertical"
          aria-label=${l10n.localize('cpanel.tabs.chart.minimal_dialog.title')}
          @keydown=${this._onTabKey}>
          ${MINIMAL_GROUPS.map((group, i) => html`
            <button role="tab" class="group-tab" id="minimal-tab-${i}"
              aria-selected=${i === this._selectedGroup ? 'true' : 'false'}
              aria-controls="minimal-panel"
              tabindex=${i === this._selectedGroup ? 0 : -1}
              @click=${() => { this._selectedGroup = i; }}
            >${l10n.localize(group.name)}</button>
          `)}
        </div>
        <div role="tabpanel" id="minimal-panel" class="group-panel"
          aria-labelledby="minimal-tab-${this._selectedGroup}">
          ${MINIMAL_GROUPS.map((group, i) =>
            this._renderGroupBody(group, isModeOn, i !== this._selectedGroup))}
        </div>
      </div>
    `;
  }

  // The tabs' keys: up and down (wrapping), Home and End, each choosing the
  // group and moving focus to it
  protected _onTabKey(e: KeyboardEvent) {
    const count = MINIMAL_GROUPS.length;
    const next = {
      ArrowDown: (this._selectedGroup + 1) % count,
      ArrowUp: (this._selectedGroup - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    this._selectedGroup = next;
    this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLElement>(`#minimal-tab-${next}`)?.focus());
  }

  render() {
    const l10n = this._globalState.l10n;
    const isModeOn = this._paraState.config.ui.isMinimalModeEnabled;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.minimal_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <!-- Minimal mode on the left; List view on the right -->
        <div class="top-row">
          ${this._paraState.settingControls.info('ui.isMinimalModeEnabled')?.render()}
          <label class="view-toggle">
            <input type="checkbox" .checked=${this._isListView}
              @change=${(e: Event) => { this._isListView = (e.target as HTMLInputElement).checked; }}>
            <span>${l10n.localize('cpanel.tabs.chart.minimal_dialog.list_view')}</span>
          </label>
        </div>
        <p>${l10n.localize(isModeOn
          ? 'cpanel.tabs.chart.minimal_dialog.intro'
          : 'cpanel.tabs.chart.minimal_dialog.intro_off')}</p>
        ${this._isListView ? this._renderList(isModeOn) : this._renderSideBySide(isModeOn)}
      </fizz-dialog>
    `;
  }

  // Every one of Minimal mode's values back to its default;
  // UserPreferenceManager forgets the saved values
  protected _resetToDefaults() {
    resetSettings(this._paraState, MINIMAL_GROUPS.flatMap(g => g.own.map(own => `ui.minimal.${own}`)));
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
    'para-minimal-dialog': MinimalDialog;
  }
}
