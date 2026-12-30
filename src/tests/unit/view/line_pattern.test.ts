// A THRESHOLD'S LINE PATTERN (lib/view/line_pattern.ts, and threshold.ts,
// which draws it), and its setting in Marker Options.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modelFromInlineManifest, type PlaneModel } from '@fizz/chartsignal-internal';
import { afterEach, describe, expect, it } from 'vitest';
import { morseLengths } from '../../../../lib/common/morse';
import { MarkerSettingsDialog } from '../../../../lib/control_panel/dialogs/marker_dialog';
import { GlobalState } from '../../../../lib/state';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { AnnotationLayer } from '../../../../lib/view/layers/annotation/annotation_layer';
import { Threshold } from '../../../../lib/view/layers/annotation/threshold';
import { View } from '../../../../lib/view/base_view';
import { patternStroke } from '../../../../lib/view/line_pattern';
import { MorseCodeBars, MorseCodeLine } from '../../../stories/thresholds.stories';

const WIDTH = 3;
const sum = (lengths: number[]) => lengths.reduce((total, each) => total + each, 0);
/** Marks and gaps as they look: the round ends add the line's width to a mark, and take it from the gap */
const looks = (dashes: number[], width = WIDTH) => dashes.map((each, i) => i % 2 ? each - width : each + width);
const morse = (text: string, length = 600) => looks(patternStroke('morse', length, WIDTH, text).dashes!);
/** Lengths in units: the shortest is 1 */
const units = (lengths: number[]) => lengths.map(each => Math.round(each / Math.min(...lengths) * 10) / 10);
// Narrower than proper Morse code's
const spelled = (text: string) => [...morseLengths(text, { letter: 2, word: 3 }), 3];
const DASHED = patternStroke('dashed', 600, WIDTH, '');

afterEach(() => {
  SettingsManager.clearInstanceOverrides();
  document.body.replaceChildren();
});

describe('patternStroke', () => {
  it('has no dashes for a solid line, and even ones for a dashed one', () => {
    expect(patternStroke('solid', 600, WIDTH, 'Target')).toEqual({});
    expect(looks(DASHED.dashes!)).toEqual([12, 12]);
  });

  it('has round ends, and starts where the line does', () => {
    for (const pattern of ['dashed', 'dashDot', 'morse'] as const) {
      const { dashes, dashOffset, cap } = patternStroke(pattern, 600, WIDTH, 'Target');
      expect(cap).toBe('round');
      expect(dashOffset).toBe(-WIDTH / 2);
      expect(Math.min(...dashes!)).toBeGreaterThanOrEqual(0);
    }
  });

  it('goes by the line width', () => {
    for (const pattern of ['dashed', 'dashDot'] as const) {
      const [thin, thick] = [3, 6].map(width => patternStroke(pattern, 600, width, '').dashes!);
      expect(thick).toEqual(thin.map(each => each * 2));
    }
  });

  it('looks different for each pattern', () => {
    const looks = (['solid', 'dashed', 'dotted', 'dashDot', 'morse'] as const)
      .map(pattern => JSON.stringify(patternStroke(pattern, 600, WIDTH, 'Target')));
    expect(new Set(looks).size).toBe(looks.length);
  });
});

describe('Morse code', () => {
  it('spells the whole name, with a gap between words after it', () => {
    expect(units(morse('Station'))).toEqual(spelled('Station'));
  });

  it('ends exactly at the end of the line, with the name never cut off', () => {
    for (const length of [200, 437, 600, 1111]) {
      const marks = morse('Station', length);
      const gapAfter = marks.at(-1)!;
      const times = (length + gapAfter) / sum(marks);
      expect(times).toBeCloseTo(Math.round(times), 6);
      expect(times).toBeGreaterThanOrEqual(1);
      // Dots at least as long as the line is thick
      expect(Math.min(...marks)).toBeGreaterThanOrEqual(WIDTH - 1e-9);
    }
  });

  it('is only the first letter if the name does not fit once', () => {
    // An M is two dashes, and a gap as long as they are
    for (const name of ['Maximum allowed cows', '“Maximum allowed” cows']) {
      expect(units(morse(name, 200))).toEqual(units(spelled('m')));
    }
  });

  it('is dashed if it cannot be spelled, or not even a letter fits', () => {
    expect(patternStroke('morse', 600, WIDTH, '目標')).toEqual(DASHED);
    expect(patternStroke('morse', 4, WIDTH, 'Target')).toEqual(DASHED);
  });
});

