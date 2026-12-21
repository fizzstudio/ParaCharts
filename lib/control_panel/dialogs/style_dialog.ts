// CHART STYLE: the dialog opened by the gear beside the Style dropdown on
// the Chart tab. The dropdown, then what the chart style in effect sets
// (ParaState.styleSettings()), grouped by the options dialog that holds
// each setting (style_summary.ts): every setting where the style differs
// from the ParaCharts defaults, with the control's own label and its value
// as the control shows it. For Standard, the reader's own saved
// preferences instead.
//
// Two views, by the List view checkbox at the top right:
// - side by side (the default): the groups' names in a column, the chosen
//   group's content beside it; vertical tabs (the ARIA tabs pattern);
// - list: a disclosure per group, with Expand all / Collapse all.
// The choice and the chosen group are component state, not saved.
//
// Each group with a dialog has an Open button for it, which opens over this
// one with those settings' controls highlighted (ParaControlPanel.
// openSettingsDialog). A change made there to a setting the style sets is
// the reader's change to the style: Minimal's is written to its ui.minimal.*
// setting, an author's style's is saved by the style's name
// (ParaState.writeBackToOverlay()). Reset forgets those changes, back to
// Minimal or the author's look; there's no Reset for Standard (the reader's
// preferences apply under every style, and Reset all clears them) or As
// authored (which has none of the reader's). The buttons are off for As
// authored, and where the chart has no such dialog or its tab is hidden.
//
// THE READER'S OWN STYLES: New (beside the dropdown) makes a copy of the
// style in effect, with the reader's changes to it, named "<style> copy",
// and chooses it (ParaState.newCustomStyle()). While one of theirs is the
// chart style, the dialog shows its name, which renames it when changed,
// and Delete, which asks first; every dialog the Open buttons can open is
// listed, with or without settings, since any change made in a dialog
// opened from here goes into the style (ParaState.isEditingStyle); and
// Reset takes every setting out of it, back to its basis.
//
// Hosted by the Control Panel (control_panel.ts), not the Chart tab, since
// its buttons switch tabs to open other tabs' dialogs over it.

import { SettingControlContainer } from '../setting_control_container';
import { dialogLayoutStyles, resetButton, gearIcon, panelButtonStyles } from '../../ui';
import { resetSettings } from './dialog_reset';
// The list's groups, and how each value shows
import {
  groupStyleSettings, settingMeta, formatSettingValue, axisOf, STYLE_DIALOGS,
  type StyleGroup, type StyleSummarySetting,
} from '../../state/style_summary';
// The settings' labels and how their values show
import { configMetadata } from '../../config/config_metadata';
import type { ConfigSetting } from '../../config/config_types';
// Values whose controls show them in words of their own
import { gridlineSummary } from '../gridline_choice';
import { paddingParts } from '../padding_sides';
// The style as a manifest snippet or CSS, and back
import { styleSnippet, styleCss, styleFileName, readStyleSnippet } from '../../state/style_export';
import { isKeptWithAnyStyle } from '../../state/preference_manager';
// Type only, so no import cycle: the Control Panel hosts this dialog
import type { ParaControlPanel } from '../control_panel';

import * as ui from '../../ui';

import { html, css, nothing, type TemplateResult } from 'lit';
import { property, state, customElement } from 'lit/decorators.js';
import { ref, createRef } from 'lit/directives/ref.js';
import { type ParaState } from '../../state';

// The settings' metadata, for their labels and how their values show; and
// Minimal's own settings, for Reset
const METADATA = configMetadata as unknown as Record<string, { settings?: Record<string, unknown> }>;
const MINIMAL_SETTINGS = METADATA['ui.minimal']?.settings ?? {};

/**
 * The Chart Style dialog: the Style dropdown, then what the chart style
 * sets, grouped by options dialog, each with an Open button, and Reset.
 * @public
 */
@customElement('para-style-dialog')
export class ChartStyleDialog extends SettingControlContainer {
  // Renders only for state it reads (ParaComponent.rendersOnStateReads).
  // Checked 2026-12-21 (hosted dialogs, Chart Style): the style in effect and its
  // settings, from config and ParaState's style methods; the reader's own
  // styles through ParaState._customStyles, which reads customStylesVersion
  // (made, renamed, deleted, imported); palettes through palettesVersion.
  static rendersOnStateReads = true;


