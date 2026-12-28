// SPARKBRAILLE STRIP: the component in a real chart's Data tab.
//
// Why: a saved "on" left the strip hidden after a reload (its wrapper had a
// fixed `hidden` attribute), and B then took two presses; Tab couldn't leave the strip; and changing only
// the fill didn't redraw it.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { LitElement } from 'lit';
import { modelFromInlineManifest } from '@fizz/chartsignal-internal';
import '../../../../lib/parachart/parachart';
import type { ParaChart } from '../../../../lib/parachart/parachart';
import type { DataPanel } from '../../../../lib/control_panel/tab_panels/data';
import { labelToBraille } from '../../../../lib/components/sparkbraille/glyphs';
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
  it('draws with the cell layout, fill, and six-dot settings', async () => {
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
    // 1 2 3 4 in three heights: the lowest, the middle, and the top twice
    expect(await drawWith({ isSparkBrailleSixDot: true })).toBe('⠔⠉');
  });
});

describe('the number of braille cells', () => {
  it('sets the length of a proportional strip', async () => {
    const { panel, strip } = await dataTab();
    const paraState = (panel as any)._paraState;
    paraState.sparkBrailleInfo = {
      data: JSON.stringify([{ label: 'Acme', value: 1 }, { label: 'Blobbo', value: 3 }]),
      isProportional: true, currentSeries: ''
    };
    const lengthWith = async (cellCount: number) => {
      paraState.updateConfig((draft: any) => {
        draft.controlPanel.sparkBrailleCellCount = cellCount;
      });
      await panel.updateComplete;
      await strip.updateComplete;
      return shown(strip).length;
    };
    expect(await lengthWith(16)).toBe(16);
    expect(await lengthWith(40)).toBe(40);
    // From a manifest or a script, which the field's limit doesn't stop
    expect(await lengthWith(1e9)).toBe(160);
    expect(await lengthWith('abc' as any)).toBe(20);
    // Set on the strip itself
    strip.cellCount = NaN;
    await strip.updateComplete;
    expect(shown(strip)).toHaveLength(20);

    // The series label and its gap are part of the count
    // (stubbed, as this chart has no series)
    vi.spyOn(strip as any, '_seriesLabel', 'get').mockReturnValue('Share');
    // 16 cells for the data, which 3 to 1 fills
    expect(await lengthWith(22)).toBe(22);
    expect(shown(strip).endsWith('\u2800' + labelToBraille('Share'))).toBe(true);
  });
});

describe('pressing a cell', () => {
  /** What pressing each of these cells asks the chart to read */
  async function press(settings: object, cells: number[], label?: string) {
    const { panel, strip } = await dataTab();
    const paraState = (panel as any)._paraState;
    const read = vi.spyOn(panel as any, '_readPoints').mockImplementation(() => {});
    if (label) vi.spyOn(strip as any, '_seriesLabel', 'get').mockReturnValue(label);
    paraState.sparkBrailleInfo = { data: '1 2  4', currentSeries: '', seriesKey: 'North' };
    paraState.updateConfig((draft: any) => {
      Object.assign(draft.controlPanel, settings);
    });
    await panel.updateComplete;
    await strip.updateComplete;
    // happy-dom has no layout, so a click can't have a position
    const cellAt = vi.spyOn(strip as any, '_cellAt');
    for (const cell of cells) {
      cellAt.mockReturnValue(cell);
      strip.shadowRoot!.querySelector('pre')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }
    return read.mock.calls;
  }

  it("reads the cell's point, and nothing for a missing value or outside the cells", async () => {
    expect(await press({}, [1, 2, 3, 4, -1])).toEqual([[[1]], [[3]]]);
  });

  it('reads both points in the two-value layout', async () => {
    expect(await press({ sparkBrailleCellLayout: 'pair' }, [0, 1]))
      .toEqual([[[0, 1]], [[3]]]);
  });

  it('skips a label that comes first', async () => {
    expect(await press({ sparkBrailleLabelPosition: 'before' }, [0, 2, 3], 'Ab'))
      .toEqual([[[0]]]);
  });

  it('reads the first and last cells after a label with a gap that is not a whole number', async () => {
    // 1.5 is drawn as 2, after the 2 cells of the label
    expect(await press({ sparkBrailleLabelPosition: 'before', sparkBrailleLabelGap: 1.5 }, [3, 4, 7], 'Ab'))
      .toEqual([[[0]], [[3]]]);
  });

  it("visits the points through the API and announces them, without the chart's cursor", async () => {
    const { panel } = await dataTab();
    const paraState = (panel as any)._paraState;
    const facet = (label: string, variableType: string) => ({
      label, variableType, measure: 'ratio', datatype: 'number',
      displayType: { type: 'axis', orientation: label === 'x' ? 'horizontal' : 'vertical' }
    });
    // The real model and API; there's no nav map, so using the cursor would throw
    const model = modelFromInlineManifest({ jim: { version: '0.0.0', datasets: [{
      title: 'Test', representation: { type: 'chart', subtype: 'line' },
      facets: { x: facet('x', 'independent'), y: facet('y', 'dependent') },
      series: [{
        key: 'North', theme: { baseQuantity: 'q', baseKind: 'number' },
        records: [{ x: '1', y: '10' }, { x: '2', y: '20' }, { x: '3', y: '30' }]
      }],
      data: { source: 'inline' }
    }] } } as any);
    vi.spyOn(paraState, 'model', 'get').mockReturnValue(model);
    vi.spyOn(paraState, 'chartInfo', 'get').mockReturnValue({
      storeDidChange: async () => {},
      summarizer: { getDatapointSummary: (point: any) => `value ${point.facetValueAsNumber('y')}` }
    });
    const announce = vi.spyOn(paraState, 'announce').mockImplementation(() => {});
    // The library makes its own keys from the manifest's
    const seriesKey = model.series[0].key;
    paraState.sparkBrailleInfo = { data: '10 20 30', currentSeries: '', seriesKey };
    (panel as any)._readPoints([1, 2]);
    expect([...paraState.visitedDatapoints]).toEqual([`${seriesKey}@1`, `${seriesKey}@2`]);
    expect(announce).toHaveBeenCalledWith(['value 20', 'value 30']);
    // Nothing to remove later, unlike a highlight
    expect(model.annotations).toEqual([]);
  });
});

