// SPARKBRAILLE STRIP: the component in a real chart's Data tab.
//
// Why: a saved "on" left the strip hidden after a reload (its wrapper had a
// fixed `hidden` attribute), and B then took two presses; Tab couldn't leave the strip; and changing only
// the fill didn't redraw it.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { LitElement } from 'lit';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';
import type { DataPanel } from '../../../../lib/control_panel/tab_panels/data';
import type { SparkBraille } from '../../../../lib/components/sparkbraille';

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

/** Every Lit element under `root`, inside shadow roots too. */
function litElements(root: Element | ShadowRoot): LitElement[] {
  const found: LitElement[] = [];
  for (const element of root.querySelectorAll('*')) {
    if (element instanceof LitElement) found.push(element);
    if (element.shadowRoot) found.push(...litElements(element.shadowRoot));
  }
  return found;
}

/** A settled chart's Data tab, its strip, and the strip's wrapper. */
async function dataTab() {
  const chart = document.createElement('para-chart') as ParaChart;
  document.body.append(chart);
  for (let pass = 0; pass < 20; pass++) {
    const elements = [chart, ...litElements(chart.shadowRoot!)];
    if ((await Promise.all(elements.map(el => el.updateComplete))).every(Boolean)) break;
  }
  const panel = litElements(chart.shadowRoot!)
    .find(el => el.localName === 'para-data-panel') as DataPanel;
  const wrapper = panel.shadowRoot!.querySelector('#sparkbraille') as HTMLElement;
  const strip = wrapper.querySelector('fizz-sparkbraille') as SparkBraille;
  return { panel, wrapper, strip };
}

const shown = (strip: SparkBraille) => strip.shadowRoot!.querySelector('pre')!.textContent!.trim();

describe('visibility', () => {
  it('follows isSparkBrailleVisible, however it was set', async () => {
    const { panel, wrapper } = await dataTab();
    expect(wrapper.hasAttribute('hidden')).toBe(true);
    // As the Control Panel sets it from a saved preference: not through
    // setSparkBrailleVisible()
    panel.isSparkBrailleVisible = true;
    await panel.updateComplete;
    expect(wrapper.hasAttribute('hidden')).toBe(false);
    panel.isSparkBrailleVisible = false;
    await panel.updateComplete;
    expect(wrapper.hasAttribute('hidden')).toBe(true);
  });

  it('shows the strip at once when turned on, so it can take focus', async () => {
    const { panel, wrapper } = await dataTab();
    panel.setSparkBrailleVisible(true);
    expect(wrapper.hasAttribute('hidden')).toBe(false);
  });
});

describe('the B key', () => {
  /**
   * Press B with the strip on or off, the panel open or closed, and the Data
   * tab selected or not. Opening the panel is stubbed: the tabs wait for a
   * slotchange event, which happy-dom doesn't send.
   */
  async function pressB(isOn: boolean, isPanelOpen: boolean, isDataTab: boolean) {
    const { panel, wrapper, strip } = await dataTab();
    const controlPanel = panel.controlPanel as any;
    panel.setSparkBrailleVisible(isOn);
    controlPanel._panelOpenOverride = isPanelOpen;
    vi.spyOn(controlPanel, 'isTabActive').mockReturnValue(isDataTab);
    const showTab = vi.spyOn(controlPanel, '_showTab').mockResolvedValue(undefined);
    const focus = vi.spyOn(strip, 'focus');
    await controlPanel.toggleSparkBraille();
    return {
      isOn: panel.isSparkBrailleVisible && !wrapper.hasAttribute('hidden'),
      broughtUp: showTab.mock.calls.length === 1 && focus.mock.calls.length > 0,
    };
  }

  it('turns the strip off when it is in view', async () => {
    expect(await pressB(true, true, true)).toEqual({ isOn: false, broughtUp: false });
  });

  it.each([
    // Before: these two turned it off, unseen
    ['on, with the panel closed (as after a reload)', true, false, true],
    ['on, with another tab showing', true, true, false],
    ['off, with the panel closed', false, false, true],
    ['off, with the Data tab showing', false, true, true],
  ])('shows and focuses it on the first press when it is %s', async (_name, ...state) => {
    expect(await pressB(...state)).toEqual({ isOn: true, broughtUp: true });
  });
});

describe('drawing', () => {
  it('redraws when only the fill changes', async () => {
    const { strip } = await dataTab();
    strip.data = '1 2 3 4';
    await strip.updateComplete;
    expect(shown(strip)).toBe('⣀⠤⠒⠉');
    strip.bar = true;
    await strip.updateComplete;
    expect(shown(strip)).toBe('⣀⣤⣶⣿');
  });
});

describe('options', () => {
  it('draws with the cell layout and fill settings', async () => {
    const { panel, strip } = await dataTab();
    const paraState = (panel as any)._paraState;
    paraState.sparkBrailleInfo = { data: '1 2 3 4', isBar: true, currentSeries: '' };
    /** The strip after changing these controlPanel settings */
    const drawWith = async (settings: object) => {
      paraState.updateConfig((draft: any) => {
        Object.assign(draft.controlPanel, settings);
      });
      await panel.updateComplete;
      await strip.updateComplete;
      return shown(strip);
    };
    expect(await drawWith({})).toBe('⣀⣤⣶⣿');
    expect(await drawWith({ sparkBrailleFill: 'never' })).toBe('⣀⠤⠒⠉');
    expect(await drawWith({ sparkBrailleCellLayout: 'left' })).toBe('⡀⠄⠂⠁');
    expect(await drawWith({ sparkBrailleCellLayout: 'pair' })).toBe('⡠⠊');
  });
});

describe('keys and editing', () => {
  /** Whether the strip cancels `event` */
  async function cancels(event: Event) {
    const { strip } = await dataTab();
    strip.shadowRoot!.querySelector('[role="textbox"]')!.dispatchEvent(event);
    return event.defaultPrevented;
  }
  const key = (name: string) =>
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });

  it('lets Tab move focus out', async () => {
    expect(await cancels(key('Tab'))).toBe(false);
  });

  it('blocks typing', async () => {
    expect(await cancels(key('a'))).toBe(true);
  });

  it('blocks every edit, such as a paste', async () => {
    expect(await cancels(new Event('beforeinput', { bubbles: true, cancelable: true }))).toBe(true);
  });
});
