// AXIS COLORS: the gray of the axis lines and labels, and the gridlines'
// color, which follows it unless the reader picks one (grid.color, in Axes
// and Grid Options). Kept apart from ParaView, which sets them as CSS
// variables on the chart, so the dialog can show the same color and the
// rule can be tested.

/**
 * The axis lines' and labels' gray, from the theme and the contrast level
 * (color.contrastLevel, 0–1): darker on a light chart and lighter on a
 * dark one as contrast rises, from mid-gray at 0.
 */
export function axisLineColor(isDarkMode: boolean, contrastLevel: number): string {
  const contrast = contrastLevel * 50;
  return `hsl(0, 0%, ${isDarkMode ? 50 + contrast : 50 - contrast}%)`;
}

/**
 * The gridlines' color: the reader's (grid.color) when set, else the axis
 * lines' gray, so it follows the theme and contrast as before.
 */
export function gridColor(setting: string, isDarkMode: boolean, contrastLevel: number): string {
  return setting.trim() || axisLineColor(isDarkMode, contrastLevel);
}
