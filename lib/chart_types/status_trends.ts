// TRENDS FOR DESCRIPTIONS, for ChartSignal to put into words, where its own
// aren't right (status_sentences.ts, which this is part of, is a prototype for
// it):
//
// - Where a series ends in estimated or projected values, a turn just before
//   them can be smoothed away: 1.55, 1.44, 1.5, 1.7 was "stable". So the trends
//   before and after they start are also found apart, and if the line turns
//   around there, it's described that way.
// - The total of several series is measured against its own range. ChartSignal
//   starts from the smallest value of any one series, far below any total, so a
//   total that plainly rises looked stable.

import { Breakdancer, Line, type PlaneModel, type Series, type SeriesAnalysis, type SequenceInfo } from '@fizz/chartsignal-internal';
import { pointStatus } from '../common/point_status';

/** Where a series' last run of values that aren't observed starts, or its length if it doesn't end in one */
export function uncertainStart({ datapoints }: Series): number {
  let start = datapoints.length;
  while (start > 0 && pointStatus(datapoints[start - 1]) !== 'observed') start--;
  return start;
}

type Trend = Pick<SequenceInfo, 'start' | 'end' | 'slopeInfo'>;

/**
 * A line's trends. If it turns around at `split`, they're found apart before
 * and after it.
 */
export function trendsOf(line: Line, split = 0): { trends: Trend[]; isSplit: boolean } {
  const finder = new Breakdancer();
  const ys = line.points.map(({ y }) => y);
  const yAxis = { start: Math.min(...ys), end: Math.max(...ys) };
  // Slopes are always measured against the whole line
  const whole = line.project(undefined, yAxis);
  const between = (from: number, to: number) => finder.getSequences(line.slice(from, to), { yAxis }).bestSeqs
    .map(({ start, end }): Trend =>
      ({ start: start + from, end: end + from, slopeInfo: finder.classifySlope(whole.slice(start + from, end + from)) }));
  if (yAxis.start < yAxis.end && split > 0 && split < line.length - 1) {
    const [before, after] = [between(0, split + 1), between(split, line.length)];
    const isTurn = before.at(-1)!.slopeInfo.classes[0] * after[0].slopeInfo.classes[0] < 0;
    if (isTurn) return { trends: [...before, ...after], isSplit: true };
  }
  return { trends: between(0, line.length), isSplit: false };
}

/** The total of every series, as a line */
function totalLine(model: PlaneModel): Line {
  const lines = Object.values(model.seriesLineMap);
  return new Line(lines[0].points.map(({ x }, i) => ({ x, y: lines.reduce((sum, { points }) => sum + points[i].y, 0) })));
}

/** The same model, but with these trends. The model itself, whose own are used elsewhere, isn't changed. */
export function withTrends(model: PlaneModel): PlaneModel {
  const replaced = (analysis: SeriesAnalysis, trends: Trend[]) => ({ ...analysis, sequences: trends as SequenceInfo[] });
  return Object.create(model, {
    getSummedAnalysis: { value: async () => {
      const analysis = await model.getSummedAnalysis();
      return analysis && replaced(analysis,
        trendsOf(totalLine(model), Math.min(...model.series.map(uncertainStart)) - 1).trends);
    } },
    getSeriesAnalysis: { value: async (key: string) => {
      const analysis = await model.getSeriesAnalysis(key);
      if (!analysis) return analysis;
      const { trends, isSplit } = trendsOf(model.seriesLineMap[key], uncertainStart(model.atKey(key)!) - 1);
      return isSplit ? replaced(analysis, trends) : analysis;
    } },
  });
}

/**
 * Whether the values from `start` on, the projected ones, carry on the trend
 * before them
 */
export function continuedTrend({ points }: Line, trends: readonly Trend[], start: number): 'rising' | 'falling' | undefined {
  const last = trends.at(-1);
  const direction = last?.slopeInfo.classes[0];
  // It has to have started before the last of the others
  if (!last || !direction || last.start >= start - 1) return undefined;
  if (Math.sign(points.at(-1)!.y - points[start - 1].y) !== direction) return undefined;
  return direction > 0 ? 'rising' : 'falling';
}

/** The line whose trend describes a chart, or one of its series: its total, if it has several and that's described */
export function describedLine(model: PlaneModel, seriesKey?: string): Line | undefined {
  if (seriesKey || !model.multi) return model.seriesLineMap[seriesKey ?? model.series[0].key];
  return model.family === 'bar' ? totalLine(model) : undefined;
}
