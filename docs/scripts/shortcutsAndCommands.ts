import keymap from '../../lib/state/action_map.json' with { type: 'json' };
import locale from '../../lib/assets/locales/en.json' with { type: 'json' };
import { formatKeyId } from '../../lib/state/key_combo.ts';

// The docs' keyboard table, built from the default keys (action_map.json)
// and the English strings of the Keyboard controls dialog, so it lists the
// same groups, labels and key names as the dialog.

type Hotkey = string | { keyID: string; args?: Record<string, string | number | boolean> };
type Action = { label: string; group?: string; hotkeys: Hotkey[] };

// The English strings: the dialog's labels and the key names
const strings = (locale as any).en;
const dialog = strings.cpanel.tabs.controls.keys_dialog;
const keyName = (name: string): string | undefined => strings.keys[name];
// The same order as ACTION_GROUPS in lib/state/action_map.ts; keep them in
// step
const groupOrder = ['navigation', 'selection', 'sound', 'display', 'other'];

// A key for the table: Windows names, with the Mac names after a slash when
// they differ. Keys matched by position show their US character.
function formatKey(id: string): string {
    const windows = formatKeyId(id, keyName, false);
    const mac = formatKeyId(id, keyName, true);
    return mac === windows ? windows : `${windows} / ${mac}`;
}

// What a key's arguments mean ("left" for a move left), as the dialog says
// it, or undefined if they need no explaining
function describeArgs(action: string, args?: Record<string, unknown>): string | undefined {
    if (!args) return undefined;
    const parts = Object.entries(args)
        .map(([name, value]) => dialog.args?.[action]?.[name]?.[String(value)])
        .filter((text): text is string => typeof text === 'string');
    return parts.length ? parts.join(', ') : undefined;
}

// A note on how keys are matched, then a table per group. As in the dialog,
// an action whose keys take different arguments gets a row per meaning,
// and an action without keys is listed with "none".
function keymapTable() {
    const actions = keymap as unknown as Record<string, Action>;
    const sections: string[] = [
        'Letters are matched by the letter typed, so they follow the keyboard layout. Digits and punctuation are matched by their position on the keyboard; the character shown is what that key types on a US keyboard. Other keys are matched by name.',
    ];
    for (const group of groupOrder) {
        const rows: string[] = [];
        for (const [action, info] of Object.entries(actions)) {
            if ((info.group ?? 'other') !== group) continue;
            const label = dialog.actions?.[action] ?? info.label;
            const byMeaning = new Map<string, string[]>();
            for (const hotkey of info.hotkeys) {
                const id = typeof hotkey === 'string' ? hotkey : hotkey.keyID;
                const args = typeof hotkey === 'string' ? undefined : hotkey.args;
                const detail = describeArgs(action, args);
                const rowLabel = detail ? `${label}: ${detail}` : label;
                byMeaning.set(rowLabel, [...(byMeaning.get(rowLabel) ?? []), formatKey(id)]);
            }
            if (!byMeaning.size) {
                rows.push(`| ${label} | (${dialog.none}) |`);
            }
            // A "|" would end the Markdown table cell, so it's escaped. (A
            // safeguard: key IDs write | as Shift+\, so none appear today.)
            for (const [rowLabel, keys] of byMeaning) {
                rows.push(`| ${rowLabel} | ${keys.map(key => `**${key.replace(/\|/g, '\\|')}**`).join(', ')} |`);
            }
        }
        if (rows.length) {
            sections.push(`## ${dialog.groups[group]}\n\n| Action | Keys |\n|---|---|\n${rows.join('\n')}`);
        }
    }
    return sections.join('\n\n');
}

export default { keymapTable };