/** A chart's state, and a horizontal threshold with this name in a chart 600 wide */
function threshold(id: string, text?: string) {
  const globalState = new GlobalState({});
  globalState.init();
  globalState.createParaState();
  const { paraState } = globalState;
  const dataLayer = { width: 600, height: 300 };
  const chartInfo = { yRangeInfo: { interval: { start: 0, end: 100 } } };
  const line = Object.create(Threshold.prototype, {
    paraview: { value: { paraState }, configurable: true }, annotID: { value: id }, align: { value: 40, writable: true }, text: { value: text },
    dataLayer: { value: dataLayer }, chartInfo: { value: chartInfo, configurable: true },
  }) as Threshold;
  return { globalState, paraState, line };
}

describe("a threshold's line", () => {
  const strokeOf = (line: Threshold) => (line as any)._lineStroke(600);

  it('is dashed unless it is set, and each has its own pattern', () => {
    const { paraState, line } = threshold('one', 'Target');
    const other = Object.create(line, { annotID: { value: 'two' } }) as Threshold;
    expect(strokeOf(line)).toEqual(DASHED);
    paraState.updateConfig(draft => { draft.marker.linePattern = 'morse'; }, false, 'one');
    expect(strokeOf(line)).toEqual(patternStroke('morse', 600, WIDTH, 'Target'));
    expect(strokeOf(other)).toEqual(DASHED);
  });

  it('spells its value if it has no text', () => {
    const { paraState, line } = threshold('one');
    paraState.updateConfig(draft => { draft.marker.linePattern = 'morse'; }, false, 'one');
    expect(strokeOf(line)).toEqual(patternStroke('morse', 600, WIDTH, '40'));
  });
});

describe("the edge around a threshold's line", () => {
  it.each(['horiz', 'vert'] as const)('is the same line, wider and under it, in the background color (%s)', orientation => {
    const { paraState, line } = threshold('one', 'Target');
    paraState.updateConfig(draft => { draft.marker.linePattern = 'morse'; }, false, 'one');
    // What drawing it needs of a chart
    const children: any[] = [];
    const nothing = () => {};
    Object.defineProperties(line, {
      paraview: { value: { paraState: Object.create(paraState, { model: { value: { allFacetValues: () => [] } } }), requestUpdate: nothing, registerView: nothing, unregisterView: nothing } },
      chartInfo: { value: { yRangeInfo: { interval: { start: 0, end: 100 } }, xRangeInfo: { interval: { start: 0, end: 100 } } } },
      prepend: { value: (child: any) => children.unshift(child) },
    });
    line._createShapes(orientation, 40);
    expect(children.map(({ stroke }) => stroke)).toEqual(['var(--background-color)', 'var(--label-color)']);
    const [edge, inner] = children;
    expect(edge.strokeWidth).toBe(inner.strokeWidth + 4);
    expect(edge.points).toEqual(inner.points);
    expect(edge.options.lineStroke).toEqual(inner.options.lineStroke);
    expect(inner.options.lineStroke.dashes).toBeDefined();
  });
});