  protected _dialogRef = createRef<ui.Dialog>();
  // Asks before one of the reader's own styles is deleted
  protected _confirmRef = createRef<ui.ConfirmDialog>();
  // The name field of the reader's own style, focused after New
  protected _nameRef = createRef<HTMLInputElement>();
  // The hidden file picker Import opens
  protected _importRef = createRef<HTMLInputElement>();
  // What the last export, copy, or import did, in a role="status"
  // paragraph, so screen readers announce it
  @state() protected _status = '';

  /** The Control Panel, which opens the options dialogs */
  @property({ attribute: false }) controlPanel?: ParaControlPanel;

  /**
   * Close button text.
   */
  @property() btnText = 'OK';

  // Which view shows, side by side or the list of disclosures, is the
  // reader's saved preference, controlPanel.isStyleListView (the List view
  // checkbox at the top right). The group chosen side by side is kept only
  // while the page is open.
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
    /* The Style dropdown on the left, the view toggle on the right */
    .top-row {
      align-self: stretch;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
    }
    /* The Style dropdown, then New */
    .style-row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    /* "Based on Minimal": what the style in effect is based on */
    p.basis::first-letter {
      text-transform: capitalize;
    }
    /* One of the reader's own styles: its name, then Delete */
    .own-style {
      align-self: stretch;
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .own-style span::first-letter {
      text-transform: capitalize;
    }
    .own-style span {
      display: inline-block;
    }
    /* Export, Copy, Copy as CSS, and Import, then what the last did */
    .export-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .export-status {
      margin: 0;
    }
    .export-status:empty {
      display: none;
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
    button.group-tab::first-letter {
      text-transform: capitalize;
    }
    button.group-tab:hover {
      color: var(--theme-color);
    }
    button.group-tab[aria-selected="true"] {
      background: var(--theme-color-light);
      font-weight: bold;
    }
    button.group-tab:focus-visible {
      outline: 2px solid var(--theme-color);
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
    .group summary::first-letter {
      text-transform: capitalize;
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
    /* The reader's own value: their change to the style, or their saved
       preference */
    .whose {
      font-weight: normal;
      font-style: italic;
    }
    /* NESTED: an axis's settings under its name ("horizontal axis") */
    .nested-name::first-letter {
      text-transform: capitalize;
    }
    dl.nested {
      padding-inline-start: 1em;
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
      color: var(--gear-color, var(--theme-color));
    }
    button.open-dialog:disabled {
      opacity: 0.5;
      cursor: default;
    }
  `];

  // This dialog's controls, registered by whatever renders it, before it
  // renders (SettingControlContainer explains why)
  static registerControls(paraState: ParaState) {
    // The Style dropdown, at the top (also on the Chart tab), and the List
    // view checkbox
    paraState.settingControls.insert('chart.style');
    paraState.settingControls.insert('controlPanel.isStyleListView');
  }

  // A string of this dialog's
  protected _text(key: string): string {
    return this._globalState.l10n.localize(`cpanel.tabs.chart.style_dialog.${key}`);
  }

  // A group's name: its dialog's short name, or its part of the settings
  protected _groupName(group: StyleGroup): string {
    return group.dialog ? this._globalState.l10n.localize(group.dialog.name) : group.part!;
  }

  // A setting's label: its control's own, else its name in the settings
  protected _label(path: string): string {
    const label = settingMeta(METADATA, path)?.label;
    return label ? this._globalState.l10n.localize(label) : path.split('.').at(-1)!;
  }

  // A setting's value, as its control shows it: a palette by its name, the
  // padding by its sides, the gridlines by their widths; else from the
  // setting's metadata (a label that's a localization key, localized)
  protected _value(path: string, value: ConfigSetting): string | TemplateResult {
    const l10n = this._globalState.l10n;
    if (path === 'color.colorPalette' || path === 'color.darkPalette') {
      return value === ''
        ? l10n.localize('cpanel.tabs.colors.color_dialog.same_as_light')
        : this._paraState.colors.palettes.find(p => p.key === value)?.title ?? String(value);
    }
    if (/^grid\.(horiz|vert)StrokeWidth$/.test(path)) {
      const axes = (k: string) => l10n.localize(`cpanel.tabs.chart.axes_dialog.${k}`);
      return gridlineSummary(String(value), { hidden: axes('hidden'), hover: axes('on_hover') });
    }
    if (path === 'chart.padding') {
      const spacing = (k: string) => l10n.localize(`cpanel.tabs.chart.spacing_dialog.${k}`);
      const parts = paddingParts(value as string | number, {
        top: spacing('pad_top'), right: spacing('pad_right'),
        bottom: spacing('pad_bottom'), left: spacing('pad_left'),
        topAndBottom: this._text('top_and_bottom'), leftAndRight: this._text('left_and_right'),
        allSides: this._text('all_sides'),
      });
      // Its sides as a list of their own, rows indented under the
      // padding's name, their sizes in the value column (.parts)
      return html`<dl class="parts">${parts.map(([name, px]) =>
        html`<dt>${name}</dt><dd>${px}px</dd>`)}</dl>`;
    }
    // A control's own label may be a localization key; a value never is
    const text = formatSettingValue(settingMeta(METADATA, path), value, this._text('on'), this._text('off'));
    return text.startsWith('cpanel.') ? l10n.localize(text) : text;
  }

  // A list of settings: each one's label and value, and whose the value is
  // where it's the reader's
  protected _renderSettings(settings: readonly StyleSummarySetting[], nested = false) {
    return html`
      <dl class=${nested ? 'nested' : nothing}>
        ${settings.map(({ path, value, from }) => html`
          <dt>${this._label(path)}</dt>
          <dd class=${path === 'chart.padding' ? 'has-parts' : nothing}>${this._value(path, value)}${from === 'style'
            ? nothing
            : html` <span class="whose">(${this._text(from === 'change' ? 'your_change' : 'your_preference')})</span>`}</dd>
        `)}
      </dl>
    `;
  }

  // A group's content: its settings, those of an axis nested under the
  // axis's name, then a button that opens its dialog with their controls
  // highlighted. Shared by both views. `unchosen`: side by side, a group
  // not showing, which still takes its room (see .group-panel) but is
  // hidden, and inert, so it's out of the tab order and the accessibility
  // tree.
  protected _renderGroupBody(group: StyleGroup, unchosen = false) {
    const l10n = this._globalState.l10n;
    const plain = group.settings.filter(s => !axisOf(s.path));
    const axes = (['horiz', 'vert'] as const)
      .map(axis => [axis, group.settings.filter(s => axisOf(s.path) === axis)] as const)
      .filter(([, list]) => list.length);
    const dialog = group.dialog;
    const canOpen = !!dialog && this._paraState.config.chart.style !== 'asAuthored'
      && !!this.controlPanel?.hasSettingsDialog(dialog.dialog);
    return html`
      <div class="group-body ${unchosen ? 'unchosen' : ''}" ?inert=${unchosen}>
        ${plain.length ? this._renderSettings(plain) : nothing}
        ${axes.map(([axis, list]) => html`
          <div class="nested-name">${l10n.localize(`cpanel.tabs.chart.axes_dialog.${axis}_axis`)}</div>
          ${this._renderSettings(list, true)}
        `)}
        ${dialog ? html`
          <button class="open-dialog" ?disabled=${!canOpen}
            @click=${() => this.controlPanel?.openSettingsDialog(dialog.dialog, group.settings.map(s => s.path))}
          >${gearIcon}<span>${this._text('open')} ${l10n.localize(dialog.title)}</span></button>
        ` : nothing}
      </div>
    `;
  }

  // THE LIST VIEW: a disclosure per group, named for its dialog, opening
  // below its name. The open button is inside, not in the summary: the
  // summary is itself a button, and a button inside one doesn't work well
  // with screen readers.
  // Expand all opens every group; once they're all open, it's Collapse all.
  protected _renderList(groups: readonly StyleGroup[]) {
    const allOpen = groups.every((_, i) => this._openGroups.has(i));
    return html`
      <button class="expand-all" @click=${() => {
        this._openGroups = allOpen ? new Set() : new Set(groups.map((_, i) => i));
      }}>${this._text(allOpen ? 'collapse_all' : 'expand_all')}</button>
      <div class="groups">
        ${groups.map((group, i) => html`
          <details class="group" .open=${this._openGroups.has(i)}
            @toggle=${(e: Event) => this._setGroupOpen(i, (e.target as HTMLDetailsElement).open)}>
            <summary>${this._groupName(group)}</summary>
            ${this._renderGroupBody(group)}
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
  protected _renderSideBySide(groups: readonly StyleGroup[]) {
    // The style may have fewer groups than when one was chosen
    const selected = Math.min(this._selectedGroup, groups.length - 1);
    return html`
      <div class="side-by-side">
        <div role="tablist" aria-orientation="vertical"
          aria-label=${this._text('title')}
          @keydown=${(e: KeyboardEvent) => this._onTabKey(e, groups.length)}>
          ${groups.map((group, i) => html`
            <button role="tab" class="group-tab" id="style-tab-${i}"
              aria-selected=${i === selected ? 'true' : 'false'}
              aria-controls="style-panel"
              tabindex=${i === selected ? 0 : -1}
              @click=${() => { this._selectedGroup = i; }}
            >${this._groupName(group)}</button>
          `)}
        </div>
        <div role="tabpanel" id="style-panel" class="group-panel"
          aria-labelledby="style-tab-${selected}">
          ${groups.map((group, i) => this._renderGroupBody(group, i !== selected))}
        </div>
      </div>
    `;
  }

  // The tabs' keys: up and down (wrapping), Home and End, each choosing the
  // group and moving focus to it
  protected _onTabKey(e: KeyboardEvent, count: number) {
    const current = Math.min(this._selectedGroup, count - 1);
    const next = {
      ArrowDown: (current + 1) % count,
      ArrowUp: (current - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    this._selectedGroup = next;
    this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLElement>(`#style-tab-${next}`)?.focus());
  }

  // The dialog: the Style dropdown with New, and List view; what the style
  // is based on; for one of the reader's own styles, its name and Delete;
  // Export, Copy, Copy as CSS, and Import (not for Standard, which has no
  // values of its own); then the style's settings, grouped by dialog, in
  // the view chosen, or a line saying nothing differs from Standard
  render() {
    const l10n = this._globalState.l10n;
    const settings = this._paraState.styleSettings();
    const own = this._paraState.customStyleInEffect;
    const listed = groupStyleSettings(settings, path => settingMeta(METADATA, path));
    // One of the reader's own: every dialog it can open, in order, with or
    // without settings, since that's how settings get into it
    const groups = own
      ? [...STYLE_DIALOGS.map(dialog => listed.find(g => g.dialog === dialog) ?? { dialog, settings: [] }),
        ...listed.filter(g => !g.dialog)]
      : listed;
    const reset = this._paraState.resettableStyle;
    return html`
      <fizz-dialog
        ${ref(this._dialogRef)}
        heading=${this._text('title')}
        .buttons=${[
          ...reset ? [resetButton(l10n.localize('cpanel.dialogs.reset'), () => this._reset())] : [],
          { tag: 'ok', text: this.btnText },
        ]}
      >
        <!-- The Style dropdown and New on the left; List view on the right -->
        <div class="top-row">
          <div class="style-row">
            ${this._paraState.settingControls.info('chart.style')
              ?.render(this._paraState.styleChoices(key => l10n.localize(key)))}
            <button @click=${() => this._new()}>${this._text('new')}</button>
          </div>
          ${this._paraState.settingControls.info('controlPanel.isStyleListView')?.render()}
        </div>
        <!-- What the style in effect is based on, read-only -->
        <p class="basis">${this._text('based_on').replace('{basis}',
          this._paraState.styleBasis === 'minimal' ? 'Minimal' : 'Standard')}</p>
        <!-- One of the reader's own styles: its name, which renames it
             when changed, and Delete -->
        ${own ? html`
          <div class="own-style">
            <label>
              <span>${this._text('name')}</span>
              <input type="text" ${ref(this._nameRef)} .value=${own.style.name}
                @change=${(e: Event) => this._rename(own.key, e.target as HTMLInputElement)}>
            </label>
            <button @click=${() => this._delete(own.key, own.style.name)}>${this._text('delete')}</button>
          </div>
        ` : nothing}
        <!-- No intro, so there's nothing extra to read: only a line when
             there's no list -->
        ${!groups.length ? html`<p>${this._text('none')}</p>`
          : this._paraState.config.controlPanel.isStyleListView ? this._renderList(groups) : this._renderSideBySide(groups)}
        ${this._renderExports()}
      </fizz-dialog>
      <fizz-conf-dialog ${ref(this._confirmRef)}></fizz-conf-dialog>
    `;
  }

  // EXPORTS: the style in effect as a manifest snippet file (Export), the
  // same on the clipboard (Copy), or as CSS custom properties (Copy as CSS),
  // each with the reader's changes to it but not their saved preferences
  // (ParaState.styleDefinition()); not for Standard, which has no values of
  // its own. Import adds a style file as one of the reader's own.
  protected _renderExports() {
    const style = this._paraState.styleDefinition();
    return html`
      <div class="export-row">
        ${style ? html`
          <button @click=${() => this._export()}>${this._text('export')}</button>
          <button @click=${() => this._copy(JSON.stringify(styleSnippet(style), null, 2), 'copied')}
          >${this._text('copy')}</button>
          <button @click=${() => this._copy(styleCss(style), 'copied_css')}>${this._text('copy_css')}</button>
        ` : nothing}
        <!-- Opens the hidden file picker below; the import starts when a
             file is chosen -->
        <button @click=${() => this._importRef.value?.click()}>${this._text('import')}</button>
        <input ${ref(this._importRef)} type="file" accept=".json,application/json" hidden
          @change=${(e: Event) => this._import(e.target as HTMLInputElement)}>
      </div>
      <p role="status" class="export-status">${this._status}</p>
    `;
  }

  // Download the style as <name>.paracharts-style.json, through a temporary
  // object URL and an unattached link, as the preferences export does
  protected _export() {
    const style = this._paraState.styleDefinition();
    if (!style) return;
    const blob = new Blob([JSON.stringify(styleSnippet(style), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = styleFileName(style);
    link.click();
    URL.revokeObjectURL(url);
    this._status = this._text('exported').replace('{file}', link.download);
  }

  // Put `text` on the clipboard, and say so (`done`), or that it couldn't
  // (the page may not allow it)
  protected async _copy(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      this._status = this._text(done);
    } catch {
      this._status = this._text('copy_failed');
    }
  }

  // IMPORT: a style file (a manifest snippet, or a whole manifest) added as
  // one of the reader's own styles and chosen, named as in the file
  // ("Imported style" if it has none), numbered if one of theirs has that
  // name. A file that isn't JSON or holds no style says so.
  protected async _import(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    // Clear the picker, so choosing the same file again still fires change
    input.value = '';
    if (!chosen) return;
    let style: ReturnType<typeof readStyleSnippet>;
    try {
      // A style file holds only look: what's kept with any style is dropped
      style = readStyleSnippet(JSON.parse(await chosen.text()), isKeptWithAnyStyle);
    } catch {
      style = undefined;
    }
    if (!style) {
      this._status = this._text('import_invalid');
      return;
    }
    const used = new Set(Object.values(this._paraState.preferences?.customStyles ?? {}).map(s => s.name));
    const base = style.name.trim() || this._text('imported_name');
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base} ${n}`;
    if (!this._paraState.importCustomStyle({ ...style, name })) return;
    this._status = this._text('imported').replace('{name}', name);
  }

  // NEW: a copy of the style in effect, with the reader's changes to it,
  // named "<style> copy" (numbered if that's taken), chosen; then its name
  // field is focused, with the name selected, to type a new one
  protected async _new() {
    const l10n = this._globalState.l10n;
    // Its own name, without its basis: the copy shows its basis itself
    const current = this._paraState.styleName(key => l10n.localize(key));
    const used = new Set(Object.values(this._paraState.preferences?.customStyles ?? {}).map(s => s.name));
    const base = this._text('copy_name').replace('{name}', current);
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base} ${n}`;
    if (!this._paraState.newCustomStyle(name)) return;
    await this.updateComplete;
    this._nameRef.value?.focus();
    this._nameRef.value?.select();
  }

  // A new name typed (and the field left, or Enter): an empty one keeps the
  // old name
  protected _rename(key: string, input: HTMLInputElement) {
    const name = input.value.trim();
    const old = this._paraState.preferences?.customStyles[key]?.name ?? '';
    if (!name) {
      input.value = old;
      return;
    }
    if (name !== old) this._paraState.renameCustomStyle(key, name);
  }

  // DELETE: asks first ("Delete the style <name>?"); the chart goes back to
  // its author's style
  protected async _delete(key: string, name: string) {
    // Split around the placeholder so the name can be bold
    const [before, after = ''] = this._text('confirm_delete').split('{name}');
    const ok = await this._confirmRef.value!.show(
      html`${before}<strong>${name}</strong>${after}`, this._text('cancel'), this._text('delete'));
    if (ok) this._paraState.deleteCustomStyle(key);
  }

  // The reader's changes to the style forgotten: Minimal's own settings
  // back to their defaults (UserPreferenceManager forgets the saved
  // values), or their changes to the author's style
  protected _reset() {
    const reset = this._paraState.resettableStyle;
    if (reset === 'minimal') {
      resetSettings(this._paraState, Object.keys(MINIMAL_SETTINGS).map(own => `ui.minimal.${own}`));
    } else if (reset === 'custom') {
      this._paraState.resetCustomStyle();
    } else {
      this._paraState.resetAuthorStyleEdits();
    }
    this.requestUpdate();
  }

  /**
   * Show the dialog
   */
  async show() {
    this._status = '';
    await this._dialogRef.value!.show();
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-style-dialog': ChartStyleDialog;
  }
}
