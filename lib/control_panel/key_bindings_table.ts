// KEY BINDINGS TABLE: the reference list of keyboard controls, shown in the
// "Keyboard controls" dialog from the Controls tab. Actions are grouped
// (navigation, selection, sound, display, other), each with its keys spelled
// out for the platform (Option and Command on a Mac). An action whose keys
// take different arguments (Move: one key per direction) gets a row per
// meaning.

import { ParaComponent } from '../components';
import { ACTION_GROUPS, actionMap, type ActionArgumentMap, type ActionGroup } from '../state/action_map';
import { formatKeyId } from '../state/key_combo';

import { html, css } from 'lit';
import { customElement } from 'lit/decorators.js';

interface Row {
  label: string;
  keyIds: string[];
}

/**
 * @internal
 */
@customElement('para-key-bindings-table')
export class KeyBindingsTable extends ParaComponent {
  static styles = css`
    :host {
      display: block;
      max-height: 60vh;
      overflow-y: auto;
    }
    table {
      border-collapse: collapse;
    }
    th, td {
      text-align: start;
      padding: 0.25rem 0.75rem 0.25rem 0;
      vertical-align: top;
    }
    thead th {
      text-transform: capitalize;
      border-bottom: 1px solid color-mix(in srgb, currentColor 30%, transparent);
    }
    tbody th[scope="rowgroup"] {
      padding-top: 0.75rem;
      font-size: 1.05em;
    }
    tbody th[scope="row"] {
      font-weight: normal;
    }
    .none {
      opacity: 0.7;
    }
  `;

  // A string from the locale file, or undefined if there's none
  protected _lookup(path: string): string | undefined {
    try {
      const text = this._globalState.l10n.localize(path);
      return typeof text === 'string' ? text : undefined;
    } catch {
      return undefined;
    }
  }

  protected _text(key: string): string {
    return this._lookup(`cpanel.tabs.controls.keys_dialog.${key}`) ?? key;
  }

  // What an action's arguments mean, e.g. "left" for a move left, or
  // undefined if they need no explaining
  protected _describeArgs(action: string, args?: ActionArgumentMap): string | undefined {
    if (!args) return undefined;
    const parts = Object.entries(args)
      .map(([name, value]) => this._lookup(`cpanel.tabs.controls.keys_dialog.args.${action}.${name}.${value}`))
      .filter((text): text is string => !!text);
    return parts.length ? parts.join(', ') : undefined;
  }

  protected _rows(action: string): Row[] {
    const label = this._lookup(`cpanel.tabs.controls.keys_dialog.actions.${action}`)
      ?? actionMap[action as keyof typeof actionMap].label;
    const bindings = this._paraState.keymapManager.keysForAction(action);
    if (!bindings.some(binding => this._describeArgs(action, binding.args))) {
      return [{ label, keyIds: bindings.map(binding => binding.keyId) }];
    }
    // One row per distinct meaning, in the order the keys were bound
    const rows = new Map<string, Row>();
    for (const binding of bindings) {
      const detail = this._describeArgs(action, binding.args);
      const rowLabel = detail ? `${label}: ${detail}` : label;
      const row = rows.get(rowLabel) ?? { label: rowLabel, keyIds: [] };
      row.keyIds.push(binding.keyId);
      rows.set(rowLabel, row);
    }
    return [...rows.values()];
  }

  render() {
    const keyName = (name: string) => this._lookup(`keys.${name}`);
    const groups = new Map<ActionGroup, string[]>(ACTION_GROUPS.map(group => [group, []]));
    for (const [action, info] of Object.entries(actionMap)) {
      groups.get(info.group ?? 'other')!.push(action);
    }
    return html`
      <table>
        <thead>
          <tr>
            <th scope="col">${this._text('action')}</th>
            <th scope="col">${this._text('keys')}</th>
          </tr>
        </thead>
        ${[...groups].filter(([, actions]) => actions.length).map(([group, actions]) => html`
          <tbody>
            <tr>
              <th scope="rowgroup" colspan="2">${this._text(`groups.${group}`)}</th>
            </tr>
            ${actions.flatMap(action => this._rows(action)).map(row => html`
              <tr>
                <th scope="row">${row.label}</th>
                <td>
                  ${row.keyIds.length
                    ? row.keyIds.map(id => formatKeyId(id, keyName)).join(', ')
                    : html`<span class="none">${this._text('none')}</span>`}
                </td>
              </tr>
            `)}
          </tbody>
        `)}
      </table>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'para-key-bindings-table': KeyBindingsTable;
  }
}