describe('Marker Options', () => {
  it('has a line pattern for each threshold, by name, but not for one region alone', async () => {
    const { globalState, paraState } = threshold('one');
    MarkerSettingsDialog.registerControls(paraState);
    paraState.thresholds.push(
      { valueChoices: [], orientation: 'horiz', align: 10, text: 'High', name: 'High', annotID: 'high' } as any,
      { valueChoices: [], orientation: 'horiz', align: 5, name: '5', annotID: 'low' } as any);
    const dialog = document.createElement('para-marker-settings-dialog') as MarkerSettingsDialog;
    dialog.globalState = globalState;
    dialog.createDialogContent();
    document.body.append(dialog);
    await dialog.updateComplete;
    const lines = () => [...dialog.shadowRoot!.querySelectorAll('.marker-lines > *')].map(control => (control as any).label);
    expect(lines()).toEqual(['Line pattern of High', 'Line pattern of 5']);
    // One in Morse code also has when to play its name
    Object.assign(paraState.thresholds[0], { linePattern: 'morse' });
    Object.assign(paraState.thresholds[1], { linePattern: 'morse', orientation: 'vert' });
    dialog.shadowRoot!.querySelector('.marker-lines')!.dispatchEvent(new CustomEvent('select'));
    await dialog.updateComplete;
    expect(lines()).toEqual(['Line pattern of High', 'Play name of High', 'Line pattern of 5', 'Play name of 5']);
    const choices = [...dialog.shadowRoot!.querySelectorAll('.marker-lines > *')].map(control => (control as any).info.options.options);
    expect(choices[1]).toEqual(['while on the better side', 'when crossed', 'while above', 'while below']);
    expect(choices[3]).toEqual(['while on the better side', 'when crossed', 'while right of it', 'while left of it']);
    dialog.tempMarkerIndex = 0;
    dialog.requestUpdate();
    await dialog.updateComplete;
    expect(lines()).toEqual([]);
  });
});

describe('the layers', () => {
  it('have the lines in front of the data, and the backgrounds behind it', () => {
    const { paraState } = threshold('one');
    paraState.updateConfig(draft => { draft.marker.isChangeThresholdHighlightColor = true; }, false, 'threshold-0');
    // What drawing them needs of a chart
    const nothing = () => {};
    const paraview = {
      paraState, addDef: nothing, removeDef: nothing, requestUpdate: nothing, registerView: nothing, unregisterView: nothing,
      documentView: { chartLayers: { dataLayer: { width: 600, height: 300 } } },
    } as any;
    const line = Object.assign(new View(paraview), { orientation: 'horiz', align: 5, highlightPoints: () => [{ start: 0, end: 1 }, { start: 0.5, end: 1 }] });
    paraState.thresholds.push(line as any);
    const [behind, front] = (['background', 'foreground'] as const).map(type => {
      const layer = new AnnotationLayer(paraview, 600, 300, type);
      layer.renderChildren();
      return layer;
    });
    expect(front.group('threshold-lines')!.children).toEqual([line]);
    // The region above the line
    expect(behind.group('thresholds')!.children).toHaveLength(1);
    expect(behind.group('thresholds')!.children).not.toContain(line);
    paraState.clearThresholds();
    front.renderChildren();
    expect(front.group('threshold-lines')).toBeUndefined();
  });
});

describe('the stories', () => {
  it.each([MorseCodeLine, MorseCodeBars])('$name has a threshold called Target, within its values, in Morse code', ({ args }) => {
    const { filename, config } = args!;
    const manifest = JSON.parse(readFileSync(
      resolve(__dirname, '../../../stories/thresholds', filename!.split('/').at(-1)!), 'utf8'));
    const model = modelFromInlineManifest(manifest) as PlaneModel;
    expect(model.allThresholdAnnotations).toMatchObject([{ axis: 'y', value: 32, text: 'Target' }]);
    const values = model.series[0].datapoints.map(point => point.facetValueAsNumber('y')!);
    expect(values.some(value => value < 32) && values.some(value => value > 32)).toBe(true);
    expect(config).toEqual({ 'marker.linePattern': 'morse' });
  });
});
