// THE CUSTOM PALETTE DIALOG: its 14 colors, how they're saved, and its
// warnings about colors that are hard to see against the chart's background.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlobalState } from '../../../../lib/state';
import { UserPreferenceManager } from '../../../../lib/state/preference_manager';
import '../../../../lib/control_panel/dialogs/custom_palette_dialog';
import type { CustomPaletteDialog } from '../../../../lib/control_panel/dialogs/custom_palette_dialog';
import { cssColorToHex } from '../../../../lib/common/contrast';

let manager: UserPreferenceManager;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  // The browser's own reading of a color, which this environment doesn't have
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => {
    let color = '#000000';
    return {
      get fillStyle() { return color; },
      // Named colors are ones that only the browser reads, not cssColorToHex()
      set fillStyle(value: string) {
        color = ({ snow: '#fffafa', navy: '#000080' } as Record<string, string>)[value]
          ?? cssColorToHex(value) ?? color;
      },
    };
  }) as never);
});

afterEach(() => {
  manager.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** The dialog, open on a new palette that starts from the default one */
async function open(settings = {}) {
  const globalState = new GlobalState({});
  globalState.init();
  const state = globalState.createParaState();
  manager = new UserPreferenceManager(globalState.paraState);
  manager.init();
  globalState.paraState.preferences = manager;
  globalState.paraState.updateConfig(draft => { Object.assign(draft.color, settings); });
  const dialog = document.createElement('para-custom-palette-dialog') as CustomPaletteDialog;
  dialog.globalState = globalState;
  document.body.append(dialog);
  await dialog.updateComplete;
  void dialog.show(globalState.paraState.colors.palette);
  await dialog.updateComplete;
  const all = <T extends Element>(selector: string) => [...dialog.shadowRoot!.querySelectorAll<T>(selector)];
  /** Type a value into one of the dialog's fields, by its place */
  const fill = async (selector: string, index: number, value: string) => {
    const input = all<HTMLInputElement>(selector)[index];
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await dialog.updateComplete;
  };
  const warnings = () => all('.contrast-warnings li').map(li => li.textContent!.replace(/\s+/g, ' ').replace(' :', ':').trim());
  return { dialog, all, fill, warnings, state };
}

const PICKERS = '.color input[type="color"]';
const NAMES = '.color input[type="text"]';

describe('the Custom Palette dialog', () => {
  it('has 14 colors, all different, and saves them all', async () => {
    const { dialog, all } = await open();
    expect(new Set(all<HTMLInputElement>(PICKERS).map(input => input.value)).size).toBe(14);
    expect(all(NAMES)).toHaveLength(14);
    (dialog as any)._save();
    expect(manager.userPalettes['user-1'].colors).toHaveLength(14);
  });

  it('warns about a color that\'s hard to see, by name, until it\'s changed', async () => {
    const { fill, warnings } = await open();
    await fill(NAMES, 2, 'snow');
    await fill(PICKERS, 2, '#fafafa');
    expect(warnings().filter(text => text.startsWith('snow'))).toEqual(['snow: WCAG 1.0:1 (AA fail)']);
    await fill(PICKERS, 2, '#003366');
    expect(warnings().filter(text => text.startsWith('snow'))).toEqual([]);
  });

  it('warns about a hard-to-see color as soon as it opens, however it\'s written', async () => {
    const { dialog, all, fill } = await open();
    const whites = ['rgb(255, 255, 255)', '#fff', '#ffffff', 'snow'];
    manager.addUserPalette({
      name: 'Mine', colors: [...whites, 'navy'].map(value => ({ name: value, value })),
    });
    const palettes = (dialog as any)._paraState.colors.palettes;
    void dialog.show(palettes.find((p: { key: string }) => p.key === 'user-1'), 'user-1');
    await dialog.updateComplete;
    const failing = () => all('.color').slice(0, 5).map(entry => entry.hasAttribute('aria-description'));
    expect(all<HTMLInputElement>(PICKERS).slice(0, 5).map(input => input.value))
      .toEqual(['#ffffff', '#ffffff', '#ffffff', '#fffafa', '#000080']);
    expect(failing()).toEqual([true, true, true, true, false]);
    for (let i = 0; i < 4; i++) await fill(PICKERS, i, '#003366');
    expect(failing()).toEqual([false, false, false, false, false]);
    (dialog as any)._save();
    expect(manager.userPalettes['user-1'].colors[4].value).toBe('#000080');
  });

  it('highlights each color that\'s in the warnings, and says why', async () => {
    const { all, fill } = await open();
    const highlighted = () => all('.color').map((entry, i) => ({ i, why: entry.getAttribute('aria-description') }))
      .filter(({ why }) => why !== null);
    for (let i = 0; i < 14; i++) await fill(PICKERS, i, '#003366');
    expect(highlighted()).toEqual([]);
    // Two of the same color share one warning, but both are highlighted
    await fill(PICKERS, 2, '#fafafa');
    await fill(PICKERS, 9, '#fafafa');
    expect(all('.contrast-warnings li')).toHaveLength(1);
    expect(highlighted()).toEqual([2, 9].map(i => ({ i, why: 'May be hard to see' })));
  });

  it('calls an unnamed color by its number, as it would be saved', async () => {
    const { fill, warnings } = await open();
    await fill(NAMES, 2, '');
    await fill(PICKERS, 2, '#fafafa');
    expect(warnings().some(text => text.startsWith('color 3:'))).toBe(true);
  });

  it('checks against the background now, and has no box if every color passes', async () => {
    const { all, fill, warnings } = await open({ backgroundColor: 'oklch(0 0 0)' });
    for (let i = 0; i < 14; i++) await fill(PICKERS, i, '#ffffff');
    expect(all('.contrast-warnings')).toEqual([]);
    await fill(PICKERS, 0, '#111111');
    expect(warnings()).toHaveLength(1);
  });
});
