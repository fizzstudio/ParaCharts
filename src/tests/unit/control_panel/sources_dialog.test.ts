// The Source Details dialog's markup: links that open the source at its words
import { afterEach, describe, expect, it } from 'vitest';
import '../../../../lib/control_panel/dialogs/sources_dialog';
import type { SourcesDialog } from '../../../../lib/control_panel/dialogs/sources_dialog';
import { GlobalState } from '../../../../lib/state';

afterEach(() => { document.body.innerHTML = ''; });

async function dialogWith(groups: SourcesDialog['groups']) {
  const dialog = document.createElement('para-sources-dialog');
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  dialog.globalState = globalState;
  dialog.groups = groups;
  document.body.append(dialog);
  await dialog.updateComplete;
  return dialog.shadowRoot!;
}

describe('the Source Details dialog', () => {
  it('links the title and the quoted words, and says that they open in a new tab', async () => {
    const root = await dialogWith([{
      heading: 'A report', url: 'https://example.org/a', facts: ['Someone'],
      items: [{ text: '2026: as published', notes: [], quotes: [{ text: 'It was 3', url: 'https://example.org/a#:~:text=It' }] }],
    }]);
    const links = [...root.querySelectorAll('a')];
    expect(links.map(link => link.textContent!.replace(/\s+/g, ' '))).toEqual(['A report (opens in a new tab)', '“It was 3” (opens in a new tab)']);
    expect(links.map(link => link.getAttribute('href'))).toEqual(['https://example.org/a', 'https://example.org/a#:~:text=It']);
    expect(links.every(link => link.rel === 'noopener noreferrer')).toBe(true);
    expect(root.querySelector('h3 a')).toBe(links[0]);
    expect(root.querySelectorAll('ul > li')).toHaveLength(1);
  });
  it('has no links without an address, and shows markup in the data as text', async () => {
    const root = await dialogWith([{ heading: '<b>No source</b>', facts: [], items: [{ text: '<i>x</i>', notes: [], quotes: [] }] }]);
    expect(root.querySelector('a, b, i')).toBeNull();
    expect(root.querySelector('h3')!.textContent).toBe('<b>No source</b>');
  });
});
