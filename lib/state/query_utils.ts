import Decimal from 'decimal.js';
import { Logger, getLogger } from '@fizz/logger';
import { type Model, type PlaneDatapoint, formatXYDatapoint } from '@fizz/chartsignal-internal';
import { type Localization } from '../l10n/l10n';
import { type DatapointView } from '../view/data';

// TODO (@simonvarey): This is a redefined from the `ComparisonRelationship` in @fizz/dataframe. I should
//   check whether the one in @fizz/dataframe should be changed/removed.
type ComparisonRelationship = 'equal' | 'growing' | 'shrinking';

// TODO (@simonvarey): This is a redefined from the `ComparisonResult` in @fizz/dataframe. I should
//   check whether the one in @fizz/dataframe should be changed/removed.
interface ComparisonResult {
    relationship: ComparisonRelationship;
    diff: number;
    percentage: number;
}

// What a chart says when it's asked about a datapoint. The text is in the
// language files (lib/assets/locales), under messages.compare and
// messages.explore.

export function describeSelections(
    l10n: Localization,
    visitedDatapoint: DatapointView,
    selectedDatapoints: DatapointView[]
): string[] {
  const msgArray: string[] = [];

  // if there are selected datapoints other than the focused datapoint (which may or may not be
  // selected), compare the current datapoint against each of those
  const selfSelected = selectedDatapoints.some((point) => point.equals(visitedDatapoint));
  const othersSelected = selectedDatapoints.length >= (selfSelected ? 2 : 1);
  if (othersSelected) {
    msgArray.push(l10n.message(`messages.compare.${selfSelected ? 'other_selected' : 'selected'}`));
    const sortedDatapoints = selectedDatapoints.toSorted((a, b) =>
      a.datapoint.facetValueNumericized('y')! > b.datapoint.facetValueNumericized('y')! ? -1 : 1);
    for (const view of sortedDatapoints) {
      if (!view.equals(visitedDatapoint)) {
        const viewValue = view.datapoint.facetValueNumericized('y')!;
        const targetValue = visitedDatapoint.datapoint.facetValueNumericized('y')!;
        const result = compare(viewValue, targetValue);
        // compare() is told the selected point first, so "growing" means that the
        // visited point is higher
        const message = { growing: 'more', shrinking: 'less', equal: 'equal' }[result.relationship];
        msgArray.push(l10n.message(`messages.compare.${message}`, {
          // As text, so it's exact, not shortened ("235" for 234.5678)
          difference: result.diff.toString(),
          series: view.series.label,
          point: formatXYDatapoint(view.datapoint, 'raw'),
        }));
      }
    };
  }
  return msgArray;
}

/** The change in value over these points, with a "+" if it's a rise */
function changeOver(points: readonly PlaneDatapoint[]): string {
  const change = parseFloat(
    (points.at(-1)!.facetValueAsNumber('y')! - points[0].facetValueAsNumber('y')!).toFixed(4));
  return `${change > 0 ? '+' : ''}${change}`;
}

/** The name of a trend in the language files, from its slope: 1, -1, or 0 */
export const trendName = (slope: number | string): 'rising' | 'falling' | 'stable' =>
  Number(slope) > 0 ? 'rising' : Number(slope) < 0 ? 'falling' : 'stable';

/**
 * What a popup says about a run of points, a line for each: `heading`, the
 * change in value, where it starts and ends, and how many records it has.
 * `labels` are the points' x labels.
 */
export function describeRun(
  l10n: Localization, heading: string, points: readonly PlaneDatapoint[], labels: readonly string[],
): string {
  return [
    heading,
    changeOver(points),
    `${labels[0]}-${labels.at(-1)}`,
    l10n.countMessage('messages.trend.records', points.length, { count: String(points.length) }),
  ].join('\n');
}

