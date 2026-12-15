// MINIMAL OPTIONS: the dialog opened by the gear beside the Chart style
// dropdown on the Chart tab. The dropdown, then a summary of what the
// Minimal style sets, grouped by the options dialog that holds those settings (Symbol
// Options, Popup Options, and so on; minimal_summary.ts). Each line is a
// control in that dialog, with the control's own label and its value as
// the control shows it, taken from what Minimal actually sets
// (minimalTargets(), the config's basis when Minimal is the style).
//
// Two views, by the List view checkbox at the top right:
// - side by side (the default): the groups' names in a column, the chosen
//   group's content beside it; vertical tabs (the ARIA tabs pattern);
// - list: a disclosure per group, with Expand all / Collapse all.
// The choice and the chosen group are component state, not saved.
//
// Each group has an Open button for its dialog, which opens over this one
// with the controls Minimal mode sets highlighted (ParaControlPanel.
// openSettingsDialog). A change made there is the reader's own preference,
// which goes over the chart style (Minimal's own values, ui.minimal.*, are
// a fixed template until the Chart Style dialog, step 6 of the chart style
// plan, lets a reader edit a copy). The buttons work only while Minimal is
// the style, so the highlighted controls are the ones in use. A button is also off where the chart has no such
// dialog (axes on a pie chart, line widths on anything but line charts) or
// the dialog's tab is hidden.
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, since
// its buttons switch tabs to open other tabs' dialogs over it.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton, gearIcon, panelButtonStyles } from '../../ui';
import { resetSettings } from './dialog_reset';
// The summary's groups and lines, and how each value shows
import { MINIMAL_GROUPS, groupHighlights, formatSettingValue, settingMeta, type MinimalGroup,
  type SummaryItem,
  type SettingDisplayMeta } from '../../state/minimal_summary';
// The target controls' labels and options
import { configMetadata } from '../../config/config_metadata';
// The hand-built controls' values, in words as their dialogs show them
import { gridlineSummary } from '../gridline_choice';
import { paddingParts } from '../padding_sides';
import type { ConfigGroup, ConfigSetting } from '../../config/config_types';
// What Minimal mode actually sets, the values shown
import { minimalTargets } from '../../state/minimal_mode';
// Type only, so no import cycle: the Control Panel hosts this dialog
import type { ParaControlPanel } from '../control_panel';

import * as ui from '../../ui';

import { html, css, type TemplateResult } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';

