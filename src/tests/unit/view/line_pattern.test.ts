// A THRESHOLD'S LINE PATTERN (lib/view/line_pattern.ts, and threshold.ts,
// which draws it), and its setting in Marker Options.
import { afterEach, describe, expect, it } from 'vitest';
import { morseLengths } from '../../../../lib/common/morse';
import { MarkerSettingsDialog } from '../../../../lib/control_panel/dialogs/marker_dialog';
import { GlobalState } from '../../../../lib/state';
import { SettingsManager } from '../../../../lib/state/settings_manager';
import { Threshold } from '../../../../lib/view/layers/annotation/threshold';
import { patternStroke } from '../../../../lib/view/line_pattern';

const WIDTH = 3;
const sum = (lengths: number[]) => lengths.reduce((total, each) => total + each, 0);
const morse = (text: string, length = 600) => patternStroke('morse', length, WIDTH, text).dashes!;
/** Dashes in units: the shortest is 1 */
const units = (dashes: number[]) => dashes.map(each => Math.round(each / Math.min(...dashes)));

afterEach(() => {
  SettingsManager.clearInstanceOverrides();
  document.body.replaceChildren();
});

describe('patternStroke', () => {
  it('has no dashes for a solid line, and the dashes it always had for a dashed one', () => {
    expect(patternStroke('solid', 600, WIDTH, 'Target')).toEqual({});
    expect(patternStroke('dashed', 600, WIDTH, 'Target')).toEqual({ dashes: [12, 12] });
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
    expect(units(morse('Station'))).toEqual([...morseLengths('Station'), 7]);
  });

  it('ends exactly at the end of the line, with the name never cut off', () => {
    for (const length of [200, 437, 600, 1111]) {
      const dashes = morse('Station', length);
      const gapAfter = dashes.at(-1)!;
      const times = (length + gapAfter) / sum(dashes);
      expect(times).toBeCloseTo(Math.round(times), 6);
      expect(times).toBeGreaterThanOrEqual(1);
      // Dots at least as long as the line is thick
      expect(Math.min(...dashes)).toBeGreaterThanOrEqual(WIDTH);
    }
  });

  it('is only the first letter if the name does not fit once', () => {
    expect(units(morse('Maximum allowed cows', 200))).toEqual([...morseLengths('m'), 7]);
    expect(units(morse('“Maximum allowed” cows', 200))).toEqual([...morseLengths('m'), 7]);
  });

  it('is dashed if it cannot be spelled, or not even a letter fits', () => {
    expect(patternStroke('morse', 600, WIDTH, '目標')).toEqual({ dashes: [12, 12] });
    expect(patternStroke('morse', 4, WIDTH, 'Target')).toEqual({ dashes: [12, 12] });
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
    paraview: { value: { paraState } }, annotID: { value: id }, align: { value: 40, writable: true }, text: { value: text },
    dataLayer: { value: dataLayer }, chartInfo: { value: chartInfo },
  }) as Threshold;
  return { globalState, paraState, line };
}

describe("a threshold's line", () => {
  const strokeOf = (line: Threshold) => (line as any)._lineStroke(600);

  it('is dashed unless it is set, and each has its own pattern', () => {
    const { paraState, line } = threshold('one', 'Target');
    const other = Object.create(line, { annotID: { value: 'two' } }) as Threshold;
    expect(strokeOf(line)).toEqual({ dashes: [12, 12] });
    paraState.updateConfig(draft => { draft.marker.linePattern = 'morse'; }, false, 'one');
    expect(strokeOf(line)).toEqual({ dashes: morse('Target') });
    expect(strokeOf(other)).toEqual({ dashes: [12, 12] });
  });

  it('spells its value if it has no text', () => {
    const { paraState, line } = threshold('one');
    paraState.updateConfig(draft => { draft.marker.linePattern = 'morse'; }, false, 'one');
    expect(strokeOf(line)).toEqual({ dashes: morse('40') });
  });
});

describe('Marker Options', () => {
  it('has a line pattern for each threshold, by name, but not for one region alone', async () => {
    const { globalState, paraState } = threshold('one');
    MarkerSettingsDialog.registerControls(paraState);
    paraState.thresholds.push(
      { orientation: 'horiz', align: 10, text: 'High', name: 'High', annotID: 'high' } as any,
      { orientation: 'horiz', align: 5, name: '5', annotID: 'low' } as any);
    const dialog = document.createElement('para-marker-settings-dialog') as MarkerSettingsDialog;
    dialog.globalState = globalState;
    dialog.createDialogContent();
    document.body.append(dialog);
    await dialog.updateComplete;
    const lines = () => [...dialog.shadowRoot!.querySelectorAll('.marker-lines > *')].map(control => (control as any).label);
    expect(lines()).toEqual(['Line pattern of High', 'Line pattern of 5']);
    dialog.tempMarkerIndex = 0;
    dialog.requestUpdate();
    await dialog.updateComplete;
    expect(lines()).toEqual([]);
  });
});