export function getDatapointMinMax(l10n: Localization, model: Model, value: number, seriesKey: string): string[] {
    let log: Logger = getLogger("getDatapointMinMax");
    const msgArray: string[] = [];

    //const metadata = await this.getMetadata();
    const targetSeries = model.series.filter(series => series.key === seriesKey)[0];
    let seriesData = [];
    let chartData = [];
    for (let point of targetSeries.rawData) {
        seriesData.push(Number(point.y))
    }
    for (let series of model.series) {
        for (let point of series.rawData) {
            chartData.push(Number(point.y))
        }
    }
    const seriesMin = Math.min(...seriesData);
    const chartMin = Math.min(...chartData);
    const seriesMax = Math.max(...seriesData);
    const chartMax = Math.max(...chartData);
    if (value == chartMin) {
        msgArray.push(l10n.message('messages.explore.series_and_chart_low'));
    } else if (value == seriesMin) {
        msgArray.push(l10n.message('messages.explore.series_low'));
    }

    if (value == chartMax) {
        msgArray.push(l10n.message('messages.explore.series_and_chart_high'));
    } else if (value == seriesMax) {
        msgArray.push(l10n.message('messages.explore.series_high'));
    }
    log.info(msgArray)
    return msgArray;
}

/** How a datapoint compares to the ones before and after it; empty if it's the only one */
export function describeAdjacentDatapoints(l10n: Localization, model: Model, targetView: DatapointView): string {
    const previous = describeAdjacentDatapointComparison(l10n, model, targetView, 'prev');
    const next = describeAdjacentDatapointComparison(l10n, model, targetView, 'next');
    return previous && next
        ? l10n.message('messages.compare.previous_and_next', { previous, next })
        : previous ?? next ?? '';
}

export function /*for tests*/ describeAdjacentDatapointComparison(
    l10n: Localization,
    model: Model,
    self: DatapointView,
    direction: 'prev' | 'next'
): string | null {
    let log: Logger = getLogger("describeAdjacentDatapointComparison");
    const other = self[direction];
    if (!other) {
        return null;
    }
    //const otherLabel = other.datapoint.formatX('statusBar');
    const otherLabel = `${other.series[other.index].facetBox("x")!.raw}, ${other.series[other.index].facetBox("y")!.raw}`;
    log.info(self.index)
    const selfSeries = model.series.filter(series => series.key == self.seriesKey)[0];
    const otherSeries = model.series.filter(series => series.key == other.seriesKey)[0];
    //log.info(selfSeries)
    //log.info(selfSeries[self.index].facetBox("y")!.raw)
    //log.info(otherSeries[other.index].facetBox("y")!.raw)

    //log.info(paraview.paraState.model!)
    //log.info(paraview.paraState.model!.allPoints[self.index].datapointIndex)
    //log.info(paraview.paraState.model!.allPoints[self.index].entries())
    //log.info(paraview.paraState.model!.allPoints[self.index].facetAsNumber("x"))
    //log.info(paraview.paraState.model!.allPoints[self.index].facetBox("x")!.raw)
    //Series key below
    //log.info(ParaView.paraState.model!.allPoints[self.index].seriesKey)
    const selfValue = selfSeries[self.index].facetValueNumericized('y')!;
    const otherValue = otherSeries[other.index].facetValueNumericized('y')!;
    const result = direction === 'prev' ? compare(otherValue, selfValue) : compare(selfValue, otherValue);
    log.info(result);
    // A whole sentence for each case, such as "grew by {difference}
    // ({percent}%) from {point}". The messages for no change have only
    // {point}, and the other values are left out.
    return l10n.message(`messages.compare.${direction === 'prev' ? 'previous' : 'next'}_${result.relationship}`, {
        difference: result.diff,
        // One significant digit, as before: 23.5% is "20%"
        percent: { number: result.percentage, digits: 1 },
        point: otherLabel,
    });
}

export function compare(earlier: number, later: number): ComparisonResult {
    /*let log: Logger = getLogger("compare");
    log.info(later)*/
    if (earlier === later) {
        return {
            relationship: 'equal',
            diff: 0,
            percentage: 0
        }
    }

    const relationship = earlier > later ? 'shrinking' : 'growing';
    const min = new Decimal(Math.min(earlier, later));
    const max = new Decimal(Math.max(earlier, later));
    const diff = max.sub(min).toNumber();
    // calculate the percentage difference
    const startVal = new Decimal(earlier);
    const endVal = new Decimal(later);
    const percentage = endVal.sub(startVal).dividedBy(startVal).times(100).toNumber();
    return {
        relationship,
        diff,
        percentage
    };
}
