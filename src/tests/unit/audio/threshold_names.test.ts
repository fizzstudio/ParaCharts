// THRESHOLDS THAT PLAY THEIR NAMES (lib/audio/threshold_names.ts): which moves
// cross one, what's played when, and what stops it; and that navigation, playing
// through a chart, and key presses use it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// First, since the chart types import each other
import '../../../../lib/chart_types';
import { OscillatorAudioEngine } from '../../../../lib/audio';
import { Sonifier } from '../../../../lib/audio/sonifier';
import { isCrossed, ThresholdNames } from '../../../../lib/audio/threshold_names';
import { BaseChartInfo } from '../../../../lib/chart_types/base_chart';
import { PlaneChartInfo } from '../../../../lib/chart_types/plane_chart';
import { morseLengths } from '../../../../lib/common/morse';
import { ParaViewController } from '../../../../lib/paraview/controller';

const TARGET = { annotID: 'target', name: 'Target' };
const LIMIT = { annotID: 'limit', name: 'Limit' };
const DONE = Promise.resolve();

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Names whose sounds are kept, in dots, to look at */
function names({ isSpeaking = () => false } = {}) {
  const played: number[][] = [];
  const stopped = vi.fn();
  const player = new ThresholdNames(lengths => {
    played.push(lengths.map(length => Math.round(length / 0.06)));
    return stopped;
  }, isSpeaking);
  return { player, played, stopped };
}

describe('isCrossed', () => {
  it('is reaching a threshold or passing it, either way, but not leaving it', () => {
    expect(isCrossed(32, 30, 33.6)).toBe(true);
    expect(isCrossed(32, 33.9, 30)).toBe(true);
    expect(isCrossed(32, 30, 32)).toBe(true);
    expect(isCrossed(32, 32, 35)).toBe(false);
    expect(isCrossed(32, 33.6, 35.5)).toBe(false);
    expect(isCrossed(32, 32, 32)).toBe(false);
  });
});

