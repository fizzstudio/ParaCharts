import { BaseChartInfo } from './base_chart';
import { LineChartInfo } from './line_chart';
import { StepLineChartInfo } from './step_line_chart';
import { AreaChartInfo } from './area_chart';
import { BarChartInfo } from './bar_chart';
import { LollipopChartInfo } from './lollipop_chart';
import { PastryChartInfo } from './pastry_chart';
import { ScatterChartInfo } from './scatter_chart';
import { HeatMapInfo } from './heat_map';
import { WaterfallChartInfo } from './waterfall_chart';
import { VennDiagramInfo } from './venn_diagram';
import { HistogramChartInfo } from './histogram_chart';
import { BubbleChartInfo } from './bubble_chart';
import { CandlestickChartInfo } from './candlestick_chart';
import { ComboChartInfo } from './combo_chart';
import { type ChartType } from './chart_type';
import { ParaState } from '../state';

export * from './base_chart';
export * from './plane_chart';
export * from './point_chart';
export * from './line_chart';
export * from './step_line_chart';
export * from './area_chart';
export { type ChartType } from './chart_type';
export * from './lollipop_chart';
export * from './pastry_chart';
export * from './scatter_chart';
export * from './heat_map';
export * from './waterfall_chart';
export * from './venn_diagram';
export * from './candlestick_chart';
export * from './combo_chart';

type ChartInfoConstructor = new (type: ChartType, state: ParaState) => BaseChartInfo

// (@simonvarey): candlestick should be replaced with a dedicated
//   CandlestickChartInfo class. See #820
export const chartInfoClasses: Record<ChartType, ChartInfoConstructor> = {
  bar: BarChartInfo,
  column: BarChartInfo,
  line: LineChartInfo,
  pie: PastryChartInfo,
  donut: PastryChartInfo,
  scatter: ScatterChartInfo,
  heatmap: HeatMapInfo,
  waterfall: WaterfallChartInfo,
  histogram: HistogramChartInfo,
  graph: LineChartInfo,
  // gauge: BarChart, //GaugeChart,
  stepline: StepLineChartInfo,
  area: AreaChartInfo,
  lollipop: LollipopChartInfo,
  venn: VennDiagramInfo,
  candlestick: CandlestickChartInfo,
  combo: ComboChartInfo,
  bubble: BubbleChartInfo,
};