describe('the label gap field', () => {
  /** The label gap field in SparkBraille Options, the strip, and a way to change settings */
  async function gapField() {
    const { panel, strip } = await dataTab();
    const paraState = (panel as any)._paraState;
    const dialog = panel.shadowRoot!.querySelector('#sparkbraille-settings-dialog') as LitElement;
    const control = litElements(dialog.shadowRoot!)
      .find(el => el.localName === 'para-textfield-setting-control')!;
    // It renders after the dialog it's in
    const input = await vi.waitFor(() => {
      const found = control.shadowRoot?.querySelector('input');
      if (!found) throw new Error('not rendered yet');
      return found;
    });
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };
    const set = (settings: object) => paraState.updateConfig((draft: any) => {
      Object.assign(draft.controlPanel, settings);
    });
    const gap = () => paraState.config.controlPanel.sparkBrailleLabelGap;
    return { panel, strip, input, type, set, gap };
  }

  it('sets the gap', async () => {
    const { panel, strip, type, gap } = await gapField();
    type('5');
    expect(gap()).toBe(5);
    await panel.updateComplete;
    expect(strip.labelGap).toBe(5);
  });

  it('starts at 1, and takes 0 to 5', async () => {
    const { input, type, gap } = await gapField();
    expect(input.value).toBe('1');
    type('0');
    expect(gap()).toBe(0);
    // Too many: not saved while typing, and the most allowed on leaving
    type('6');
    expect(gap()).toBe(0);
    input.dispatchEvent(new Event('change'));
    expect(gap()).toBe(5);
  });

  it('is at most 5 in the strip, even if a manifest or script sets more', async () => {
    const { panel, strip, set } = await gapField();
    set({ sparkBrailleLabelGap: 1e9 });
    await panel.updateComplete;
    await strip.updateComplete;
    expect(strip.labelGap).toBe(5);
  });

  it('is disabled while the series label is off', async () => {
    const { input, set } = await gapField();
    expect(input.disabled).toBe(false);
    set({ sparkBrailleLabelPosition: 'none' });
    await vi.waitFor(() => expect(input.disabled).toBe(true));
  });
});

describe('the number of braille cells field', () => {
  it('starts at 20, and takes 14 to 160', async () => {
    const { panel } = await dataTab();
    const paraState = (panel as any)._paraState;
    const count = () => paraState.config.controlPanel.sparkBrailleCellCount;
    const dialog = panel.shadowRoot!.querySelector('#sparkbraille-settings-dialog') as LitElement;
    const input = await vi.waitFor(() => {
      // The dialog's second number field, after the label gap
      const found = litElements(dialog.shadowRoot!)
        .filter(el => el.localName === 'para-textfield-setting-control')[1]
        ?.shadowRoot?.querySelector('input');
      if (!found) throw new Error('not rendered yet');
      return found;
    });
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };
    expect(input.value).toBe('20');
    type('80');
    expect(count()).toBe(80);
    type('14');
    expect(count()).toBe(14);
    // Too few: not saved while typing, and the lowest allowed on leaving
    type('80');
    type('13');
    expect(count()).toBe(80);
    input.dispatchEvent(new Event('change'));
    expect(count()).toBe(14);
    // Too many
    type('161');
    expect(count()).toBe(14);
    input.dispatchEvent(new Event('change'));
    expect(count()).toBe(160);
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