// The settings' metadata, for the target controls' labels and how their
// values show; and Minimal mode's own settings, for Reset
const METADATA = configMetadata as unknown as Record<string, { settings?: Record<string, unknown> }>;
const MINIMAL_SETTINGS = METADATA['ui.minimal']?.settings ?? {};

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
    /* A value in parts (the padding's sides): a list inside the value,
       its rows across both columns of the outer list (subgrid), so each
       side's name is indented under the padding's and its size sits in
       the value column with the rest */
    dd.has-parts {
      grid-column: 1 / -1;
      display: grid;
      grid-template-columns: subgrid;
      font-weight: normal;
    }
    dl.parts {
      display: contents;
    }
    dl.parts dt {
      padding-inline-start: 1em;
    }
    dl.parts dd {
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
    this._paraState.settingControls.insert('chart.style');
  }

  // A line's label: its control's own (or the one the dialog shows for a
  // hand-built control), marked "(both axes)" where one value stands for
  // the horizontal and vertical axes' controls
  protected _label(item: SummaryItem): string {
    const l10n = this._globalState.l10n;
    const meta = settingMeta(METADATA, item.paths[0]);
    const label = l10n.localize(item.label ?? meta?.label ?? item.paths[0]);
    return item.bothAxes
      ? `${label} (${l10n.localize('cpanel.tabs.chart.minimal_dialog.both_axes')})`
      : label;
  }

  // A line's value: what Minimal mode sets the control to (minimalTargets()),
  // as the control shows it: a hand-built one as its dialog does (the
  // gridlines' choice and width, the padding's sides, the visited point's
  // style, a palette's name), else from the setting's metadata. A setting
  // the mode leaves alone (the palettes, when its muted palette is off)
  // says so.
  protected _value(item: SummaryItem, targets: Map<string, ConfigSetting>): string | TemplateResult {
    const l10n = this._globalState.l10n;
    const minimal = (k: string) => l10n.localize(`cpanel.tabs.chart.minimal_dialog.${k}`);
    const path = item.paths[0];
    if (!targets.has(path)) return minimal('not_changed');
    const value = targets.get(path)!;
    switch (item.kind) {
      case 'gridlines': {
        const axes = (k: string) => l10n.localize(`cpanel.tabs.chart.axes_dialog.${k}`);
        return gridlineSummary(String(value),
          { hidden: axes('hidden'), hover: axes('on_hover'), always: axes('always') });
      }
      case 'padding': {
        // Four sides, as popup.upPadding and the rest, or one setting
        const setting = item.paths.length === 4
          ? item.paths.map(p => targets.get(p)).join(' ')
          : String(value);
        const spacing = (k: string) => l10n.localize(`cpanel.tabs.chart.spacing_dialog.${k}`);
        const parts = paddingParts(setting, {
          top: spacing('pad_top'), right: spacing('pad_right'),
          bottom: spacing('pad_bottom'), left: spacing('pad_left'),
          topAndBottom: minimal('top_and_bottom'), leftAndRight: minimal('left_and_right'),
          allSides: minimal('all_sides'),
        });
        // Its sides as a list of their own, rows indented under the
        // padding's name, their sizes in the value column (.parts)
        return html`<dl class="parts">${parts.map(([name, px]) =>
          html`<dt>${name}</dt><dd>${px}px</dd>`)}</dl>`;
      }
      case 'visitedStyle':
        return l10n.localize(`cpanel.tabs.colors.highlight_dialog.${value === 'halo' ? 'style_halo' : 'style_color'}`);
      case 'palette':
        return value === ''
          ? l10n.localize('cpanel.tabs.colors.color_dialog.same_as_light')
          : this._paraState.colors.palettes.find(p => p.key === value)?.title ?? String(value);
      default:
        return formatSettingValue(settingMeta(METADATA, path), value, minimal('on'), minimal('off'));
    }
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
    const targets = new Map(minimalTargets(this._paraState.config as unknown as ConfigGroup));
    return html`
      <div class="group-body ${unchosen ? 'unchosen' : ''}" ?inert=${unchosen}>
        <dl>
          ${group.items.map(item => html`
            <dt>${this._label(item)}</dt>
            <dd class=${item.kind === 'padding' ? 'has-parts' : ''}>${this._value(item, targets)}</dd>
          `)}
        </dl>
        <button class="open-dialog" ?disabled=${!canOpen}
          @click=${() => this.controlPanel?.openSettingsDialog(group.dialog, groupHighlights(group))}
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
    const isModeOn = this._paraState.styleInEffect === 'minimal';
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${l10n.localize('cpanel.tabs.chart.minimal_dialog.title')}
        .buttons=${[
          resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._resetToDefaults()),
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <!-- The chart style on the left; List view on the right -->
        <div class="top-row">
          ${this._paraState.settingControls.info('chart.style')
            ?.render(this._paraState.styleChoices(key => this._globalState.l10n.localize(key)))}
          <label class="view-toggle">
            <input type="checkbox" .checked=${this._isListView}
              @change=${(e: Event) => { this._isListView = (e.target as HTMLInputElement).checked; }}>
            <span>${l10n.localize('cpanel.tabs.chart.minimal_dialog.list_view')}</span>
          </label>
        </div>
        <!-- With another style chosen, the intro says to choose Minimal to
             change these (the Open buttons are off then) -->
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
    resetSettings(this._paraState, Object.keys(MINIMAL_SETTINGS).map(own => `ui.minimal.${own}`));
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