describe('a threshold that is crossed', () => {
  it('plays its whole name the first time, then its first letter', async () => {
    const { player, played } = names();
    await player.crossed([TARGET], DONE);
    await player.crossed([TARGET], DONE);
    await player.crossed([LIMIT], DONE);
    expect(played).toEqual([morseLengths('Target'), morseLengths('t'), morseLengths('Limit')]);
  });

  it('plays nothing if none is crossed, or its name cannot be spelled', async () => {
    const { player, played } = names();
    await player.crossed([], DONE);
    await player.crossed([{ annotID: 'x', name: '目標' }], DONE);
    expect(played).toEqual([]);
  });

  it('plays one name after another if several are crossed', async () => {
    const { player, played } = names();
    await player.crossed([TARGET, LIMIT], DONE);
    expect(played).toEqual([morseLengths('Target Limit')]);
  });

  it('plays only the first letter of a very long name', async () => {
    const { player, played } = names();
    await player.crossed([{ annotID: 'cows', name: '“Maximum allowed” cows' }], DONE);
    expect(played).toEqual([morseLengths('m')]);
  });

  it("waits for the point's note, and its whole name waits for speech too, but a letter does not", async () => {
    let speaking = true;
    const { player, played } = names({ isSpeaking: () => speaking });
    let endNote = () => {};
    void player.crossed([TARGET], new Promise(resolve => { endNote = resolve; }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(played).toHaveLength(0);
    endNote();
    await vi.advanceTimersByTimeAsync(1000);
    expect(played).toHaveLength(0);
    speaking = false;
    await vi.advanceTimersByTimeAsync(200);
    expect(played).toEqual([morseLengths('Target')]);
    speaking = true;
    await player.crossed([TARGET], DONE);
    expect(played[1]).toEqual(morseLengths('t'));
  });

  it('is stopped by another move, and if it had not started, plays its whole name the next time', async () => {
    let speaking = true;
    const { player, played, stopped } = names({ isSpeaking: () => speaking });
    void player.crossed([TARGET], DONE);
    await vi.advanceTimersByTimeAsync(300);
    player.stop();
    speaking = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(played).toHaveLength(0);
    await player.crossed([TARGET], DONE);
    expect(played).toEqual([morseLengths('Target')]);
    expect(stopped).not.toHaveBeenCalled();
    await player.crossed([], DONE);
    expect(stopped).toHaveBeenCalledTimes(1);
  });

  it('plays only its first letter while the chart plays, and still its whole name when the reader crosses it', async () => {
    const { player, played } = names();
    player.passed([TARGET]);
    await player.crossed([TARGET], DONE);
    expect(played).toEqual([morseLengths('t'), morseLengths('Target')]);
  });
});

const VALUES = [25.9, 33.9, 30, 33.6];
const point = (index: number, seriesKey = 'Sales') => ({
  seriesKey, datapointIndex: index, annotations: [],
  facetValueAsNumber: (key: string) => key === 'sales' ? VALUES[index] : undefined,
}) as any;

/** A chart whose dependent facet is called "sales", with its thresholds */
function chart({ thresholds = [{ ...TARGET, orientation: 'horiz', align: 32, linePattern: 'morse' }] as any[], isSonified = true } = {}) {
  const cursorAt = (index: number, seriesKey = 'Sales') => ({
    options: { seriesKey, index }, isNodeType: (type: string) => type === 'datapoint',
  }) as any;
  const thresholdNames = { stop: vi.fn(), crossed: vi.fn(async () => {}), passed: vi.fn() };
  const info = Object.assign(Object.create(PlaneChartInfo.prototype), {
    _thresholdNames: thresholdNames,
    _paraState: {
      thresholds, config: { sonification: { isSonificationEnabled: isSonified } },
      everVisitedSeries: () => true, wasVisitedSeries: () => true, announce: () => {},
    },
    _paraView: { documentView: { chartLayers: { dataLayer: {
      datapointView: (_key: string, index: number) => ({ centerX: index * 100 }),
    } } } },
    datapointText: () => '', playDatapoints: async () => {}, _sparkBrailleInfo: () => null,
  });
  Object.defineProperties(info, {
    model: { value: { dependentFacetKeys: ['sales'], atKeyAndIndex: (key: string, index: number) => point(index, key) } },
    navDatapointType: { value: 'datapoint' },
  });
  const crossedAt = () => thresholdNames.crossed.mock.calls.map(([crossed]: any) => crossed.map((each: any) => each.name));
  return { info, thresholdNames, crossedAt, go: (index: number, { quiet = false, series = 'Sales' } = {}) =>
    BaseChartInfo.prototype.navRunDidEnd.call(info, cursorAt(index, series), quiet) };
}

describe('moving through a chart', () => {
  it('crosses a threshold between two points of a series, whatever its facets are called', async () => {
    const { go, crossedAt } = chart();
    for (const index of [0, 1, 3, 2]) await go(index);
    // Not for the first point, which wasn't moved to from another
    expect(crossedAt()).toEqual([['Target'], [], ['Target']]);
  });

  it('crosses a vertical threshold by where its line is', async () => {
    const { go, crossedAt } = chart({ thresholds: [{ ...TARGET, orientation: 'vert', align: 2023, clipWidth: 150, linePattern: 'morse' }] });
    for (const index of [0, 1, 2]) await go(index);
    expect(crossedAt()).toEqual([[], ['Target']]);
  });

  it('plays nothing for other patterns, another series, or a quiet move, or with sonification off', async () => {
    const dashed = chart({ thresholds: [{ ...TARGET, orientation: 'horiz', align: 32, linePattern: 'dashed' }] });
    await dashed.go(0);
    await dashed.go(1);
    expect(dashed.crossedAt()).toEqual([[]]);
    const { go, crossedAt } = chart();
    await go(0);
    await go(1, { series: 'Other' });
    expect(crossedAt()).toEqual([[]]);
    await go(2, { series: 'Other', quiet: true });
    expect(crossedAt()).toHaveLength(1);
    const silent = chart({ isSonified: false });
    await silent.go(0);
    await silent.go(1);
    expect(silent.thresholdNames.crossed).not.toHaveBeenCalled();
  });

  it('stops a name on any key press, even one that does nothing', () => {
    const { info, thresholdNames } = chart();
    const controller = new ParaViewController({
      config: { chart: { isStatic: false } }, chartInfo: info, setActiveInput: () => {}, keymapManager: { onKeydown: () => false },
    } as any);
    controller.handleKeyEvent(new KeyboardEvent('keydown', { key: 'F9', code: 'F9' }));
    expect(thresholdNames.stop).toHaveBeenCalledTimes(1);
  });

  it('plays first letters while it plays through its points', () => {
    const { info, thresholdNames } = chart();
    const node = (index: number): any => ({
      type: 'datapoint', datapoints: [point(index)], peekNode: () => index < 3 ? node(index + 1) : undefined,
    });
    Object.assign(info, { _navMap: { cursor: node(0) }, _soniSpeedRateIndex: 1 });
    info.playDir('right');
    vi.advanceTimersByTime(2000);
    expect(thresholdNames.passed.mock.calls.map(([passed]: any) => passed.length)).toEqual([1, 1, 1]);
  });
});

describe('the beeps', () => {
  /** An audio context that records its oscillators and what its gains are set to */
  function fakeContext() {
    const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() });
    const node = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    const gains: any[] = [];
    const oscillator = { ...node(), frequency: param(), start: vi.fn(), stop: vi.fn(), onended: null as any };
    const context = {
      currentTime: 10, destination: {},
      createDynamicsCompressor: () => ({ ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
      createGain: () => { gains.push({ ...node(), gain: param() }); return gains.at(-1); },
      createOscillator: () => oscillator,
    };
    return { context: context as unknown as AudioContext, gains, oscillator };
  }

  it('sound for each mark, are silent for each gap, and can be stopped', () => {
    const { context, gains, oscillator } = fakeContext();
    const stop = new OscillatorAudioEngine(context).playBeeps([0.06, 0.06, 0.18]);
    const { gain } = gains.at(-1)!;
    const ramps = gain.linearRampToValueAtTime.mock.calls;
    // Up and down for each mark
    expect(ramps.map(([value]: number[]) => value > 0)).toEqual([true, false, true, false]);
    const [start] = oscillator.start.mock.calls[0];
    expect(ramps[1][1]).toBeCloseTo(start + 0.06, 6);
    expect(ramps[3][1]).toBeCloseTo(start + 0.3, 6);
    expect(oscillator.stop.mock.calls[0][0]).toBeGreaterThan(start + 0.3);
    stop();
    expect(gain.cancelScheduledValues).toHaveBeenCalledWith(10);
    expect(oscillator.stop.mock.calls[1][0]).toBeLessThan(10.1);
  });

  it('are off with the notification sounds', () => {
    const playBeeps = vi.fn(() => () => {});
    const sonifier = (isNotificationEnabled: boolean) => Object.assign(Object.create(Sonifier.prototype), {
      _paraState: { config: { sonification: { isNotificationEnabled } } }, context: {}, _audioEngine: { playBeeps },
    }) as Sonifier;
    sonifier(false).playBeeps([1]);
    expect(playBeeps).not.toHaveBeenCalled();
    sonifier(true).playBeeps([1]);
    expect(playBeeps).toHaveBeenCalledWith([1]);
  });
});
